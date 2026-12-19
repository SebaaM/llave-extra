import pytest
from django.core.exceptions import ValidationError
from django.utils import timezone
from rest_framework.test import APIClient

from consumptions.tests import test_contacts
from consumptions.tests import test_visit_verification as visits
from memberships.models import (
    NetworkEnrollmentPeriod,
    NetworkPlan,
    NetworkPolicy,
    NetworkTerms,
    NetworkTermsAcceptance,
)
from memberships.services import add_months
from providers.models import FolderBenefit
from providers.tests.test_catalog import png

network = test_contacts.network
visit = visits.visit
pytestmark = pytest.mark.django_db(transaction=True)


def test_expired_provider_filtered_from_catalog_hero_folder_media_and_network(network, visit):
    tourist, provider, benefit, profiles = network
    owner, admin = visits.parties(network)
    actor = admin.handler._force_user
    provider.image.save("test.png", png())
    benefit.image.save("test.png", png())
    benefit.featured = True
    benefit.save(update_fields=["featured"])
    case = visits.open_case(network)
    verification = visits.verify(network, visit, case=case, key="prior-visit")
    assert verification.status_code == 201
    terms = NetworkTerms.objects.create(version="prueba", text="Documento sintético", actor=actor, published_at=timezone.now())
    NetworkPolicy.objects.create(enforced=True, terms=terms)
    NetworkTermsAcceptance.objects.create(provider=provider, terms=terms, actor=owner.handler._force_user)
    plan = NetworkPlan.objects.create(name="Plan", price=20, months=1)
    today = timezone.localdate()
    NetworkEnrollmentPeriod.objects.create(
        provider=provider, plan=plan, plan_name=plan.name, price=plan.price, months=1,
        starts_on=add_months(today, -1), ends_on=add_months(add_months(today, -1), 1), paid_on=add_months(today, -1),
        reference="previo", actor=actor,
    )
    public = APIClient()
    assert public.get("/api/v1/catalog/benefits/").data["count"] == 0
    assert public.get("/api/v1/catalog/benefits/?featured=true").data["count"] == 0
    for path in [f"catalog/benefits/{benefit.pk}/", f"catalog/benefits/{benefit.pk}/media/",
                 f"catalog/providers/{provider.pk}/media/"]:
        assert public.get("/api/v1/" + path).status_code == 404
    private = visits.client(tourist)
    folder = f"/api/v1/folders/{profiles[0].pk}/providers/{provider.pk}/"
    for path in [folder, folder + "media/", folder + f"benefits/{benefit.pk}/", folder + f"benefits/{benefit.pk}/media/"]:
        assert private.get(path).status_code == 404
    assert private.post("/api/v3/consumptions/options/", {"qr_token": visit, "folder_id": str(profiles[0].pk)}, format="json").status_code == 403
    assert visits.verify(network, visit, direct=True).status_code == 403
    assert visits.verify(network, visit, case=case, key="prior-visit").data == verification.data
    assert test_contacts.post(network).status_code in (400, 403)
    assert owner.get(f"/api/v1/provider/providers/{provider.pk}/media/").status_code == 200
    assert owner.get(f"/api/v1/provider/commissions/{case.pk}/").status_code == 200
    assert visits.command(owner, case, "provider", "declare", outcome="CONSUMED", amount="100.00").status_code == 200
    FolderBenefit.remove(profiles[1].pk, benefit.pk)
    with pytest.raises(ValidationError):
        FolderBenefit.assign(profiles[1].pk, benefit.pk)
    NetworkEnrollmentPeriod.objects.create(
        provider=provider, plan=plan, plan_name=plan.name, price=plan.price, months=1,
        starts_on=today, ends_on=add_months(today, 1), paid_on=today,
        reference="renovado", actor=actor,
    )
    assert public.get(f"/api/v1/catalog/benefits/{benefit.pk}/").status_code == 200
    benefit.status = "INACTIVE"
    benefit.save(update_fields=["status"])
    assert public.get(f"/api/v1/catalog/benefits/{benefit.pk}/").status_code == 404
