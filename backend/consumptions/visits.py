import hmac

from django.db import transaction
from django.utils import timezone
from django.views.decorators.debug import sensitive_variables
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.models import User
from accounts.security import rate_limit
from administration.commands import CommandResult, record_audit, run_command
from administration.concurrency import require_version
from commissions.models import Commission, EventKind
from commissions.services import _event, _save, digest
from credits.models import Consumption, ConsumptionIdempotency
from credits.services import (
    Conflict,
    _wallet_locked,
    annul_consumption,
    grant_first_visit,
    parse_provider_qr,
    validate_credential,
)
from providers.access import locked_provider_eligibility
from providers.models import Benefit

from .mode import effective_mode
from .models import ConsumptionCase, VisitVerification


def record_legacy_verification(credit):
    VisitVerification.objects.create(
        pk=credit.pk, tourist_id=credit.tourist_id, provider_id=credit.provider_id,
        collaborator_id=credit.collaborator_id, benefit_id=credit.benefit_id,
        benefit_title=credit.benefit_title, demo=credit.benefit_demo or credit.provider.demo,
        created_at=credit.created_at, credit=credit,
        annulled_at=credit.annulled_at, annulled_by=credit.annulled_by, annul_reason=credit.annul_reason,
        case_id=credit.pk if credit.collaborator_id else None,
    )


def record_presence_annulment(item, actor, reason):
    if not item.case_id:
        return
    case = ConsumptionCase.objects.select_for_update().get(pk=item.case_id)
    if case.origin == ConsumptionCase.Origin.CONTACT:
        commission = Commission.objects.select_for_update().get(case=case)
        _save(commission, _event(commission, actor, EventKind.VISIT_ANNULLED, reason=reason))


def reflect_credit_annulment(credit):
    item = VisitVerification.objects.select_for_update().filter(credit=credit).first()
    if item is None:
        return
    VisitVerification.objects.filter(pk=item.pk).update(
        annulled_at=credit.annulled_at, annulled_by=credit.annulled_by, annul_reason=credit.annul_reason,
    )
    record_presence_annulment(item, credit.annulled_by, credit.annul_reason)


def cases_for(user, provider_id, folder_id, benefit_ids):
    return ConsumptionCase.objects.filter(
        origin=ConsumptionCase.Origin.CONTACT, tourist=user, provider_id=provider_id,
        collaborator_id=folder_id, benefit_id__in=benefit_ids, verification__isnull=True,
    )


