from calendar import monthrange
from datetime import date

from django.db import connection, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from accounts.models import User
from administration.commands import CommandResult, record_audit, run_command
from administration.concurrency import require_version, resource_version, signed_digest
from credits.services import Conflict
from providers.access import locked_owned_provider
from providers.models import Provider, Publication
from shop.services import require_admin

from .models import (
    NetworkEnrollmentPeriod,
    NetworkPlan,
    NetworkPlanRevision,
    NetworkPolicy,
    NetworkTerms,
    NetworkTermsAcceptance,
    TermsAcceptanceCommand,
)
from .policy import effective_network_enrollment


def add_months(start, months):
    year, month = divmod(start.year * 12 + start.month - 1 + months, 12)
    if not 1 <= year <= 9999:
        raise ValidationError({"starts_on": "La fecha final supera el rango permitido."})
    return date(year, month + 1, min(start.day, monthrange(year, month + 1)[1]))


def plan_data(plan):
    return {"id": str(plan.pk), "name": plan.name, "months": plan.months,
            "price": str(plan.price), "active": plan.active, "version": resource_version(plan)}


def terms_data(terms):
    if terms is None:
        return None
    return {"id": str(terms.pk), "version": terms.version, "text": terms.text,
            "published_at": terms.published_at.isoformat() if terms.published_at else None}


def period_data(period):
    return {"id": str(period.pk), "plan_id": str(period.plan_id), "plan_name": period.plan_name,
            "months": period.months, "price": str(period.price), "starts_on": str(period.starts_on),
            "ends_on": str(period.ends_on), "paid_on": str(period.paid_on), "reference": period.reference}


def enrollment_data(provider):
    policy = NetworkPolicy.objects.select_related("terms").filter(pk=1).first()
    periods = list(NetworkEnrollmentPeriod.objects.filter(provider=provider))
    accepted = bool(policy and policy.terms_id and NetworkTermsAcceptance.objects.filter(
        provider=provider, terms_id=policy.terms_id,
    ).exists())
    today = timezone.localdate()
    current = next((period for period in periods if period.starts_on <= today < period.ends_on), None)
    future_ends = [period.ends_on for period in periods if period.ends_on > today]
    version = signed_digest("network-enrollment", {
        "provider": str(provider.pk), "periods": [period_data(period) for period in periods],
        "policy": resource_version(policy) if policy else None, "accepted": accepted, "date": today,
    })
    return {"provider_id": str(provider.pk), "provider_name": provider.name, "version": version,
            "enforced": bool(policy and policy.enforced), "eligible": effective_network_enrollment(provider.pk),
            "terms": terms_data(policy.terms if policy else None), "accepted": accepted,
            "current": period_data(current) if current else None,
            "next_expires_on": str(min(future_ends)) if future_ends else None,
            "renewal_starts_on": str(max(future_ends)) if future_ends else None,
            "periods": [period_data(period) for period in periods]}


