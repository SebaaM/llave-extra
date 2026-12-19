import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from smtplib import SMTPException
from threading import Event

import pytest
from django.core import mail
from django.db import connection, connections, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from administration.models import AdminAudit
from commissions.models import CommissionCommand, CommissionMessage
from commissions.notification_models import CommissionMailDelivery
from commissions.notifications import (
    DEFAULT_VERSION,
    _claim_delivery,
    _delivery_address,
    enqueue_message_notifications,
    process_commission_mail,
)
from commissions.services import record_referral
from consumptions.tests.factories import legacy_credit
from providers.models import Provider, ProviderMembership
from referrals.models import CollaboratorProfile

pytestmark = pytest.mark.django_db(transaction=True)
GLOBAL = "/api/v1/admin/commissions/notification-settings/"
PROVIDER = "/api/v1/provider/commissions/notification-preferences/"
COLLABORATOR = "/api/v1/collaborator/commissions/notification-preferences/"
State = CommissionMailDelivery.State


@pytest.fixture
def case():
    admin = User.objects.create_superuser("comisiones@example.test")
    tourist = User.objects.create_user("turista-aviso@example.test", email_verified=True)
    provider_user = User.objects.create_user(
        "prestador-aviso@example.test", role=User.Role.PROVIDER, email_verified=True,
    )
    collaborator = User.objects.create_user(
        "colaborador-aviso@example.test", role=User.Role.COLLABORATOR, email_verified=True,
    )
    provider = Provider.objects.create(name="Comercio de prueba", slug="aviso-test")
    ProviderMembership.objects.create(provider=provider, user=provider_user)
    profile = CollaboratorProfile.objects.create(user=collaborator, enabled=True)
    with transaction.atomic():
        consumption = legacy_credit(
            tourist=tourist, provider=provider, collaborator=profile, benefit_id=uuid.uuid4(),
            benefit_title="Beneficio de prueba", award=0, rule_snapshot={},
        )
        record_referral(consumption)
    return (admin, provider_user, collaborator, tourist, consumption.commission)


def client(user):
    api = APIClient()
    api.force_authenticate(user=user)
    return api


def setting(api, url, enabled, *, version=None, key=None):
    if version is None:
        version = api.get(url).data["version"]
    response = api.patch(url, {"enabled": enabled, "version": version}, format="json",
                         HTTP_IDEMPOTENCY_KEY=key or str(uuid.uuid4()))
    return response


def queue_message(commission, author):
    with transaction.atomic():
        message = CommissionMessage.objects.create(
            commission=commission, author=author, author_role=author.role,
            author_name="Identidad privada", text="Contenido que debe quedar en el panel",
        )
        enqueue_message_notifications(message, commission, author)
        enqueue_message_notifications(message, commission, author)
    return message


def test_preferences_are_private_versioned_and_audited(case):
    admin, provider, collaborator, tourist, _ = case
    administrative = client(admin)
    assert client(provider).get(GLOBAL).status_code == 403
    assert client(collaborator).get(PROVIDER).status_code == 403
    assert client(tourist).get(COLLABORATOR).status_code == 403
    response = administrative.get(GLOBAL)
    assert "no-store" in response["Cache-Control"]
    assert response.data == {"enabled": True, "version": str(DEFAULT_VERSION), "globally_enabled": True}
    disabled = setting(administrative, GLOBAL, False, version=str(DEFAULT_VERSION), key="disable-all")
    assert disabled.status_code == 200
    replay = setting(administrative, GLOBAL, False, version=str(DEFAULT_VERSION), key="disable-all")
    assert replay.data == disabled.data
    assert setting(administrative, GLOBAL, True, version=str(DEFAULT_VERSION)).status_code == 409
    assert setting(administrative, GLOBAL, True, version=str(DEFAULT_VERSION), key="disable-all").status_code == 409
    assert AdminAudit.objects.get().changed_fields == ["enabled"]
    assert client(provider).get(PROVIDER).data["globally_enabled"] is False
    assert client(provider).get(PROVIDER).data["enabled"] is True
    assert setting(client(provider), PROVIDER, False).status_code == 200
    assert setting(administrative, GLOBAL, True).status_code == 200
    assert client(provider).get(PROVIDER).data["enabled"] is False
    assert client(collaborator).get(COLLABORATOR).data["enabled"] is True
    assert CommissionCommand.objects.count() == 3


