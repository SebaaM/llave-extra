import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from django.db import connections

from accounts.models import User
from administration.models import AdminAudit
from commissions import notifications, services
from commissions.communication_queries import unread_commission_messages
from commissions.models import (
    Commission,
    CommissionCommand,
    CommissionMailDelivery,
    CommissionMessage,
    CommissionNote,
)
from commissions.tests import test_commissions as fixtures
from commissions.tests.test_commissions import ADMIN, PROVIDER, client, command, detail, referred
from credits.models import Consumption
from referrals.models import CollaboratorProfile

pytestmark = pytest.mark.django_db
COLLABORATOR = "/api/v1/collaborator/commissions/"
network = fixtures.network


def messages(prefix, case):
    return f"{prefix}{case.pk}/messages/"


def send(api, prefix, case, text, key=None):
    return api.post(messages(prefix, case), {"text": text}, format="json", HTTP_IDEMPOTENCY_KEY=key or str(uuid.uuid4()))


def test_message_permissions_and_private_recovery(network):
    admin, tourist, profile, _, owner = network
    case = referred(network)
    foreign_provider = User.objects.create_user("another-provider@example.test", role=User.Role.PROVIDER)
    foreign_collaborator = User.objects.create_user("another-collaborator@example.test", role=User.Role.COLLABORATOR)
    CollaboratorProfile.objects.create(user=foreign_collaborator, enabled=True)
    bare_admin = User.objects.create_user("bare-admin@example.test", role=User.Role.ADMIN)
    for user, prefix, code in (
        (foreign_provider, PROVIDER, 404),
        (foreign_collaborator, COLLABORATOR, 404),
        (tourist, COLLABORATOR, 403),
        (bare_admin, ADMIN, 403),
    ):
        api = client(user)
        assert api.get(messages(prefix, case)).status_code == code
        assert send(api, prefix, case, "Consulta").status_code == code
        assert api.post(messages(prefix, case) + "read/", {"message_id": "1"}, format="json").status_code == code

    response = send(client(owner), PROVIDER, case, "¿Podemos revisar la transferencia?", "thread-first")
    assert response.status_code == 201
    assert response.data["mine"] and response.data["author_role"] == "PROVIDER"
    assert "no-store" in response["Cache-Control"]
    assert client(profile.user).get(messages(COLLABORATOR, case)).data["results"][0]["mine"] is False
    assert client(admin).get(messages(ADMIN, case)).data["results"][0]["author_name"] == owner.first_name
    assert CommissionCommand.objects.get(key="thread-first").response == {"id": response.data["id"]}
    owner.provider_memberships.all().delete()
    assert send(client(owner), PROVIDER, case, "¿Podemos revisar la transferencia?", "thread-first").status_code == 404


def test_message_replay_is_append_only_and_closed_cases_keep_history(network):
    admin, _, _, _, owner = network
    case = referred(network)
    a, p = client(admin), client(owner)
    version = detail(a, ADMIN, case)["version"]
    first = send(a, ADMIN, case, "Mensaje compartido", "thread-key")
    assert first.status_code == 201
    assert send(a, ADMIN, case, "Mensaje compartido", "thread-key").data == first.data
    assert send(a, ADMIN, case, "Otro mensaje", "thread-key").status_code == 409
    assert CommissionMessage.objects.filter(commission_id=case.pk).count() == 1
    audit = AdminAudit.objects.get(action="commissions.message", object_id=case.pk)
    assert audit.reason == "" and "Mensaje compartido" not in str(audit.changed_fields)
    assert detail(a, ADMIN, case)["version"] == version

    assert command(p, PROVIDER, case, "declare", outcome="NOT_CONSUMED", amount=None).status_code == 200
    assert command(a, ADMIN, case, "complete-no-commission", reason="Revisado").status_code == 200
    archived = a.get(messages(ADMIN, case))
    assert not archived.data["can_write"] and archived.data["results"] == [first.data]
    assert send(a, ADMIN, case, "Mensaje compartido", "thread-key").data == first.data
    assert send(p, PROVIDER, case, "Mensaje nuevo").status_code == 409

    tourist = User.objects.create_user("historical-communication@example.test")
    historical = referred(network, tourist=tourist, benefit=False)
    assert a.get(messages(ADMIN, historical)).status_code == 404
    tourist = User.objects.create_user("demo-communication@example.test")
    demo = referred(network, tourist=tourist, demo=True)
    assert a.get(messages(ADMIN, demo)).status_code == 404


