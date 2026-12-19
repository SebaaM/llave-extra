import pytest
from rest_framework.test import APIClient

from accounts.models import User
from providers.models import Benefit, Provider, ProviderMembership


def api(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.mark.django_db
def test_contact_channels_are_explicit_and_versioned():
    provider = Provider.objects.create(slug="contact", name="Contact", contact="Texto histórico", status="PUBLISHED")
    benefit = Benefit.objects.create(provider=provider, title="Oferta", conditions="Con reserva", status="PUBLISHED")
    owner = User.objects.create_user("owner@example.test", role="PROVIDER")
    ProviderMembership.objects.create(provider=provider, user=owner)
    other = api(User.objects.create_user("other@example.test", role="PROVIDER"))
    admin = api(User.objects.create_superuser("admin@example.test"))
    own = api(owner)
    path = f"/api/v1/provider/providers/{provider.pk}/"
    admin_path = f"/api/v1/admin/providers/{provider.pk}/"
    initial = admin.get(admin_path).data
    assert initial["contact_whatsapp"] == initial["contact_email"] == ""
    for field, value in (("contact_whatsapp", "123456"), ("contact_email", "wrong")):
        invalid = own.patch(path, {field: value, "contact_version": initial["contact_version"]}, format="json")
        assert invalid.status_code == 400 and field in invalid.data
    assert other.patch(path, {"contact_email": "other@example.test"}, format="json").status_code == 404
    assert own.patch(path, {"contact_email": "sample@example.test"}, format="json").status_code == 409
    response = own.patch(path, {
        "contact_whatsapp": "+54 9 1234 567890", "contact_email": "sample@example.test",
        "contact_version": initial["contact_version"],
    }, format="json")
    assert response.status_code == 200, response.data
    assert response.data["contact_whatsapp"] == "+5491234567890"
    assert response.data["contact"] == "Texto histórico"
    public = APIClient().get(f"/api/v1/catalog/benefits/{benefit.pk}/").data["provider"]
    assert public["contact_version"] == response.data["contact_version"] != initial["contact_version"]
    assert public["contact_email"] == "sample@example.test"
    assert public["contact_whatsapp"] == "+5491234567890"
    assert admin.patch(admin_path, {"contact_email": "", "version": initial["version"]}, format="json").status_code == 409
    version = admin.get(admin_path).data["version"]
    cleared = admin.patch(admin_path, {"contact_email": "", "contact_whatsapp": "", "version": version}, format="json")
    assert cleared.status_code == 200, cleared.data
    assert cleared.data["contact_whatsapp"] == cleared.data["contact_email"] == ""
    outdated = own.patch(path, {"contact_email": "sample@example.test", "contact_version": public["contact_version"]},
                         format="json")
    assert outdated.status_code == 409
    description = own.patch(path, {"description": "Descripción actualizada"}, format="json")
    assert description.status_code == 200
    assert description.data["contact_email"] == description.data["contact_whatsapp"] == ""
    assert description.data["contact_version"] == cleared.data["contact_version"]
    updated = own.patch(path, {"contact_email": "another@example.test", "contact_version": cleared.data["contact_version"]},
                        format="json")
    assert updated.status_code == 200
    assert updated.data["contact_email"] == "another@example.test"
    assert updated.data["contact_whatsapp"] == ""
    assert updated.data["contact_version"] != cleared.data["contact_version"]
