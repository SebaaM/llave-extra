from types import SimpleNamespace
from unittest.mock import patch

import pytest
from django.contrib.admin import AdminSite
from django.db import IntegrityError, transaction
from rest_framework.test import APIClient

from accounts.admin import LlaveUserAdmin
from accounts.models import AuthSession, User
from accounts.security import issue_session
from administration.models import AdminAudit, AdminCommand
from administration.resource_versions import admin_resource_version
from credits.models import Consumption, Wallet
from credits.services import credit_wallet
from providers.models import Benefit, Provider, ProviderMembership, Publication
from referrals.models import CollaboratorProfile
from shop.models import Order, Product, ShopSettings
from shop.services import checkout

from .test_management import parallel_domain_calls


def endpoint(user):
    return f"/api/v1/admin/users/{user.pk}/actions/onboard/"


def request_as(actor, user, payload, key="onboarding-test"):
    client = APIClient()
    client.force_authenticate(user=actor)
    return client.post(endpoint(user), payload, format="json", HTTP_IDEMPOTENCY_KEY=key)


@pytest.fixture
def scenario():
    admin = User.objects.create_superuser("onboard-admin@example.test", "test-only")
    user = User.objects.create_user("onboard-client@example.test", "test-only", email_verified=True)
    business = Provider.objects.create(
        name="Negocio de prueba", slug="negocio-incorporacion", status=Publication.PUBLISHED,
    )
    return admin, user, business


@pytest.mark.django_db
@pytest.mark.parametrize("role", (User.Role.PROVIDER, User.Role.COLLABORATOR))
def test_onboarding_preserves_account_revokes_old_sessions_and_replays(scenario, role):
    admin, user, business = scenario
    access, _ = issue_session(user)
    with transaction.atomic():
        credit_wallet(user.pk, 25, "fixture:onboard")
    product = Product.objects.create(name="Producto de prueba", active=True, stock=1, price_credits=5)
    ShopSettings.objects.create(
        pickup_enabled=True, pickup_name="Punto", pickup_address="Calle", pickup_hours="9-18",
    )
    order, _ = checkout(
        user.pk, mode=Order.Mode.CREDITS, items=[{"product_id": str(product.pk), "quantity": 1}],
        idempotency_key="onboard-test-purchase",
    )
    visit = Consumption.objects.create(tourist=user, provider=business, award=20, rule_snapshot={})
    password_hash = user.password
    payload = {"role": role, "version": admin_resource_version(user)}
    if role == User.Role.PROVIDER:
        payload.update(provider_id=str(business.pk), provider_version=admin_resource_version(business))

    response = request_as(admin, user, payload)
    assert response.status_code == 200, response.data
    assert request_as(admin, user, payload).data == response.data
    user.refresh_from_db()
    assert (user.role, user.email, user.email_verified, user.password) == (
        role, "onboard-client@example.test", True, password_hash,
    )
    assert Wallet.objects.get(tourist=user).balance == 20
    assert Order.objects.get(pk=order.pk).state == Order.State.PAID
    assert Consumption.objects.filter(pk=visit.pk, tourist=user).exists()
    assert AuthSession.objects.get(user=user).revoked_at is not None
    old_client = APIClient()
    old_client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
    assert old_client.get("/api/v1/auth/me/").status_code == 401
    assert AdminAudit.objects.filter(action="users.onboard", object_id=str(user.pk)).count() == 1

    new_access, _ = issue_session(user)
    workspace = APIClient()
    workspace.credentials(HTTP_AUTHORIZATION=f"Bearer {new_access}")
    if role == User.Role.PROVIDER:
        assert list(user.provider_memberships.values_list("provider_id", flat=True)) == [business.pk]
        assert response.data["provider_id"] == str(business.pk)
        assert response.data["collaborator_id"] is None
        assert workspace.get(f"/api/v1/provider/providers/{business.pk}/").status_code == 200
    else:
        profile = CollaboratorProfile.objects.get(user=user, enabled=True)
        assert not profile.folder_benefits.exists()
        assert response.data["collaborator_id"] == str(profile.pk)
        benefit = Benefit.objects.create(
            provider=business, title="Beneficio de prueba",
            conditions="Una visita por persona.", status=Publication.PUBLISHED,
        )
        assert workspace.get("/api/v1/collaborator/recommendations/").data["recommendations"] == []
        assert workspace.put(f"/api/v1/collaborator/recommendations/{benefit.pk}/", {}, format="json").status_code == 201
        assert profile.folder_benefits.filter(benefit=benefit).exists()