def test_read_cursor_is_monotonic_and_count_matches_list(network):
    admin, _, profile, _, owner = network
    case = referred(network)
    tourist = User.objects.create_user("other-communication@example.test")
    other_case = referred(network, tourist=tourist)
    a, p, c = client(admin), client(owner), client(profile.user)
    first = send(p, PROVIDER, case, "Primero").data["id"]
    second = send(c, COLLABORATOR, case, "Segundo").data["id"]
    third = send(a, ADMIN, case, "Tercero").data["id"]
    other = send(a, ADMIN, other_case, "Otra comisión").data["id"]

    path = messages(PROVIDER, case)
    result = p.get(path + "?page_size=1")
    assert result.data["count"] == 3 and result.data["next"]
    assert result.data["unread_count"] == 2 and result.data["results"][0]["id"] == third
    assert c.get(messages(COLLABORATOR, case)).data["unread_count"] == 2
    assert p.post(path + "read/", {"message_id": other}, format="json").status_code == 404
    assert p.post(path + "read/", {"message_id": second}, format="json").data == {"unread_count": 1}
    assert p.post(path + "read/", {"message_id": first}, format="json").data == {"unread_count": 1}
    assert p.post(path + "read/", {"message_id": third}, format="json").data == {"unread_count": 0}
    assert c.get(messages(COLLABORATOR, case)).data["unread_count"] == 2
    counts = unread_commission_messages(Consumption.objects.filter(pk__in=[case.pk, other_case.pk]), owner)
    assert dict(counts.values_list("pk", "unread_count")) == {case.pk: 0, other_case.pk: 1}


def test_notes_and_review_use_a_separate_version_and_never_leak_to_participants(network):
    admin, _, profile, _, owner = network
    case = referred(network)
    a, p, c = client(admin), client(owner), client(profile.user)
    path = f"{ADMIN}{case.pk}/follow-up/"
    initial = a.get(path)
    assert initial.data["notes"] == [] and initial.data["review_on"] is None
    assert not Commission.objects.filter(pk=case.pk, follow_up__isnull=False).exists()
    financial_version = detail(a, ADMIN, case)["version"]
    body = {"version": initial.data["version"], "note": "Llamar pasado mañana", "review_on": "2026-12-07"}
    saved = a.patch(path, body, format="json", HTTP_IDEMPOTENCY_KEY="follow-up-save")
    assert saved.status_code == 200 and saved.data["notes"][0]["text"] == body["note"]
    assert saved.data["notes"][0]["author_name"] == admin.first_name
    assert saved.data["review_on"] == "2026-12-07"
    assert a.patch(path, body, format="json", HTTP_IDEMPOTENCY_KEY="follow-up-save").data == saved.data
    assert a.patch(path, body, format="json", HTTP_IDEMPOTENCY_KEY="stale-note").status_code == 409
    assert CommissionNote.objects.filter(follow_up_id=case.pk).count() == 1
    audit = AdminAudit.objects.get(action="commissions.follow-up", object_id=case.pk)
    assert audit.changed_fields == ["review_on", "note"] and not audit.reason
    assert CommissionCommand.objects.get(key="follow-up-save").response == {"id": str(case.pk)}
    assert p.get(path).status_code == c.get(path).status_code == 403
    for api, prefix in ((p, PROVIDER), (c, COLLABORATOR)):
        assert body["note"] not in str(api.get(messages(prefix, case)).data)
    assert body["note"] not in str(detail(p, PROVIDER, case))
    assert detail(a, ADMIN, case)["version"] == financial_version
    cleared = a.patch(path, {"version": saved.data["version"], "review_on": None},
                      format="json", HTTP_IDEMPOTENCY_KEY="follow-up-clear")
    assert cleared.status_code == 200 and cleared.data["review_on"] is None
    assert cleared.data["notes"] == saved.data["notes"]


