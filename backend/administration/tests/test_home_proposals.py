from datetime import timedelta
from uuid import uuid4

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from administration.models import AdminAudit, AdminCommand
from providers.models import Benefit, Provider, Publication

URL = "/api/v1/admin/home-proposals/"


@pytest.fixture
def admin_client():
    actor = User.objects.create_user("admin@example.test", role=User.Role.ADMIN, is_staff=True, is_superuser=True)
    client = APIClient()
    client.force_authenticate(actor)
    return client


@pytest.fixture
def offers():
    provider = Provider.objects.create(slug="comercio", name="Comercio", status=Publication.PUBLISHED)
    return [
        Benefit.objects.create(provider=provider, title="Publicado", conditions="Con reserva",
                               status=Publication.PUBLISHED, featured=True),
        Benefit.objects.create(provider=provider, title="Borrador", status=Publication.DRAFT),
        Benefit.objects.create(provider=provider, title="Futuro", conditions="Con reserva",
                               status=Publication.PUBLISHED, valid_from=timezone.localdate() + timedelta(days=1)),
    ]


def save(client, version, ids, key):
    return client.post(URL, {"version": version, "benefit_ids": ids}, format="json", HTTP_IDEMPOTENCY_KEY=key)


@pytest.mark.django_db
def test_endpoints_require_full_admin():
    client = APIClient()
    assert client.get(URL).status_code == 401
    assert client.post(URL, {}, format="json").status_code == 401
    for i, (role, active, staff, superuser) in enumerate([
        (User.Role.PROVIDER, True, True, False),
        (User.Role.ADMIN, False, True, True),
        (User.Role.ADMIN, True, False, True),
        (User.Role.ADMIN, True, True, False),
    ]):
        actor = User.objects.create_user(f"blocked-{i}@example.test", role=role,
                                         is_active=active, is_staff=staff, is_superuser=superuser)
        client.force_authenticate(actor)
        assert client.get(URL).status_code == 403
        assert client.post(URL, {}, format="json").status_code == 403


@pytest.mark.django_db
def test_order_eligibility_replay_conflict_clear_and_unchanged_hero(admin_client, offers):
    from administration.models import HomeProposalConfig

    public, draft, future = offers
    empty = admin_client.get(URL)
    assert empty.status_code == 200
    assert empty.data["selections"] == []
    assert not HomeProposalConfig.objects.exists()
    initial = empty.data["version"]
    ids = [str(row.pk) for row in (draft, future, public)]
    first = save(admin_client, initial, ids, "selection")
    assert first.status_code == 200
    assert first.data["version"] != initial
    assert first.data["selections"] == [
        {"id": str(row.pk), "title": row.title, "provider_name": "Comercio", "eligible": row == public}
        for row in (draft, future, public)
    ]
    assert admin_client.get(URL).data == first.data
    assert save(admin_client, initial, ids, "selection").data == first.data
    assert save(admin_client, initial, ids[::-1], "selection").status_code == 409
    assert save(admin_client, initial, ids[::-1], "stale").status_code == 409
    assert AdminAudit.objects.count() == AdminCommand.objects.count() == 1

    second = save(admin_client, first.data["version"], ids[::-1], "reorder")
    assert second.status_code == 200
    assert [row["id"] for row in second.data["selections"]] == ids[::-1]
    clear = save(admin_client, second.data["version"], [], "clear")
    assert clear.status_code == 200
    assert clear.data["selections"] == []
    assert clear.data["version"] not in {initial, first.data["version"], second.data["version"]}
    assert save(admin_client, first.data["version"], [], "selection").status_code == 409
    assert save(admin_client, initial, ids, "selection").data == first.data
    assert admin_client.get(URL).data == clear.data
    assert AdminAudit.objects.count() == AdminCommand.objects.count() == 3
    assert list(Benefit.objects.filter(featured=True).values_list("pk", flat=True)) == [public.pk]


@pytest.mark.django_db
def test_invalid_selection_does_not_change_state_or_leave_command(admin_client, offers):
    from administration.models import HomeProposalConfig

    initial = admin_client.get(URL).data
    valid = str(offers[0].pk)
    for invalid in ([valid, valid], [str(uuid4()) for _ in range(4)], [str(uuid4())], ["invalid"]):
        response = save(admin_client, initial["version"], invalid, "invalid")
        assert response.status_code == 400
        assert "benefit_ids" in response.data
        assert admin_client.get(URL).data == initial
    assert admin_client.post(URL, {"version": initial["version"], "benefit_ids": [valid]},
                             format="json").status_code == 400
    assert not HomeProposalConfig.objects.exists()
    assert not AdminCommand.objects.exists()
    assert not AdminAudit.objects.exists()


@pytest.mark.django_db
def test_failed_audit_rolls_back_selection_and_command(admin_client, offers, monkeypatch):
    from administration import home_proposals

    initial = admin_client.get(URL).data

    def fail_audit(*args):
        raise RuntimeError("audit unavailable")

    monkeypatch.setattr(home_proposals, "record_audit", fail_audit)
    with pytest.raises(RuntimeError, match="audit unavailable"):
        save(admin_client, initial["version"], [str(offers[0].pk)], "audit-failure")
    assert admin_client.get(URL).data == initial
    assert not home_proposals.HomeProposalConfig.objects.exists()
    assert not AdminCommand.objects.exists()
    assert not AdminAudit.objects.exists()


@pytest.mark.django_db
def test_database_constraints_and_delete_unsets_selection(admin_client, offers):
    from administration.models import HomeProposalConfig

    first, second, _ = offers
    for values in (
        {"singleton": 2},
        {"benefit_1": first, "benefit_2": first},
        {"benefit_1": first, "benefit_3": first},
        {"benefit_2": first, "benefit_3": first},
    ):
        with pytest.raises(IntegrityError), transaction.atomic():
            HomeProposalConfig.objects.create(**values)
    config = HomeProposalConfig.objects.create(benefit_1=first, benefit_3=second)
    earlier_version = admin_client.get(URL).data["version"]
    first.delete()
    config.refresh_from_db()
    assert config.benefit_1_id is None
    current = admin_client.get(URL).data
    assert [row["id"] for row in current["selections"]] == [str(second.pk)]
    assert current["version"] != earlier_version
