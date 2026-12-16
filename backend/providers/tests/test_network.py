from datetime import timedelta
from io import BytesIO

import pytest
from django.contrib.admin.sites import AdminSite
from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction
from django.test import RequestFactory
from django.utils import timezone
from drf_spectacular.generators import SchemaGenerator
from PIL import Image
from rest_framework.test import APIClient

from accounts.models import User
from providers.admin import CatalogConfigAdmin, FolderBenefitAdmin
from providers.models import (
    Benefit,
    CatalogConfig,
    FolderBenefit,
    FolderNetworkCenter,
    Provider,
    Publication,
)
from referrals.models import CollaboratorProfile, FolderAccess

CENTERS = "/api/v1/collaborator/network-centers/"
RECOMMENDATIONS = "/api/v1/collaborator/recommendations/"


def png():
    output = BytesIO()
    Image.new("RGB", (8, 8), "blue").save(output, format="PNG")
    return ContentFile(output.getvalue(), name="network.png")


def published_provider(slug, name, titles=("Oferta",)):
    provider = Provider.objects.create(slug=slug, name=name, status=Publication.PUBLISHED)
    for title in titles:
        Benefit.objects.create(provider=provider, title=title, conditions="Condiciones", status=Publication.PUBLISHED)
    return provider


@pytest.fixture
def folder(db):
    user = User.objects.create_user("owner@example.test", role=User.Role.COLLABORATOR)
    profile = CollaboratorProfile.objects.create(user=user, enabled=True, network_page_size=10)
    tourist = User.objects.create_user("reader@example.test")
    FolderAccess.objects.create(tourist=tourist, collaborator=profile, qr_version=profile.qr_version)
    owner, reader = APIClient(), APIClient()
    owner.force_authenticate(user)
    reader.force_authenticate(tourist)
    return profile, owner, reader


def set_centers(owner, *providers):
    return owner.put(CENTERS, {"provider_ids": [str(p.pk) for p in providers]}, format="json")


def test_network_center_constraints(folder):
    profile, _, _ = folder
    first, second = published_provider("a", "A"), published_provider("b", "B")
    profile.network_centers.create(provider=first, position=1)
    for provider, position in ((first, 2), (second, 1), (second, 3)):
        with pytest.raises(IntegrityError), transaction.atomic():
            FolderNetworkCenter.objects.create(collaborator=profile, provider=provider, position=position)


def test_network_centers_openapi():
    schema = SchemaGenerator().get_schema(public=True)
    definitions = schema["components"]["schemas"]
    assert "put" in schema["paths"][CENTERS]
    assert "center_provider_ids" in definitions["Recommendations"]["required"]
    assert "centers" in definitions["FolderNetworkPage"]["required"]
    assert "centers" not in definitions["PublicNetworkPage"]["properties"]


def test_private_network_pins_distinct_centers_in_order_across_pages(folder):
    profile, owner, reader = folder
    url = f"/api/v1/folders/{profile.pk}/network/"
    providers = [published_provider(f"p{i}", f"Local {i:02}") for i in range(13)]
    for provider in providers:
        FolderBenefit.assign(profile.pk, provider.benefits.get().pk)
    first, second = providers[-1], providers[0]
    Benefit.objects.create(provider=first, title="Ajenas", conditions="No", status=Publication.PUBLISHED)
    first.image.save("center.png", png())
    ids = [str(first.pk), str(second.pk)]
    for _ in range(2):
        response = set_centers(owner, first, second)
        assert response.status_code == 200 and response.json() == {"center_provider_ids": ids}
        assert "no-store" in response["Cache-Control"]
    assert owner.get(RECOMMENDATIONS).json()["center_provider_ids"] == ids
    assert "centers" not in APIClient().get("/api/v1/catalog/network/").json()
    CatalogConfig.objects.update(enabled=False)
    page1, page2 = reader.get(url).json(), reader.get(url, {"page": 2}).json()
    assert page1["centers"] == page2["centers"]
    assert [item["provider"]["id"] for item in page1["centers"]] == ids
    assert page1["centers"][0]["benefit_title"] == "Oferta"
    assert "folders/" in page1["centers"][0]["provider"]["image_url"]
    assert page1["count"] == page2["count"] == 13
    assert len(page1["results"]) == page1["presentation"]["page_size"] == 10
    assert page1["next"] and len(page2["results"]) == 1 and not page2["next"]
    assert [row["provider"]["id"] for row in page1["results"] + page2["results"]] == [
        str(provider.pk) for provider in providers[1:-1]
    ]
    FolderAccess.objects.filter(collaborator=profile).delete()
    assert reader.get(url, {"page": 2}).status_code == 404