def policy_data(*, terms_id=None, date=None):
    today = date or timezone.localdate()
    # One PostgreSQL statement materializes the policy, target and both lists
    # in the same READ COMMITTED snapshot. An empty provider list still has a row.
    with connection.cursor() as cursor:
        cursor.execute("""
            SELECT COALESCE(policy.enforced, false), COALESCE(policy.revision, 1),
                   current_terms.id, current_terms.version, current_terms.text, current_terms.published_at,
                   target.id, target.version, target.text, target.published_at,
                   provider.id, provider.name,
                   EXISTS (SELECT 1 FROM memberships_networkenrollmentperiod period
                           WHERE period.provider_id = provider.id AND period.starts_on <= %s AND period.ends_on > %s)
                   AND EXISTS (SELECT 1 FROM memberships_networktermsacceptance acceptance
                               WHERE acceptance.provider_id = provider.id AND acceptance.terms_id = target.id)
            FROM (SELECT 1) singleton
            LEFT JOIN memberships_networkpolicy policy ON policy.singleton = 1
            LEFT JOIN memberships_networkterms current_terms ON current_terms.id = policy.terms_id
            LEFT JOIN memberships_networkterms target ON target.id = COALESCE(%s::uuid, policy.terms_id)
            LEFT JOIN providers_provider provider ON provider.status = 'PUBLISHED'
            ORDER BY provider.name, provider.id
        """, [today, today, terms_id])
        rows = cursor.fetchall()

    enforced, revision, current_id, current_version, current_text, current_published, target_id, target_version, target_text, target_published, *_ = rows[0]
    if terms_id and not target_id:
        from rest_framework.exceptions import NotFound
        raise NotFound("No se encontró la versión de condiciones.")

    def document(pk, version, text, published):
        return {"id": str(pk), "version": version, "text": text,
                "published_at": published.isoformat() if published else None} if pk else None

    current = document(current_id, current_version, current_text, current_published)
    target = document(target_id, target_version, target_text, target_published)
    published = [{"id": str(row[10]), "name": row[11]} for row in rows if row[10]]
    excluded = [{"id": str(row[10]), "name": row[11]} for row in rows if row[10] and not row[12]]
    version = signed_digest("network-policy", {
        "enforced": enforced, "revision": revision, "current": current, "target": target,
        "target_requested": str(terms_id) if terms_id else None,
        "published": published, "excluded": excluded, "date": today,
    })
    return {"enforced": enforced, "terms": current, "target_terms": target, "published_providers": published,
            "excluded": excluded, "version": version}


def lock_admin(actor):
    # Serialize administrator changes while allowing existing audit foreign keys to commit.
    current = User.objects.select_for_update(no_key=True).get(pk=actor.pk)
    require_admin(current)

def save_plan(actor, key, payload, plan_id=None):
    def execute():
        lock_admin(actor)
        if plan_id:
            plan = get_object_or_404(NetworkPlan.objects.select_for_update(), pk=plan_id)
            require_version(plan, payload["version"])
            plan.revision += 1
        else:
            plan = NetworkPlan()
        for field in ("name", "months", "price", "active"):
            if field in payload:
                setattr(plan, field, payload[field])
        plan.save()
        NetworkPlanRevision.objects.create(plan=plan, revision=plan.revision, actor=actor, name=plan.name,
                                           months=plan.months, price=plan.price, active=plan.active)
        record_audit(actor, "network-plan.save", "network-plans", plan.pk, ("name", "months", "price", "active"))
        return CommandResult(plan_data(plan), 200 if plan_id else 201)

    return run_command(actor, "network-plan.save", key, {"id": str(plan_id), **payload}, execute)


def register_paid_period(actor, provider_id, *, key, payload):
    def execute():
        lock_admin(actor)
        provider = get_object_or_404(Provider.objects.select_for_update(), pk=provider_id)
        if enrollment_data(provider)["version"] != payload["version"]:
            raise Conflict("La ficha de adhesión cambió. Recargá antes de registrar.")
        plan = get_object_or_404(NetworkPlan.objects.select_for_update(), pk=payload["plan_id"], active=True)
        require_version(plan, payload["plan_version"])
        if payload["paid_on"] > timezone.localdate():
            raise ValidationError({"paid_on": "La fecha de cobro no puede ser futura."})
        periods = NetworkEnrollmentPeriod.objects.filter(provider=provider)
        if periods.filter(reference=payload["reference"]).exists():
            raise Conflict("Ya se registró esta referencia de cobro.")
        latest = periods.order_by("-ends_on").first()
        starts = payload["starts_on"]
        if latest and latest.ends_on > timezone.localdate():
            starts = latest.ends_on
        elif latest and starts < latest.ends_on:
            raise ValidationError({"starts_on": "El inicio se superpone con una cobertura anterior."})
        period = NetworkEnrollmentPeriod.objects.create(
            provider=provider, plan=plan, plan_name=plan.name, months=plan.months, price=plan.price,
            starts_on=starts, ends_on=add_months(starts, plan.months), paid_on=payload["paid_on"],
            reference=payload["reference"], actor=actor,
        )
        record_audit(actor, "network-period.register", "network-enrollments", provider.pk, ("periods",))
        return CommandResult(period_data(period), 201)

    return run_command(actor, "network-period.register", key, {"provider": str(provider_id), **payload}, execute)