def test_cancelled_or_skipped_notifications_do_not_resume_on_reenable(case, mailoutbox):
    admin, provider, collaborator, _, commission = case
    administrative = client(admin)
    first = queue_message(commission, admin)
    assert first.mail_deliveries.count() == 2
    collaborator_api = client(collaborator)
    assert setting(collaborator_api, COLLABORATOR, False).status_code == 200
    assert queue_message(commission, provider).mail_deliveries.count() == 0
    assert setting(collaborator_api, COLLABORATOR, True).status_code == 200
    assert process_commission_mail() == 1
    assert [email.to for email in mailoutbox] == [[provider.email]]
    assert first.mail_deliveries.get(recipient=collaborator).state == State.CANCELED

    second = queue_message(commission, admin)
    assert setting(administrative, GLOBAL, False).status_code == 200
    skipped = queue_message(commission, provider)
    assert skipped.mail_deliveries.count() == 0
    assert setting(administrative, GLOBAL, True).status_code == 200
    assert set(second.mail_deliveries.values_list("state", flat=True)) == {State.CANCELED}
    assert process_commission_mail() == 0

    third = queue_message(commission, provider)
    assert list(third.mail_deliveries.values_list("recipient_id", flat=True)) == [collaborator.pk]
    assert process_commission_mail() == 1
    assert mailoutbox[-1].to == [collaborator.email]
    assert f"/colaborador/comisiones/{commission.pk}/mensajes" in mailoutbox[-1].body
    assert f"/prestador/consumos-referidos/{commission.pk}/mensajes" in mailoutbox[0].body
    for email in mailoutbox:
        assert "Contenido" not in email.body and "Identidad" not in email.body
        assert provider.email not in email.body and collaborator.email not in email.body


def test_worker_checks_current_membership_and_verified_email_before_dispatch(case, mailoutbox):
    admin, provider, collaborator, _, commission = case
    message = queue_message(commission, admin)
    ProviderMembership.objects.filter(user=provider).delete()
    User.objects.filter(pk=collaborator.pk).update(email_verified=False)
    assert process_commission_mail() == 2
    assert set(message.mail_deliveries.values_list("state", flat=True)) == {State.CANCELED}
    assert not mailoutbox


def test_disable_then_enable_cancels_previously_claimed_delivery_before_smtp(case, mailoutbox):
    _, provider, collaborator, _, commission = case
    message = queue_message(commission, provider)
    claim = _claim_delivery()
    assert claim.pk == message.mail_deliveries.get().pk
    assert _claim_delivery() is None
    account = client(collaborator)
    assert setting(account, COLLABORATOR, False).status_code == 200
    assert setting(account, COLLABORATOR, True).status_code == 200
    assert _delivery_address(claim) is None
    assert message.mail_deliveries.get().state == State.CANCELED
    assert not mailoutbox


@pytest.mark.parametrize("sent", [True, False])
def test_opt_out_during_admitted_smtp_keeps_outcome_and_prevents_retry(case, monkeypatch, sent):
    _, provider, collaborator, _, commission = case
    message = queue_message(commission, provider)
    account = client(collaborator)

    def send(email):
        assert email.to == [collaborator.email]
        assert not connection.in_atomic_block
        assert message.mail_deliveries.get().state == State.SENDING
        assert setting(account, COLLABORATOR, False).status_code == 200
        assert setting(account, COLLABORATOR, True).status_code == 200
        if not sent:
            raise SMTPException("SMTP no confirmó la entrega")
        return 1

    monkeypatch.setattr(mail.EmailMessage, "send", send)
    assert process_commission_mail() == 1
    assert message.mail_deliveries.get().state == (State.SENT if sent else State.CANCELED)
    assert process_commission_mail() == 0


def test_enqueuing_does_not_take_a_recipient_user_lock_after_commission(case):
    admin, provider, _, _, commission = case
    locked = Event()
    release = Event()

    def hold_recipient_lock():
        try:
            with transaction.atomic():
                User.objects.select_for_update().get(pk=provider.pk)
                locked.set()
                assert release.wait(10), "El encolado esperó el lock del destinatario."
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(hold_recipient_lock)
        assert locked.wait(10)
        try:
            message = queue_message(commission, admin)
        finally:
            release.set()
        future.result()
    assert message.mail_deliveries.filter(recipient_id=provider.pk).exists()


def test_smtp_retry_keeps_message_id_and_runs_outside_atomic(case, monkeypatch):
    _, provider, collaborator, _, commission = case
    message = queue_message(commission, provider)
    attempts = []

    def send(email):
        assert not connection.in_atomic_block
        assert email.to == [collaborator.email]
        attempts.append(email.extra_headers["Message-ID"])
        if len(attempts) == 1:
            raise SMTPException("Error de SMTP")
        return 1

    monkeypatch.setattr(mail.EmailMessage, "send", send)
    assert process_commission_mail() == 1
    delivery = message.mail_deliveries.get()
    assert delivery.state == State.PENDING
    assert delivery.attempts == 1
    assert process_commission_mail() == 0
    message.mail_deliveries.update(available_at=timezone.now() - timedelta(seconds=1))
    assert process_commission_mail() == 1
    delivery.refresh_from_db()
    assert delivery.state == State.SENT
    assert delivery.attempts == 2
    assert attempts[0] == attempts[1]