def test_centers_require_own_enabled_profile_and_current_selection(folder):
    profile, owner, reader = folder
    other = User.objects.create_user("other@example.test", role=User.Role.COLLABORATOR)
    other_profile = CollaboratorProfile.objects.create(user=other, enabled=True)
    mine, theirs = published_provider("mine", "Mío"), published_provider("other", "Ajeno")
    FolderBenefit.assign(profile.pk, mine.benefits.get().pk)
    FolderBenefit.assign(other_profile.pk, theirs.benefits.get().pk)
    assert set_centers(APIClient(), mine).status_code == 401
    assert set_centers(reader, mine).status_code == 403
    assert set_centers(owner, mine).status_code == 200
    assert set_centers(owner, mine, mine).status_code == 400
    assert set_centers(owner, mine, theirs, published_provider("third", "Tres")).status_code == 400
    assert set_centers(owner, mine, theirs).status_code == 404
    foreign = {"provider_ids": [], "collaborator_id": str(other_profile.pk)}
    assert owner.put(CENTERS, foreign, format="json").status_code == 400
    assert owner.get(RECOMMENDATIONS).json()["center_provider_ids"] == [str(mine.pk)]
    CollaboratorProfile.objects.filter(pk=profile.pk).update(enabled=False)
    assert set_centers(owner).status_code == 403


def test_centers_revalidate_eligibility_and_allow_empty_periphery(folder):
    profile, owner, reader = folder
    url = f"/api/v1/folders/{profile.pk}/network/"
    provider = published_provider("local", "Local", ("A", "B"))
    benefit = provider.benefits.get(title="A")
    FolderBenefit.assign(profile.pk, benefit.pk)
    assert set_centers(owner, provider).status_code == 200
    page = reader.get(url).json()
    assert len(page["centers"]) == page["count"] == 1
    assert page["results"] == [] and page["next"] is None
    Benefit.objects.filter(pk=benefit.pk).update(valid_until=timezone.localdate() - timedelta(days=1))
    assert set_centers(owner, provider).status_code == 404
    assert owner.get(RECOMMENDATIONS).json()["center_provider_ids"] == []
    assert reader.get(url).json()["centers"] == []
    Benefit.objects.filter(pk=benefit.pk).update(valid_until=None)
    Provider.objects.filter(pk=provider.pk).update(status=Publication.DRAFT)
    assert set_centers(owner, provider).status_code == 404
    assert reader.get(url).json()["count"] == 0
    assert set_centers(owner).json() == {"center_provider_ids": []}
    Provider.objects.filter(pk=provider.pk).update(status=Publication.PUBLISHED)
    assert reader.get(url).json()["centers"] == []


@pytest.mark.parametrize("bulk", [False, True])
def test_removing_final_selection_unpins_even_after_readding(folder, bulk):
    profile, owner, reader = folder
    provider = published_provider("local", "Local", ("A", "B"))
    a, b = provider.benefits.order_by("title")
    for benefit in (a, b):
        FolderBenefit.assign(profile.pk, benefit.pk)
    assert set_centers(owner, provider).status_code == 200
    assert owner.delete(f"{RECOMMENDATIONS}{a.pk}/").status_code == 204
    assert owner.get(RECOMMENDATIONS).json()["center_provider_ids"] == [str(provider.pk)]
    if bulk:
        admin = FolderBenefitAdmin(FolderBenefit, AdminSite())
        admin.delete_queryset(None, FolderBenefit.objects.filter(collaborator=profile))
    else:
        assert owner.delete(f"{RECOMMENDATIONS}{b.pk}/").status_code == 204
    FolderBenefit.assign(profile.pk, a.pk)
    assert owner.get(RECOMMENDATIONS).json()["center_provider_ids"] == []
    assert reader.get(f"/api/v1/folders/{profile.pk}/network/").json()["centers"] == []