@pytest.mark.django_db
def test_onboarding_refuses_invalid_inputs_stale_business_and_deactivation(scenario):
    admin, user, business = scenario
    payload = {"role": User.Role.PROVIDER, "version": admin_resource_version(user)}
    assert request_as(admin, user, {**payload, "role": User.Role.ADMIN}).status_code == 400
    assert request_as(admin, user, payload).status_code == 400
    assert request_as(user, user, {**payload, "role": User.Role.COLLABORATOR}).status_code == 403
    payload.update(provider_id=str(business.pk), provider_version=admin_resource_version(business))
    Provider.objects.filter(pk=business.pk).update(name="Nombre actualizado")
    assert request_as(admin, user, payload).status_code == 409
    User.objects.filter(pk=user.pk).update(is_active=False)
    user.refresh_from_db()
    assert request_as(admin, user, {"role": User.Role.COLLABORATOR, "version": admin_resource_version(user)}).status_code == 409
    assert not AdminCommand.objects.filter(action="users.onboard").exists()
    assert not ProviderMembership.objects.filter(user=user).exists()
    assert not CollaboratorProfile.objects.filter(user=user).exists()


@pytest.mark.django_db
def test_failed_relationship_rolls_back_role_session_and_audit(scenario):
    admin, user, _ = scenario
    issue_session(user)
    with patch("administration.onboarding.CollaboratorProfile.objects.create", side_effect=IntegrityError), pytest.raises(IntegrityError):
        request_as(admin, user, {"role": User.Role.COLLABORATOR, "version": admin_resource_version(user)})
    user.refresh_from_db()
    assert user.role == User.Role.TOURIST
    assert AuthSession.objects.get(user=user).revoked_at is None
    assert not AdminAudit.objects.filter(action="users.onboard").exists()
    assert not AdminCommand.objects.filter(action="users.onboard").exists()


@pytest.mark.django_db
def test_technical_admin_preserves_an_operational_role_when_saving_a_stale_form(scenario):
    admin, user, business = scenario
    stale_user = User.objects.get(pk=user.pk)
    stale_user.first_name = "Nombre actualizado"
    response = request_as(admin, user, {
        "version": admin_resource_version(user),
        "role": User.Role.PROVIDER,
        "provider_id": str(business.pk),
        "provider_version": admin_resource_version(business),
    })
    assert response.status_code == 200

    technical_admin = LlaveUserAdmin(User, AdminSite())
    technical_admin.save_model(None, stale_user, SimpleNamespace(changed_data=["first_name", "role"]), True)
    user.refresh_from_db()
    assert user.first_name == "Nombre actualizado"
    assert user.role == User.Role.PROVIDER
    assert user.provider_memberships.get().provider_id == business.pk
    assert {"role", "is_superuser"} <= set(technical_admin.get_readonly_fields(None, user))
    assert AdminCommand.objects.filter(action="users.onboard").count() == 1


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("same_command", (True, False))
def test_concurrent_onboarding_creates_one_relationship(scenario, same_command):
    admin, user, business = scenario
    version = admin_resource_version(user)
    collaborator = {"role": User.Role.COLLABORATOR, "version": version}
    provider = {
        "role": User.Role.PROVIDER, "version": version,
        "provider_id": str(business.pk), "provider_version": admin_resource_version(business),
    }
    other = admin if same_command else User.objects.create_superuser("onboard-other@example.test", "test-only")
    first, second = parallel_domain_calls(
        lambda: request_as(admin, user, collaborator),
        lambda: request_as(other, user, collaborator if same_command else provider),
    )
    if same_command:
        assert first.status_code == second.status_code == 200
        assert first.data == second.data
    else:
        assert sorted((first.status_code, second.status_code)) == [200, 409]
    assert AdminAudit.objects.filter(action="users.onboard").count() == 1
    assert ProviderMembership.objects.filter(user=user).count() + CollaboratorProfile.objects.filter(user=user).count() == 1
