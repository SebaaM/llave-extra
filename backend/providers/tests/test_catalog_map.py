from datetime import timedelta
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from providers.models import Benefit, CatalogConfig, Provider, ProviderMembership, Publication

MAP = "/api/v1/catalog/map/places/"
ADMIN = "/api/v1/admin/providers/"
LATITUDE = Decimal("-54.80700")
LONGITUDE = Decimal("-68.31900")


def offer(provider, title="Beneficio", **kwargs):
    return Benefit.objects.create(provider=provider, title=title, conditions="Con reserva",
                                  status=Publication.PUBLISHED, **kwargs)


@pytest.mark.django_db
def test_public_places_cover_full_catalog_and_follow_current_publication():
    providers = Provider.objects.bulk_create([
        Provider(slug=f"negocio-{index}", name=f"Negocio {index:02d}", status=Publication.PUBLISHED,
                 latitude=LATITUDE, longitude=LONGITUDE, address="Dirección comercial",
                 contact="Contacto comercial", hours="De 9 a 18", provenance="https://example.test/private")
        for index in range(35)
    ])
    Benefit.objects.bulk_create([
        Benefit(provider=provider, title="Oferta", conditions="Con reserva", status=Publication.PUBLISHED)
        for provider in providers
    ])
    offer(providers[0], title="Otro beneficio")
    Provider.objects.filter(pk=providers[1].pk).update(latitude=None, longitude=None)
    Provider.objects.filter(pk=providers[2].pk).update(status=Publication.INACTIVE)
    Benefit.objects.filter(provider=providers[3]).update(valid_until=timezone.localdate() - timedelta(days=1))
    Benefit.objects.filter(provider=providers[4]).update(valid_from=timezone.localdate() + timedelta(days=1))

    client = APIClient()
    response = client.get(MAP)
    assert response.status_code == 200
    assert "no-store" in response["Cache-Control"]
    rows = response.data["results"]
    assert [row["id"] for row in rows] == [str(p.pk) for p in [providers[0], *providers[5:]]]
    assert rows[0] == {
        "id": str(providers[0].pk), "name": "Negocio 00", "category": "", "address": "Dirección comercial",
        "contact": "Contacto comercial", "hours": "De 9 a 18", "website": "",
        "latitude": float(LATITUDE), "longitude": float(LONGITUDE),
    }
    assert rows[1]["latitude"] == rows[0]["latitude"]
    assert rows[1]["longitude"] == rows[0]["longitude"]

    Benefit.objects.filter(provider=providers[0]).update(valid_until=timezone.localdate() - timedelta(days=1))
    assert str(providers[0].pk) not in {row["id"] for row in client.get(MAP).data["results"]}
    CatalogConfig.objects.filter(singleton=1).update(enabled=False)
    assert client.get(MAP).data == {"results": []}


@pytest.mark.django_db
@pytest.mark.parametrize(("latitude", "longitude"), [(LATITUDE, None), (None, LONGITUDE), ("90.1", LONGITUDE), (LATITUDE, "-181")])
def test_postgresql_enforces_coordinate_pair(latitude, longitude):
    provider = Provider.objects.create(slug="sin-punto", name="Negocio")
    with pytest.raises(IntegrityError), transaction.atomic():
        Provider.objects.filter(pk=provider.pk).update(latitude=latitude, longitude=longitude)


@pytest.mark.django_db
def test_admin_can_find_confirm_update_and_remove_a_provider_point():
    admin = User.objects.create_superuser("map-admin@example.test", "Password!123")
    client = APIClient()
    client.force_authenticate(admin)
    provider = Provider.objects.create(slug="pendiente", name="Por ubicar")
    offer(provider)
    pending = client.get(ADMIN, {"location_pending": "true"}).data["results"]
    assert pending[0]["location_pending"] is True
    assert client.get(ADMIN, {"location_pending": "false"}).data["results"] == []

    path = f"{ADMIN}{provider.pk}/"
    start = {"version": pending[0]["version"]}
    assert client.patch(path, {**start, "latitude": str(LATITUDE)}, format="json").status_code == 400
    assert client.patch(path, {**start, "latitude": "91", "longitude": str(LONGITUDE)}, format="json").status_code == 400
    updated = client.patch(path, {**start, "latitude": str(LATITUDE), "longitude": str(LONGITUDE)}, format="json")
    assert updated.status_code == 200
    assert updated.data["location_pending"] is False
    assert client.get(ADMIN, {"location_pending": "true"}).data["results"] == []
    assert client.patch(path, {**start, "latitude": None, "longitude": None}, format="json").status_code == 409
    removed = client.patch(path, {"version": updated.data["version"], "latitude": None, "longitude": None}, format="json")
    assert removed.status_code == 200
    assert removed.data["location_pending"] is True


@pytest.mark.django_db
@pytest.mark.parametrize("as_admin", [True, False])
def test_address_change_requires_a_new_confirmation(as_admin):
    user = (User.objects.create_superuser("operator@example.test", "Password!123") if as_admin
            else User.objects.create_user("operator@example.test", "Password!123", role=User.Role.PROVIDER))
    provider = Provider.objects.create(
        slug="comercio", name="Comercio", status=Publication.PUBLISHED, address="Dirección anterior",
        latitude=LATITUDE, longitude=LONGITUDE,
    )
    offer(provider)
    client = APIClient()
    client.force_authenticate(user)
    body = {"address": "Dirección nueva"}
    if as_admin:
        path = f"{ADMIN}{provider.pk}/"
        body["version"] = client.get(path).data["version"]
    else:
        ProviderMembership.objects.create(user=user, provider=provider)
        path = f"/api/v1/provider/providers/{provider.pk}/"
    assert len(APIClient().get(MAP).data["results"]) == 1
    assert client.patch(path, body, format="json").status_code == 200
    assert APIClient().get(MAP).data == {"results": []}
    provider.refresh_from_db()
    assert provider.address == "Dirección nueva"
    assert provider.latitude is None and provider.longitude is None
