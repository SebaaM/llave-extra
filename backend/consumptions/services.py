import hashlib
import hmac
import json
import re

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.models import User
from commissions.models import BenefitCommissionRule
from commissions.services import _rule_lock, commercial_rate, record_referral_case
from credits.services import Conflict
from providers.access import locked_provider_eligibility
from providers.models import Benefit

from .models import CaseEvent, ConsumptionCase, ContactChannel, ContactCommand, ContactInteraction


def contact_entry_enabled(*, locked=False):
    from .mode import effective_mode
    return effective_mode(locked=locked) == "ACTIVE"


def record_legacy_case(consumption):
    if consumption.collaborator_id is None:
        return
    if not transaction.get_connection().in_atomic_block:
        raise RuntimeError("La ficha histórica requiere la transacción de acreditación.")
    case, _ = ConsumptionCase.objects.get_or_create(
        pk=consumption.pk,
        defaults={
            "origin": ConsumptionCase.Origin.LEGACY, "tourist_id": consumption.tourist_id,
            "provider_id": consumption.provider_id, "collaborator_id": consumption.collaborator_id,
            "benefit_id": consumption.benefit_id, "benefit_title": consumption.benefit_title,
            "benefit_demo": consumption.benefit_demo, "created_at": consumption.created_at,
            "legacy_consumption_id": consumption.pk,
        },
    )
    if (case.origin != ConsumptionCase.Origin.LEGACY or case.legacy_consumption_id != consumption.pk
            or case.tourist_id != consumption.tourist_id or case.provider_id != consumption.provider_id
            or case.collaborator_id != consumption.collaborator_id or case.benefit_id != consumption.benefit_id
            or case.benefit_title != consumption.benefit_title or case.benefit_demo != consumption.benefit_demo
            or case.created_at != consumption.created_at):
        raise RuntimeError("La ficha histórica no coincide con la acreditación.")


def _result(interaction_id):
    return {"recorded": True, "contact_event_id": str(interaction_id)}


@transaction.atomic
def record_contact(user, *, folder_id, benefit_id, channel, contact_version, key):
    if not isinstance(key, str) or not 1 <= len(key) <= 128 or any(not 33 <= ord(c) <= 126 for c in key):
        raise ValidationError({"Idempotency-Key": "Clave obligatoria de 1 a 128 caracteres visibles"})
    if folder_id is None:
        raise ValidationError({"folder_id": "Elegí una recomendación vigente"})
    if not isinstance(contact_version, str) or not re.fullmatch(r"[0-9a-f]{64}", contact_version):
        raise ValidationError({"contact_version": "Versión de contacto inválida"})
    if channel not in ContactChannel.values:
        raise ValidationError({"channel": "Canal inválido"})
    actor = User.objects.select_for_update().get(pk=user.pk)
    if not actor.is_active or actor.role != User.Role.TOURIST or not actor.email_verified:
        raise PermissionDenied("Cliente activo con email verificado requerido")
    payload = json.dumps([str(folder_id), str(benefit_id), channel, contact_version], separators=(",", ":"))
    fingerprint = hmac.new(settings.SECRET_KEY.encode(), payload.encode(), hashlib.sha256).hexdigest()
    prior = ContactCommand.objects.filter(actor=actor, key=key).first()
    if prior and not hmac.compare_digest(prior.fingerprint, fingerprint):
        raise Conflict("La clave ya se utilizó con otros datos.")
    # Recheck access and contact version even on a replay: the receipt enables external navigation.
    if not contact_entry_enabled(locked=True) and not prior:
        raise Conflict("El registro de contactos no está disponible.")
    with locked_provider_eligibility(actor, folder_id, None, benefit_id=benefit_id) as (profile, provider):
        if not hmac.compare_digest(provider.contact_version, contact_version):
            raise Conflict("El contacto cambió. Consultá el beneficio nuevamente.")
        destination = provider.contact_whatsapp if channel == ContactChannel.WHATSAPP else provider.contact_email
        if not destination:
            raise Conflict("El canal elegido ya no está disponible.")
        if prior:
            return _result(prior.interaction_id)
        benefit = Benefit.objects.get(pk=benefit_id, provider=provider)
        _rule_lock()
        rate = commercial_rate(benefit_id)
        source = "BENEFIT" if BenefitCommissionRule.objects.filter(
            benefit_id=benefit_id, commercial_rate__isnull=False,
        ).exists() else "GLOBAL"
        now = timezone.now()
        case = ConsumptionCase.objects.select_for_update().filter(
            tourist=actor, provider=provider, benefit_id=benefit_id, contact_open=True,
        ).first()
        demo = benefit.demo or provider.demo
        started = case is None and rate is not None and not demo
        if started:
            case = ConsumptionCase.objects.create(
                origin=ConsumptionCase.Origin.CONTACT, tourist=actor, provider=provider,
                collaborator=profile, benefit_id=benefit.pk, benefit_title=benefit.title,
                benefit_demo=demo, commercial_rate=rate, commercial_source=source, created_at=now,
                first_contact_at=now, contact_open=True,
            )
        interaction = ContactInteraction.objects.create(
            tourist=actor, provider=provider, collaborator=profile, benefit_id=benefit.pk,
            benefit_demo=demo, channel=channel, created_at=now, case=case,
        )
        if case:
            CaseEvent.objects.create(
                case=case, actor=actor, actor_role=actor.role, channel=channel, created_at=now,
                kind=CaseEvent.Kind.CONTACT_STARTED if started else CaseEvent.Kind.CONTACT_REPEATED,
                interaction=interaction,
            )
        if started:
            record_referral_case(case, rate=rate, source=source)
        ContactCommand.objects.create(actor=actor, key=key, fingerprint=fingerprint, interaction=interaction)
        return _result(interaction.pk)