@pytest.mark.django_db(transaction=True)
def test_message_to_provider_can_commit_while_provider_waits_for_financial_record(network, monkeypatch):
    _, _, profile, _, owner = network
    owner.email_verified = True
    owner.save(update_fields=["email_verified"])
    case = referred(network)
    version = detail(client(owner), PROVIDER, case)["version"]
    rendezvous = Barrier(2, timeout=5)
    lock_provider = services.locked_owned_provider
    enqueue = notifications.enqueue_message_notifications

    def lock_provider_at_rendezvous(*args):
        provider = lock_provider(*args)
        rendezvous.wait()
        return provider

    def enqueue_at_rendezvous(*args):
        rendezvous.wait()
        return enqueue(*args)

    monkeypatch.setattr(services, "locked_owned_provider", lock_provider_at_rendezvous)
    monkeypatch.setattr(notifications, "enqueue_message_notifications", enqueue_at_rendezvous)

    def send_note():
        try:
            return send(client(profile.user), COLLABORATOR, case, "Consulta durante la declaración").status_code
        finally:
            connections.close_all()

    def declare():
        try:
            return command(client(owner), PROVIDER, case, "declare", version=version,
                           outcome="NOT_CONSUMED", amount=None).status_code
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        msg, declaration = pool.submit(send_note), pool.submit(declare)
        assert msg.result(timeout=10) == 201
        assert declaration.result(timeout=10) == 200
    assert CommissionMailDelivery.objects.filter(message__commission_id=case.pk, recipient=owner).exists()


def test_timeline_read_marks_only_visible_messages(network):
    admin, _, profile, _, owner = network
    case = referred(network)
    another = referred(network, tourist=User.objects.create_user("another-thread@example.test"))
    CommissionMessage.objects.bulk_create([
        CommissionMessage(commission_id=case.pk, author=admin, author_name="Administración",
                          author_role="ADMIN", text=f"Mensaje {i}")
        for i in range(45)
    ])
    foreign = CommissionMessage.objects.create(commission_id=another.pk, author=admin, author_name="Administración",
                                               author_role="ADMIN", text="Otra comisión")
    p = client(owner)
    path = messages(PROVIDER, case)
    first = p.get(path, {"page_size": 20}).data
    shown = [entry["message_id"] for entry in first["timeline"] if entry["message_id"]]
    assert len(shown) == 20 and first["unread_count"] == 45
    assert p.post(path + "read/", {"message_ids": [*shown, str(foreign.pk)]}, format="json").status_code == 404
    assert p.get(path).data["unread_count"] == 45
    assert p.post(path + "read/", {"message_ids": shown}, format="json").data == {"unread_count": 25}
    assert p.post(path + "read/", {"message_ids": shown}, format="json").data == {"unread_count": 25}
    second = p.get(path, {"page_size": 20, "cursor": first["timeline_next"]}).data
    shown_second = [entry["message_id"] for entry in second["timeline"] if entry["message_id"]]
    assert len(shown_second) == 20 and set(shown).isdisjoint(shown_second)
    assert p.post(path + "read/", {"message_ids": shown_second}, format="json").data == {"unread_count": 5}
    counts = unread_commission_messages(Consumption.objects.filter(pk__in=[case.pk, another.pk]), owner)
    assert dict(counts.values_list("pk", "unread_count")) == {case.pk: 5, another.pk: 1}
    assert client(profile.user).get(messages(COLLABORATOR, case)).data["unread_count"] == 45
