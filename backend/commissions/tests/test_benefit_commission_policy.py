from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from accounts.models import User
from commissions.models import BenefitCommissionRule
from commissions.services import commercial_rate
from providers.models import Benefit, FolderBenefit, Provider, ProviderMembership
from referrals.models import CollaboratorProfile, FolderAccess


def api(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.mark.django_db
def test_admin_controls_eligibility():
    provider = Provider.objects.create(slug="policy", name="Policy", status="PUBLISHED")
    benefit = Benefit.objects.create(provider=provider, title="Oferta", conditions="Con reserva", status="PUBLISHED")
    admin = api(User.objects.create_superuser("admin@example.test"))
    owner = User.objects.create_user("owner@example.test", role="PROVIDER")
    ProviderMembership.objects.create(provider=provider, user=owner)
    collaborator = User.objects.create_user("collab@example.test", role="COLLABORATOR")
    path = f"/api/v1/admin/commission-rules/benefits/{benefit.pk}/"
    legacy = f"/api/v1/provider/providers/{provider.pk}/benefits/{benefit.pk}/commission-rate/"
    body = {"commissionable": True, "rate": 7, "version": None}
    BenefitCommissionRule.objects.create(benefit=benefit, rate=3)
    assert commercial_rate(benefit.pk) is None
    assert admin.get(path).data == {"commissionable": False, "rate": None, "version": None, "global_rate": "5.00"}
    for person in (owner, collaborator):
        assert api(person).get(path).status_code == 403
        assert api(person).patch(path, body, format="json", HTTP_IDEMPOTENCY_KEY="blocked").status_code == 403
    response = admin.patch(path, body, format="json", HTTP_IDEMPOTENCY_KEY="enable")
    assert response.status_code == 200, response.data
    assert "no-store" in response["Cache-Control"]
    assert commercial_rate(benefit.pk) == Decimal("7")
    assert admin.patch(path, body, format="json", HTTP_IDEMPOTENCY_KEY="enable").data == response.data
    assert admin.patch(path, body, format="json", HTTP_IDEMPOTENCY_KEY="stale").status_code == 409
    old_rate = api(owner).get(legacy).data
    assert old_rate["rate"] == 3 and "commissionable" not in old_rate
    assert api(owner).put(legacy, {"rate": 10, "version": old_rate["version"]}, format="json",
                          HTTP_IDEMPOTENCY_KEY="legacy").status_code == 200
    assert commercial_rate(benefit.pk) == Decimal("7")
    public = APIClient().get(f"/api/v1/catalog/benefits/{benefit.pk}/")
    assert public.status_code == 200 and "commissionable" not in str(public.data)
    owned = api(owner).get(legacy.removesuffix("commission-rate/"))
    assert owned.status_code == 200 and "commissionable" not in str(owned.data)
    tourist = User.objects.create_user("tourist@example.test", email_verified=True)
    profile = CollaboratorProfile.objects.create(user=collaborator, enabled=True)
    FolderBenefit.assign(profile.pk, benefit.pk)
    FolderAccess.objects.create(tourist=tourist, collaborator=profile, qr_version=profile.qr_version)
    folder = api(tourist).get(f"/api/v1/folders/{profile.pk}/benefits/")
    assert folder.status_code == 200 and "commissionable" not in str(folder.data)
    response = admin.patch(path, {"commissionable": True, "rate": None, "version": response.data["version"]},
                           format="json", HTTP_IDEMPOTENCY_KEY="global")
    assert response.status_code == 200
    assert commercial_rate(benefit.pk) == Decimal("5")
    assert admin.patch(path, {"commissionable": False, "rate": None, "version": response.data["version"]},
                       format="json", HTTP_IDEMPOTENCY_KEY="exclude").status_code == 200
    assert commercial_rate(benefit.pk) is None


@pytest.mark.django_db
def test_first_admin_policy_does_not_change_legacy_rate_or_version():
    provider = Provider.objects.create(slug="isolated-policy", name="Policy")
    benefit = Benefit.objects.create(provider=provider, title="Oferta")
    admin = api(User.objects.create_superuser("admin@example.test"))
    owner = User.objects.create_user("owner@example.test", role="PROVIDER")
    ProviderMembership.objects.create(provider=provider, user=owner)
    owner_api = api(owner)
    path = f"/api/v1/admin/commission-rules/benefits/{benefit.pk}/"
    legacy = f"/api/v1/provider/providers/{provider.pk}/benefits/{benefit.pk}/commission-rate/"
    initial = owner_api.get(legacy).data
    assert initial == {"rate": None, "version": None, "global_rate": "5.00"}
    policy = admin.patch(path, {"commissionable": True, "rate": 7, "version": None}, format="json",
                         HTTP_IDEMPOTENCY_KEY="new-policy")
    assert policy.status_code == 200
    assert owner_api.get(legacy).data == initial
    noop = owner_api.put(legacy, {"rate": None, "version": None}, format="json", HTTP_IDEMPOTENCY_KEY="noop")
    assert noop.status_code == 200 and noop.data == initial
    legacy_saved = owner_api.put(legacy, {"rate": 3, "version": initial["version"]}, format="json",
                                 HTTP_IDEMPOTENCY_KEY="first-legacy-rate")
    assert legacy_saved.status_code == 200
    assert legacy_saved.data["rate"] == 3
    assert legacy_saved.data["version"] is not None
    assert admin.get(path).data == policy.data
    assert commercial_rate(benefit.pk) == Decimal("7")
