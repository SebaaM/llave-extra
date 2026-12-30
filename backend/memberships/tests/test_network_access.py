import pytest
from django.core.exceptions import ValidationError
from django.utils import timezone
from rest_framework.test import APIClient

from administration.models import HomeProposalConfig
from consumptions.models import ConsumptionCase, ContactInteraction
from consumptions.tests import test_activity, test_contacts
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
    provider.category = "Gastronomía"
    provider.latitude = "-54.80700"
    provider.longitude = "-68.31900"
    provider.save(update_fields=["category", "latitude", "longitude"])
    provider.image.save("test.png", png())
    benefit.image.save("test.png", png())
    benefit.featured = True
    benefit.save(update_fields=["featured"])
    HomeProposalConfig.objects.update_or_create(pk=1, defaults={"benefit_1": benefit})
    center = profiles[0].network_centers.create(provider=provider, position=1)
    public = APIClient()
    private = visits.client(tourist)
    network_url = f"/api/v1/folders/{profiles[0].pk}/network/"
    assert public.get("/api/v1/catalog/network/").data["count"] == 1
    assert public.get("/api/v1/catalog/categories/").data == {"results": ["Gastronomía"]}
    assert [row["id"] for row in public.get("/api/v1/catalog/map/places/").data["results"]] == [str(provider.pk)]
    assert [row["id"] for row in public.get("/api/v1/catalog/home-proposals/").data["results"]] == [str(benefit.pk)]
    assert public.get("/api/v1/catalog/benefits/?featured=true").data["count"] == 1
    assert private.get(network_url).data["centers"][0]["provider"]["id"] == str(provider.pk)
    assert private.get(network_url).data["count"] == 1
    assert test_activity.event(public, test_activity.VIEW, benefit_id=benefit.pk).status_code == 204
    assert test_activity.event(private, test_activity.VIEW, benefit_id=benefit.pk, folder_id=profiles[0].pk).status_code == 204
    assert test_activity.event(private, test_activity.SCAN, qr_token=visit).status_code == 204
    contact = test_contacts.post(network, key="contact-before-expiry")
    assert contact.status_code == 201
    case = ConsumptionCase.objects.order_by("-created_at").first()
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
    assert public.get("/api/v1/catalog/network/").data["count"] == 0
    assert public.get("/api/v1/catalog/categories/").data == {"results": []}
    assert public.get("/api/v1/catalog/map/places/").data == {"results": []}
    assert public.get("/api/v1/catalog/home-proposals/").data == {"results": []}
    assert private.get(network_url).data["count"] == 0
    assert private.get(network_url).data["centers"] == []
    assert profiles[0].network_centers.filter(pk=center.pk).exists()
    assert public.get("/api/v1/catalog/benefits/").data["count"] == 0
    assert public.get("/api/v1/catalog/benefits/?featured=true").data["count"] == 0
    for path in [f"catalog/benefits/{benefit.pk}/", f"catalog/benefits/{benefit.pk}/media/",
                 f"catalog/providers/{provider.pk}/media/"]:
        assert public.get("/api/v1/" + path).status_code == 404
    folder = f"/api/v1/folders/{profiles[0].pk}/providers/{provider.pk}/"
    for path in [folder, folder + "media/", folder + f"benefits/{benefit.pk}/", folder + f"benefits/{benefit.pk}/media/"]:
        assert private.get(path).status_code == 404
    assert private.post("/api/v3/consumptions/options/", {"qr_token": visit, "folder_id": str(profiles[0].pk)}, format="json").status_code == 403
    assert test_activity.event(public, test_activity.VIEW, benefit_id=benefit.pk).status_code == 403
    assert test_activity.event(private, test_activity.VIEW, benefit_id=benefit.pk, folder_id=profiles[0].pk).status_code in (400, 403)
    assert test_activity.event(private, test_activity.SCAN, qr_token=visit).status_code == 403
    assert visits.verify(network, visit, direct=True).status_code == 403
    assert visits.verify(network, visit, case=case, key="prior-visit").data == verification.data
    assert test_contacts.post(network).status_code in (400, 403)
    contact_replay = test_contacts.post(network, key="contact-before-expiry")
    assert contact_replay.status_code in (400, 403)
    assert ContactInteraction.objects.count() == 1
    assert owner.get(f"/api/v1/provider/providers/{provider.pk}/media/").status_code == 200
    assert owner.get(f"/api/v1/provider/commissions/{case.pk}/").status_code == 200
    assert visits.command(
        owner, case, "provider", "declare", outcome="CONSUMED", amount="100.00",
        deadline_choice="AFTER_48H", payment_policy_version="00000000-0000-0000-0000-000000000001",
        service_end_at="2026-12-17T12:00:00-03:00",
    ).status_code == 200
    totals = test_activity.report(provider_id=provider.pk)["totals"]
    assert totals["benefit_views"] == 2 and totals["provider_qr_scans"] == 1
    assert totals["contact_clicks"] == totals["verified_visits"] == totals["declared_sales"] == 1
    FolderBenefit.remove(profiles[1].pk, benefit.pk)
    with pytest.raises(ValidationError):
        FolderBenefit.assign(profiles[1].pk, benefit.pk)
    NetworkEnrollmentPeriod.objects.create(
        provider=provider, plan=plan, plan_name=plan.name, price=plan.price, months=1,
        starts_on=today, ends_on=add_months(today, 1), paid_on=today,
        reference="renovado", actor=actor,
    )
    assert public.get(f"/api/v1/catalog/benefits/{benefit.pk}/").status_code == 200
    assert public.get("/api/v1/catalog/network/").data["count"] == 1
    assert public.get("/api/v1/catalog/categories/").data == {"results": ["Gastronomía"]}
    assert private.get(network_url).data["centers"][0]["provider"]["id"] == str(provider.pk)
    contact_replay = test_contacts.post(network, key="contact-before-expiry")
    assert contact_replay.status_code == contact.status_code and contact_replay.data == contact.data
    assert ContactInteraction.objects.count() == 1
    benefit.status = "INACTIVE"
    benefit.save(update_fields=["status"])
    assert public.get(f"/api/v1/catalog/benefits/{benefit.pk}/").status_code == 404