@pytest.mark.django_db
def test_public_network_pages_unique_providers_and_selects_stable_benefit():
    config = CatalogConfig.objects.get(singleton=1)
    config.network_page_size = 10
    config.save(update_fields=["network_page_size"])
    providers = [published_provider(f"network-{i:02}", f"Proveedor {i:02}", ("Zeta", "Alfa")) for i in range(30)]
    client = APIClient()

    page1 = client.get("/api/v1/catalog/network/")
    page2 = client.get("/api/v1/catalog/network/", {"page": 2})

    assert page1.status_code == page2.status_code == 200
    assert "centers" not in page1.data
    assert page1.data["count"] == 30 and len(page1.data["results"]) == 10
    assert len(page2.data["results"]) == 10
    assert {x["provider"]["id"] for x in page1.data["results"]}.isdisjoint({x["provider"]["id"] for x in page2.data["results"]})
    assert page1.data["results"][0]["benefit_title"] == "Alfa"
    assert page1.data["results"][0]["benefit_id"] == providers[0].benefits.get(title="Alfa").pk
    assert page1.data["presentation"] == {
        "title": "Red Llave Extra", "layout": "RADIAL", "theme": "SAND", "background": "HARBOR",
        "page_size": 10, "interval_seconds": 10, "city": "Ushuaia",
    }
    assert page1.data["next"]
    assert set(page1.data["results"][0]) == {"provider", "benefit_id", "benefit_title"}
    assert "provenance" not in str(page1.data)
    assert APIClient().get("/api/v1/catalog/network/", {"page_size": 1}).status_code == 400


@pytest.mark.django_db
def test_network_folder_is_independent_private_and_revalidates_each_page():
    config = CatalogConfig.objects.get(singleton=1)
    config.network_title = "Pública"
    config.save(update_fields=["network_title"])
    tourist = User.objects.create_user("network-tourist@example.test", "Secret-123")
    collaborator = User.objects.create_user("network-collab@example.test", "Secret-123", role=User.Role.COLLABORATOR)
    profile = CollaboratorProfile.objects.create(user=collaborator, enabled=True, network_title="Recomendaciones", network_layout="ORBIT", network_theme="OCEAN", network_background="BEAGLE", network_page_size=10, network_interval_seconds=16)
    FolderAccess.objects.create(tourist=tourist, collaborator=profile, qr_version=profile.qr_version)
    client = APIClient()
    client.force_authenticate(tourist)
    providers = [published_provider(f"folder-network-{i:02}", f"Local {i:02}") for i in range(11)]
    for provider in providers:
        FolderBenefit.assign(profile.pk, provider.benefits.get().pk)
    providers[0].image.save("private.png", png())

    root = f"/api/v1/folders/{profile.pk}/network/"
    page1 = client.get(root)
    assert page1.status_code == 200 and page1.data["count"] == 11
    assert page1.data["centers"] == []
    assert page1.data["presentation"] == {"title": "Recomendaciones", "layout": "ORBIT", "theme": "OCEAN", "background": "BEAGLE", "page_size": 10, "interval_seconds": 16, "city": "Ushuaia"}
    assert "folders/" in page1.data["results"][0]["provider"]["image_url"]
    assert "provenance" not in str(page1.data)
    assert client.get(root, {"page": 2}).status_code == 200

    config.enabled = False
    config.save(update_fields=["enabled"])
    assert APIClient().get("/api/v1/catalog/network/").status_code == 404
    assert client.get(root).status_code == 200

    FolderAccess.objects.filter(tourist=tourist, collaborator=profile).delete()
    assert client.get(root, {"page": 2}).status_code == 404
    anonymous = APIClient().get(root).status_code
    assert anonymous == 401


@pytest.mark.django_db
def test_network_config_constraints_and_admin_roles():
    config = CatalogConfig.objects.get(singleton=1)
    with pytest.raises(IntegrityError), transaction.atomic():
        CatalogConfig.objects.filter(pk=1).update(network_page_size=9)
    profile_owner = User.objects.create_user("profile-owner@example.test", "Secret-123", role=User.Role.COLLABORATOR)
    profile = CollaboratorProfile.objects.create(user=profile_owner)
    with pytest.raises(IntegrityError), transaction.atomic():
        CollaboratorProfile.objects.filter(pk=profile.pk).update(network_interval_seconds=61)

    model_admin = CatalogConfigAdmin(CatalogConfig, AdminSite())
    request = RequestFactory().get("/admin/providers/catalogconfig/")
    for role in (User.Role.TOURIST, User.Role.PROVIDER, User.Role.COLLABORATOR):
        request.user = User.objects.create_user(f"{role.lower()}-network@example.test", "Secret-123", role=role, is_staff=True)
        assert not model_admin.has_change_permission(request)
    request.user = User.objects.create_user("admin-network@example.test", "Secret-123", role=User.Role.ADMIN, is_staff=True, is_superuser=True)
    assert model_admin.has_change_permission(request)
    assert not model_admin.has_add_permission(request)
    assert config.network_title == "Red Llave Extra"
