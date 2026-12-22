from django.db import transaction
from django.views.decorators.debug import sensitive_variables
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.models import User
from administration.models import AdminAudit
from credits.models import ProviderConsumptionCredential
from credits.services import Conflict, parse_provider_qr
from providers.access import locked_provider_eligibility
from providers.catalog import catalog_benefits
from providers.models import CatalogConfig, Provider

from .models import BenefitInteraction


def store_event(actor, key, kind, *, provider=None, collaborator=None, benefit=None):
    values = {"kind": kind, "provider_id": provider.pk if provider else None,
              "collaborator_id": collaborator.pk if collaborator else None,
              "benefit_id": benefit.pk if benefit else None}
    demo_actor = actor is not None and AdminAudit.objects.filter(
        action="DEMO_ACTIVITY", resource="users", object_id=str(actor.pk),
    ).exists()
    prior, created = BenefitInteraction.objects.get_or_create(
        tourist=actor, key=key, defaults={**values,
            "demo": bool(demo_actor or (provider and provider.demo) or (benefit and benefit.demo))},
    )
    if not created and any(getattr(prior, field) != value for field, value in values.items()):
        raise Conflict("La clave se utilizó para otra interacción.")


@transaction.atomic
def record_view(user, key, benefit_id, folder_id=None):
    actor = User.objects.select_for_update().filter(pk=user.pk, is_active=True, role=User.Role.TOURIST).first() if user.is_authenticated else None
    if folder_id:
        if actor is None:
            raise PermissionDenied("Solo clientes activos")
        with locked_provider_eligibility(actor, folder_id, None, benefit_id=benefit_id) as (profile, provider):
            benefit = catalog_benefits().get(pk=benefit_id)
            store_event(actor, key, BenefitInteraction.Kind.BENEFIT_VIEW, provider=provider, collaborator=profile, benefit=benefit)
    else:
        config, _ = CatalogConfig.objects.select_for_update().get_or_create(singleton=1, defaults={"enabled": True})
        if not config.enabled:
            raise PermissionDenied("Catálogo no disponible")
        provider_id = catalog_benefits().filter(pk=benefit_id).values_list("provider_id", flat=True).first()
        provider = Provider.objects.select_for_update().filter(pk=provider_id).first()
        benefit = catalog_benefits().select_for_update(of=("self",)).filter(pk=benefit_id, provider=provider).first()
        if benefit is None:
            raise PermissionDenied("Beneficio no disponible")
        store_event(actor, key, BenefitInteraction.Kind.BENEFIT_VIEW, provider=provider, benefit=benefit)


@transaction.atomic
@sensitive_variables("qr_token")
def record_scan(user, key, qr_token, folder_id=None):
    actor = User.objects.select_for_update().get(pk=user.pk)
    if not actor.is_active or actor.role != User.Role.TOURIST:
        raise PermissionDenied("Solo clientes activos")
    provider_id, version = parse_provider_qr(qr_token)
    with locked_provider_eligibility(actor, folder_id, provider_id) as (profile, provider):
        if not ProviderConsumptionCredential.objects.filter(provider=provider, qr_version=version).exclude(pin_hash="").exists():
            raise ValidationError({"qr_token": "QR inválido"})
        store_event(actor, key, BenefitInteraction.Kind.PROVIDER_QR_SCAN, provider=provider, collaborator=profile)