@transaction.atomic
@sensitive_variables("qr_token", "pin")
def verify_visit(user, *, qr_token, pin, key, folder_id=None, benefit_id=None, case_id=None, origin=None):
    if not 1 <= len(key) <= 128 or any(not 33 <= ord(c) <= 126 for c in key):
        raise ValidationError({"Idempotency-Key": "Clave obligatoria de 1 a 128 caracteres visibles"})
    actor = User.objects.select_for_update().get(pk=user.pk)
    if not actor.is_active or actor.role != User.Role.TOURIST:
        raise PermissionDenied("Solo clientes activos")
    fingerprint = digest("verify-visit", [qr_token, pin, folder_id, benefit_id, case_id])
    prior = ConsumptionIdempotency.objects.filter(actor=actor, operation="verify", key=key).first()
    if prior and hmac.compare_digest(prior.fingerprint, fingerprint):
        return prior.response, prior.status_code
    if origin is not None:
        rate_limit("consumption", f"origin:{origin}")
    rate_limit("consumption", f"account:{actor.pk}")
    if prior:
        rate_limit("consumption", f"account-provider:{actor.pk}:{prior.response['provider_id']}")
        raise Conflict("La clave ya se utilizó con otros datos")
    if not actor.email_verified:
        raise PermissionDenied("Verificá tu email antes de acreditar")
    if effective_mode(locked=True) == "LEGACY":
        raise Conflict({"detail": "La verificación comercial no está disponible", "commercial_mode": "LEGACY"})
    if bool(folder_id) != bool(benefit_id) or (case_id and not folder_id):
        raise ValidationError({"benefit_id": "Elegí un beneficio de la recomendación vigente"})
    provider_id, version = parse_provider_qr(qr_token)
    rate_limit("consumption", f"account-provider:{actor.pk}:{provider_id}")
    wallet = _wallet_locked(actor.pk)
    with locked_provider_eligibility(actor, folder_id, provider_id, benefit_id=benefit_id) as (profile, provider):
        validate_credential(provider, version, pin)
        benefit = Benefit.objects.get(pk=benefit_id) if benefit_id else None
        existing = Consumption.objects.filter(tourist=actor, provider=provider).first()
        # E4's policy and wallet precede case/commission locks. An invalid link rolls back the entire transaction.
        credit = None
        if not existing:
            credit, wallet = grant_first_visit(actor, provider, profile, benefit)
        case = None
        if case_id:
            case = ConsumptionCase.objects.select_for_update().filter(
                pk=case_id, origin=ConsumptionCase.Origin.CONTACT, tourist=actor,
                provider=provider, collaborator=profile, benefit_id=benefit_id,
            ).first()
            if case is None:
                raise ValidationError({"case_id": "La ficha no corresponde a esta visita"})
            if VisitVerification.objects.filter(case=case).exists():
                raise Conflict({"case_id": "La ficha ya tiene una visita verificada"})
        verification = VisitVerification.objects.create(
            tourist=actor, provider=provider, collaborator=profile,
            benefit_id=benefit_id, benefit_title=benefit.title if benefit else "",
            demo=bool(provider.demo or (benefit and benefit.demo)), case=case, credit=credit,
            repeat_visit=existing is not None, created_at=credit.created_at if credit else timezone.now(),
        )
        if case:
            commission = Commission.objects.select_for_update().get(case=case)
            _save(commission, _event(commission, actor, EventKind.VERIFIED, created_at=verification.created_at))
        result = {
            "verification_id": str(verification.pk), "case_id": str(case.pk) if case else None,
            "provider_id": str(provider.pk), "collaborator_id": str(profile.pk) if profile else None,
            "award": credit.award if credit else 0, "balance": wallet.balance,
            "created_at": verification.created_at.isoformat(), "repeat_visit": verification.repeat_visit,
        }
        ConsumptionIdempotency.objects.create(actor=actor, operation="verify", key=key,
                                               fingerprint=fingerprint, response=result, status_code=201)
        return result, 201


def annul_verification(verification_id, user, reason, *, version, key):
    action = "visit-verifications.annul"
    if not reason.strip():
        raise ValidationError({"reason": "Indicá el motivo"})

    def apply():
        actor = User.objects.select_for_update(no_key=True).filter(
            pk=user.pk, role=User.Role.ADMIN, is_active=True, is_staff=True, is_superuser=True,
        ).first()
        if actor is None:
            raise PermissionDenied("Solo administración")
        tourist_id = VisitVerification.objects.only("tourist_id").get(pk=verification_id).tourist_id
        User.objects.select_for_update().get(pk=tourist_id)
        _wallet_locked(tourist_id)
        item = VisitVerification.objects.select_for_update().get(pk=verification_id)
        require_version(item, version)
        if item.annulled_at:
            raise Conflict("La visita ya fue anulada")
        adjustment = None
        if item.credit_id:
            adjustment = annul_consumption(item.credit_id, actor, reason)
        else:
            item.annulled_at = timezone.now()
            item.annulled_by = actor
            item.annul_reason = reason.strip()
            item.save(update_fields=["annulled_at", "annulled_by", "annul_reason"])
            record_presence_annulment(item, actor, reason.strip())
        record_audit(actor, action, "visit-verifications", item.pk, ("annulled_at",), reason.strip())
        return CommandResult({"id": str(item.pk), "state": "ANNULLED",
                              "adjustment_id": str(adjustment.pk) if adjustment else None})

    return run_command(user, action, key, {"id": str(verification_id), "reason": reason, "version": version}, apply)