def create_terms(actor, key, payload):
    def execute():
        lock_admin(actor)
        terms, created = NetworkTerms.objects.get_or_create(version=payload["version"], defaults={
            "actor": actor, "text": payload["text"],
        })
        if not created:
            raise Conflict("La versión ya existe.")
        record_audit(actor, "network-terms.create", "network-terms", terms.pk)
        return CommandResult(terms_data(terms), 201)

    return run_command(actor, "network-terms.create", key, payload, execute)


def change_policy(actor, key, payload):
    if "terms_id" in payload and "enforced" in payload:
        raise ValidationError("Publicá condiciones y cambiá el modo en comandos separados.")

    def execute():
        lock_admin(actor)
        # Serialize policy changes with in-flight eligibility checks and renewals.
        list(Provider.objects.select_for_update().order_by("pk").values_list("pk", flat=True))
        policy, _ = NetworkPolicy.objects.select_for_update().get_or_create(singleton=1)
        target_id = payload.get("terms_id")
        if target_id:
            terms = get_object_or_404(NetworkTerms.objects.select_for_update(), pk=target_id)
        today = timezone.localdate()
        if policy_data(terms_id=target_id, date=today)["version"] != payload["version"]:
            raise Conflict("La política o el conjunto de comercios cambió. Recargá antes de confirmar.")
        if "terms_id" in payload:
            if policy.enforced and not payload.get("confirm_exclusions"):
                raise ValidationError("Confirmá la revisión de los comercios afectados por la nueva versión.")
            if terms.published_at is None:
                terms.published_at = timezone.now()
                terms.save(update_fields=["published_at"])
            policy.terms = terms
        if "enforced" in payload:
            policy.enforced = payload["enforced"]
        if policy.enforced and not policy.terms_id:
            raise ValidationError("Publicá las condiciones antes de exigir adhesión.")
        if payload.get("enforced") and not NetworkEnrollmentPeriod.objects.filter(
            starts_on__lte=today, ends_on__gt=today,
            provider__status=Publication.PUBLISHED,
        ).exists():
            raise ValidationError("Registrá cobertura vigente de algún negocio publicado antes del corte.")
        policy.revision += 1
        policy.save()
        record_audit(actor, "network-policy.change", "network-policy", 1, ("terms", "enforced"))
        return CommandResult(policy_data())

    return run_command(actor, "network-policy.change", key, payload, execute)


@transaction.atomic
def accept_terms(actor, provider_id, payload, *, key):
    provider = locked_owned_provider(actor, provider_id)
    if not isinstance(key, str) or not key.strip() or "\0" in key or len(key) > 128:
        raise ValidationError("Ingresá una clave de hasta 128 caracteres.")
    previous = TermsAcceptanceCommand.objects.select_related("acceptance").filter(actor=actor, key=key).first()
    if previous:
        if previous.acceptance.provider_id != provider.pk or previous.acceptance.terms_id != payload["terms_id"] or not payload["accepted"]:
            raise Conflict("La clave ya se utilizó con otros datos.")
        return {"terms_id": str(previous.acceptance.terms_id), "accepted_at": previous.acceptance.accepted_at.isoformat()}
    policy = NetworkPolicy.objects.select_related("terms").filter(pk=1).first()
    if not policy or not policy.terms_id or not policy.terms.published_at:
        raise Conflict("No hay condiciones publicadas.")
    if payload["terms_id"] != policy.terms_id or not payload["accepted"]:
        raise Conflict("Las condiciones cambiaron o falta tu aceptación expresa.")
    acceptance, _ = NetworkTermsAcceptance.objects.get_or_create(
        provider=provider, terms_id=policy.terms_id, defaults={"actor": actor},
    )
    TermsAcceptanceCommand.objects.create(actor=actor, key=key, acceptance=acceptance)
    return {"terms_id": str(acceptance.terms_id), "accepted_at": acceptance.accepted_at.isoformat()}
