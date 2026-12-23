import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier

import pytest
from django.db import DatabaseError, connection, connections, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.bank import replace_bank_details
from accounts.models import User
from commissions.models import BenefitCommissionRule, Commission, CommissionEvent, CommissionRule
from consumptions.models import (
    CaseEvent,
    CommercialMode,
    ConsumptionCase,
    ContactCommand,
    ContactInteraction,
)
from consumptions.tests.factories import legacy_credit
from credits.models import Consumption
from providers.models import Benefit, FolderBenefit, Provider, ProviderMembership, Publication
from referrals.models import CollaboratorProfile, FolderAccess

pytestmark = pytest.mark.django_db(transaction=True)
URL = "/api/v3/consumptions/contacts/"


@pytest.fixture
def network(request):
    if request.node.name not in ("test_legacy_mode_rejects_new_contact", "test_legacy_v2_receipt_and_v3_entry_modes", "test_legacy_visits_counted_once"):
        CommercialMode.objects.create(mode="ACTIVE")
    tourist = User.objects.create_user("contact@example.test", email_verified=True)
    provider = Provider.objects.create(
        name="Negocio", slug="negocio", status=Publication.PUBLISHED,
        contact_whatsapp="+5491234567890", contact_email="negocio@example.test",
    )
    benefit = Benefit.objects.create(provider=provider, title="Oferta", conditions="Con reserva", status=Publication.PUBLISHED)
    profiles = []
    for i in range(2):
        user = User.objects.create_user(f"collaborator{i}@example.test", role=User.Role.COLLABORATOR)
        profile = CollaboratorProfile.objects.create(user=user, enabled=True)
        FolderBenefit.assign(profile.pk, benefit.pk)
        FolderAccess.objects.create(tourist=tourist, collaborator=profile, qr_version=profile.qr_version)
        profiles.append(profile)
    BenefitCommissionRule.objects.create(benefit=benefit, commissionable=True, commercial_rate=7)
    return tourist, provider, benefit, profiles


def post(network, *, folder=0, key=None, channel="WHATSAPP", version=None, **extra):
    tourist, provider, benefit, profiles = network
    client = APIClient()
    client.force_authenticate(tourist)
    return client.post(URL, {
        "folder_id": str(profiles[folder].pk), "benefit_id": str(benefit.pk), "channel": channel,
        "contact_version": version or provider.contact_version, **extra,
    }, HTTP_IDEMPOTENCY_KEY=key or str(uuid.uuid4()), format="json")


def test_retry_lost_response(network):
    first = post(network, key="contact-1")
    replay = post(network, key="contact-1")
    assert first.status_code == replay.status_code == 201
    assert first.data == replay.data
    assert set(first.data) == {"recorded", "contact_event_id"}
    assert first["Cache-Control"] == "private, no-store"
    assert post(network, key="contact-1", channel="EMAIL").status_code == 409
    assert post(network, key="contact-1", destination="https://example.test").status_code == 400
    assert ContactInteraction.objects.count() == ContactCommand.objects.count() == CaseEvent.objects.count() == 1


def test_parallel_contacts_open_one_case(network):
    assert connection.vendor == "postgresql"
    barrier = Barrier(2)

    def contact(folder):
        try:
            barrier.wait(timeout=5)
            return post(network, folder=folder)
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(contact, [0, 1]))
    assert [result.status_code for result in results] == [201, 201]
    assert len({result.data["contact_event_id"] for result in results}) == 2
    assert ConsumptionCase.objects.count() == 1
    case = ConsumptionCase.objects.get()
    assert case.collaborator_id == case.events.get(kind="CONTACT_STARTED").interaction.collaborator_id
    assert case.events.filter(kind="CONTACT_REPEATED").count() == 1


def test_two_collaborators_preserve_first_attribution(network):
    _, _, benefit, profiles = network
    first = post(network)
    BenefitCommissionRule.objects.filter(benefit=benefit).update(commissionable=False, commercial_rate=None)
    second = post(network, folder=1, channel="EMAIL")
    assert first.status_code == second.status_code == 201
    assert set(second.data) == set(first.data)
    case = ConsumptionCase.objects.get()
    assert case.collaborator_id == profiles[0].pk
    assert case.commercial_rate == 7
    assert case.commercial_source == "BENEFIT"
    assert case.interactions.get(channel="EMAIL").collaborator_id == profiles[1].pk
    case.contact_open = False
    case.save(update_fields=["contact_open"])
    BenefitCommissionRule.objects.filter(benefit=benefit).update(commissionable=True, commercial_rate=3)
    assert post(network, folder=1).status_code == 201
    new = ConsumptionCase.objects.get(contact_open=True)
    assert new.collaborator_id == profiles[1].pk
    assert new.pk != case.pk
    assert new.commercial_rate == 3


def test_non_commissionable_records_only_interaction(network):
    _, provider, benefit, _ = network
    BenefitCommissionRule.objects.filter(benefit=benefit).update(commissionable=False)
    result = post(network)
    assert result.status_code == 201
    owner = User.objects.create_user("non-commissionable-owner@example.test", role=User.Role.PROVIDER)
    ProviderMembership.objects.create(provider=provider, user=owner)
    api = APIClient()
    api.force_authenticate(owner)
    response = api.get("/api/v1/provider/commissions/", {"contact_reference": result.data["contact_event_id"]})
    assert response.status_code == 200 and response.data["count"] == 0
    assert ContactInteraction.objects.get().case_id is None
    assert not ConsumptionCase.objects.exists()
    assert not CaseEvent.objects.exists()
    BenefitCommissionRule.objects.filter(benefit=benefit).update(commissionable=True)
    assert post(network).status_code == 201
    assert ContactInteraction.objects.filter(case__isnull=True).count() == 1
    assert ConsumptionCase.objects.count() == 1


def test_zero_rate_opens_case(network):
    _, _, benefit, _ = network
    BenefitCommissionRule.objects.filter(benefit=benefit).update(commercial_rate=None)
    CommissionRule.objects.create(rate=0)
    assert post(network).status_code == 201
    assert ConsumptionCase.objects.get().commercial_rate == 0
    assert ConsumptionCase.objects.get().commercial_source == "GLOBAL"


def test_revoked_qr_and_removed_benefit_rejected(network):
    _, _, benefit, profiles = network
    assert post(network, key="old-contact").status_code == 201
    CollaboratorProfile.objects.filter(pk=profiles[0].pk).update(qr_version=profiles[0].qr_version + 1)
    assert post(network, key="old-contact").status_code == 403
    assert post(network).status_code == 403
    FolderBenefit.objects.filter(collaborator=profiles[1], benefit=benefit).delete()
    assert post(network, folder=1).status_code == 400
    assert ContactInteraction.objects.count() == 1


def test_channel_changed_since_card_read(network):
    _, provider, _, _ = network
    version = provider.contact_version
    Provider.objects.filter(pk=provider.pk).update(contact_whatsapp="")
    assert post(network, version=version).status_code == 409
    assert not ContactInteraction.objects.exists()
    provider.refresh_from_db()
    assert post(network).status_code == 409


def test_legacy_mode_rejects_new_contact(network, settings):
    assert post(network).status_code == 409
    assert not ContactInteraction.objects.exists()


def test_append_only_and_immutable_identity(network):
    assert post(network).status_code == 201
    for model, updates in [
        (ConsumptionCase, {"commercial_rate": 3}), (CaseEvent, {"actor_role": "ADMIN"}),
        (ContactInteraction, {"channel": "EMAIL"}), (ContactCommand, {"key": "new-key"}),
    ]:
        with pytest.raises(DatabaseError), transaction.atomic():
            model.objects.all().update(**updates)


def test_legacy_capture_and_live_annulment_projection(network):
    tourist, provider, benefit, profiles = network
    admin = User.objects.create_superuser("admin@example.test")
    visit = legacy_credit(
        tourist=tourist, provider=provider, collaborator=profiles[0], benefit_id=benefit.pk,
        benefit_title=benefit.title, award=0, rule_snapshot={},
    )
    case = ConsumptionCase.objects.get(pk=visit.pk)
    assert case.legacy_state == "VALID"
    assert case.created_at == visit.created_at
    assert case.first_contact_at is None
    assert not case.contact_open
    assert case.origin == "LEGACY"
    Consumption.objects.filter(pk=visit.pk).update(
        state="ANNULLED", annulled_at=timezone.now(), annulled_by=admin, annul_reason="Prueba",
    )
    case.refresh_from_db()
    assert case.legacy_state == "ANNULLED"
    assert not case.events.exists()

def test_contact_observes_policy_committed_under_benefit_lock(network):
    _, provider, benefit, _ = network
    gate = Barrier(2)

    def contact():
        try:
            gate.wait(timeout=5)
            return post(network)
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=1) as pool:
        with transaction.atomic():
            Provider.objects.select_for_update().get(pk=provider.pk)
            Benefit.objects.select_for_update().get(pk=benefit.pk)
            future = pool.submit(contact)
            gate.wait(timeout=5)
            BenefitCommissionRule.objects.filter(benefit=benefit).update(commercial_rate=3)
        assert future.result(timeout=10).status_code == 201
    case = ConsumptionCase.objects.get()
    assert case.commercial_rate == 3
    BenefitCommissionRule.objects.filter(benefit=benefit).update(commercial_rate=10)
    assert post(network).status_code == 201
    case.refresh_from_db()
    assert case.commercial_rate == 3


def test_demo_contact_is_identifiable_without_new_case(network):
    _, _, benefit, _ = network
    Benefit.objects.filter(pk=benefit.pk).update(demo=True)
    assert post(network).status_code == 201
    interaction = ContactInteraction.objects.get()
    assert interaction.benefit_demo and interaction.case_id is None
    assert not ConsumptionCase.objects.exists()

def test_remote_sale_without_visit(network):
    tourist, provider, benefit, profiles = network
    owner = User.objects.create_user("owner@example.test", role=User.Role.PROVIDER)
    ProviderMembership.objects.create(provider=provider, user=owner)
    admin = User.objects.create_superuser("admin-remote@example.test")
    replace_bank_details(profiles[0].user_id, cbu="0000000000000000000000", alias="")
    owner_api, admin_api = APIClient(), APIClient()
    owner_api.force_authenticate(owner)
    admin_api.force_authenticate(admin)
    first = post(network)
    subsequent = post(network, folder=1)
    case = ConsumptionCase.objects.get()
    assert Commission.objects.count() == 1
    assert not case.commission.events.exists()
    prefix = "/api/v1/provider/commissions/"
    admin_prefix = "/api/v1/admin/commissions/"
    item = owner_api.get(f"{prefix}{case.pk}/").data
    assert item["events"][0]["kind"] == "CONTACT_STARTED"
    assert item["rate_fixed_at_origin"] and not item["rate_fixed_at_validation"]
    assert set(item["contact_references"]) == {first.data["contact_event_id"], subsequent.data["contact_event_id"]}
    assert owner_api.get(prefix, {"contact_reference": subsequent.data["contact_event_id"]}).data["count"] == 1
    unrelated = User.objects.create_user("other-owner@example.test", role=User.Role.PROVIDER)
    other = Provider.objects.create(name="Otro negocio", slug="otro-negocio")
    ProviderMembership.objects.create(provider=other, user=unrelated)
    other_api = APIClient()
    other_api.force_authenticate(unrelated)
    assert other_api.get(prefix, {"contact_reference": subsequent.data["contact_event_id"]}).data["count"] == 0
    assert other_api.get(f"{prefix}{case.pk}/").status_code == 404

    def command(api, path, action, **data):
        detail = api.get(f"{path}{case.pk}/").data
        return api.post(f"{path}{case.pk}/actions/{action}/", {"version": detail["version"], **data},
                        format="json", HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()))

    assert command(owner_api, prefix, "declare", outcome="CONSUMED", amount="100000.00", extra=True).status_code == 400
    assert command(owner_api, prefix, "declare", outcome="CONSUMED", amount="100000.00", deadline_choice="AFTER_48H", payment_policy_version="00000000-0000-0000-0000-000000000001", service_end_at=(timezone.now() - timedelta(days=5)).isoformat()).status_code == 200
    case.refresh_from_db()
    assert not case.contact_open
    assert post(network, folder=1).status_code == 201
    assert ConsumptionCase.objects.filter(contact_open=True).count() == 1
    BenefitCommissionRule.objects.filter(benefit=benefit).update(commercial_rate=3)
    assert command(admin_api, admin_prefix, "approve", amount="100000.00", reason="").status_code == 200
    approval = Commission.objects.get(pk=case.pk).approval
    assert approval.amount == 7000
    assert approval.deadline_days == 2
    assert (approval.due_at - approval.service_end_at).total_seconds() == 48 * 3600
    policy_path = "/api/v1/admin/commission-payment-policy/"
    policy = admin_api.get(policy_path).data
    assert admin_api.put(policy_path, {"version": policy["version"], "due_days": 10},
                         format="json", HTTP_IDEMPOTENCY_KEY="policy-change").status_code == 200
    assert Commission.objects.get(pk=case.pk).approval.due_at == approval.due_at
    assert command(owner_api, prefix, "report-payment", transferred_at=timezone.now().isoformat(), amount="7000.00",
                   reference="transfer-remote").status_code == 200
    collaborator_api = APIClient()
    collaborator_api.force_authenticate(case.collaborator.user)
    collaborator_prefix = "/api/v1/collaborator/commissions/"
    item = collaborator_api.get(collaborator_prefix).data["results"][0]
    assert item["payment_status"] == "PAID_PENDING_RECEIPT"
    assert item["can_confirm_receipt"]
    assert item["first_contact_channel"] == "WHATSAPP"
    assert item["outcome"] == "CONSUMED" and item["deadline_days"] == 2
    assert item["payment"]["reference"] == "transfer-remote" and item["payment"]["transferred_at"]

    def assert_payment_filter(expected):
        for api, url in ((owner_api, prefix), (admin_api, admin_prefix), (collaborator_api, collaborator_prefix)):
            assert str(case.pk) in {entry["id"] for entry in api.get(url, {"payment_status": expected}).data["results"]}
            for status in {"UNPAID", "REPORTED_MISMATCH", "PAID_PENDING_RECEIPT", "RECEIPT_CONFIRMED", "RECONCILED"} - {expected}:
                assert str(case.pk) not in {entry["id"] for entry in api.get(url, {"payment_status": status}).data["results"]}

    assert_payment_filter("PAID_PENDING_RECEIPT")
    response = collaborator_api.post(f"{collaborator_prefix}{case.pk}/actions/confirm-receipt/",
                                     {"version": item["version"], "payment_id": item["payment_id"]},
                                     format="json", HTTP_IDEMPOTENCY_KEY="confirm-transfer")
    assert response.status_code == 200
    assert collaborator_api.post(f"{collaborator_prefix}{case.pk}/actions/confirm-receipt/",
                                 {"version": item["version"], "payment_id": item["payment_id"]},
                                 format="json", HTTP_IDEMPOTENCY_KEY="confirm-transfer").status_code == 200
    assert collaborator_api.post(f"{collaborator_prefix}{case.pk}/actions/confirm-receipt/",
                                 {"version": item["version"], "payment_id": item["payment_id"]},
                                 format="json", HTTP_IDEMPOTENCY_KEY="confirm-again").status_code == 409
    assert_payment_filter("RECEIPT_CONFIRMED")
    thread_path = f"{prefix}{case.pk}/messages/"
    assert owner_api.post(thread_path, {"text": "Transferencia recibida?"}, format="json",
                          HTTP_IDEMPOTENCY_KEY="thread-message").status_code == 201
    timeline = owner_api.get(thread_path).data["timeline"]
    assert len([row for row in timeline if row["source"] == "case"]) == 2
    assert timeline[0]["source"] == "message"
    assert timeline == admin_api.get(f"{admin_prefix}{case.pk}/messages/").data["timeline"]
    assert timeline == collaborator_api.get(f"{collaborator_prefix}{case.pk}/messages/").data["timeline"]
    first_page = owner_api.get(thread_path, {"page_size": 1}).data
    second_page = owner_api.get(thread_path, {"page_size": 1, "cursor": first_page["timeline_next"]}).data
    assert first_page["timeline"][0]["id"] != second_page["timeline"][0]["id"]
    other_collaborator = APIClient()
    other_collaborator.force_authenticate(profiles[1].user)
    assert other_collaborator.get(f"{collaborator_prefix}{case.pk}/messages/").status_code == 404
    assert command(admin_api, admin_prefix, "reject-report", reason="Revisar transferencia").status_code == 200
    assert_payment_filter("UNPAID")
    for api, url in ((owner_api, prefix), (admin_api, admin_prefix), (collaborator_api, collaborator_prefix)):
        for overdue in ("true", "false"):
            rows = api.get(url, {"payment_status": "UNPAID", "overdue": overdue}).data["results"]
            assert (str(case.pk) in {entry["id"] for entry in rows}) == (overdue == "true")
    assert command(owner_api, prefix, "report-payment", transferred_at=timezone.now().isoformat(),
                   amount="1.00", reference="transfer-mismatch").status_code == 200
    assert_payment_filter("REPORTED_MISMATCH")
    assert command(admin_api, admin_prefix, "reject-report", reason="Importe discrepante").status_code == 200
    assert command(owner_api, prefix, "report-payment", transferred_at=timezone.now().isoformat(),
                   amount="7000.00", reference="transfer-replaced").status_code == 200
    replacement = collaborator_api.get(collaborator_prefix).data["results"][0]
    assert replacement["payment_id"] != item["payment_id"]
    assert replacement["payment"]["reference"] == "transfer-replaced"
    assert replacement["can_confirm_receipt"] and replacement["receipt_confirmed_at"] is None
    assert collaborator_api.post(f"{collaborator_prefix}{case.pk}/actions/confirm-receipt/",
                                 {"version": replacement["version"], "payment_id": item["payment_id"]},
                                 format="json", HTTP_IDEMPOTENCY_KEY="stale-payment").status_code == 409
    assert collaborator_api.post(f"{collaborator_prefix}{case.pk}/actions/confirm-receipt/",
                                 {"version": replacement["version"], "payment_id": replacement["payment_id"]},
                                 format="json", HTTP_IDEMPOTENCY_KEY="confirm-replacement").status_code == 200
    assert CommissionEvent.objects.filter(commission_id=case.pk, kind="RECEIPT_CONFIRMED").count() == 2
    assert command(admin_api, admin_prefix, "reconcile", receipt_checked=True, receipt_confirmed=True).status_code == 200
    assert not Consumption.objects.filter(tourist=tourist).exists()
    assert Commission.objects.get(pk=case.pk).state == "COMPLETED"
    assert_payment_filter("RECONCILED")


@pytest.mark.parametrize("outcome", ["NOT_CONSUMED", "NOT_RECEIVED", "NO_RESPONSE"])
def test_contact_terminal_outcomes(network, outcome):
    _, provider, _, _ = network
    owner = User.objects.create_user("owner-closed@example.test", role=User.Role.PROVIDER)
    ProviderMembership.objects.create(provider=provider, user=owner)
    client = APIClient()
    client.force_authenticate(owner)
    assert post(network).status_code == 201
    case = ConsumptionCase.objects.get()
    prefix = f"/api/v1/provider/commissions/{case.pk}/"
    version = client.get(prefix).data["version"]
    response = client.post(prefix + "actions/declare/", {"version": version, "outcome": outcome, "amount": None},
                           format="json", HTTP_IDEMPOTENCY_KEY="declared")
    assert response.status_code == 200
    case.refresh_from_db()
    assert not case.contact_open
    assert case.commission.state == "NO_COMMISSION"

def test_correction_of_closed_contact_preserves_second_open_case(network):
    _, provider, _, profiles = network
    owner = User.objects.create_user("correction-owner@example.test", role=User.Role.PROVIDER)
    ProviderMembership.objects.create(provider=provider, user=owner)
    admin = User.objects.create_superuser("correction-admin@example.test")
    owner_api, admin_api = APIClient(), APIClient()
    owner_api.force_authenticate(owner)
    admin_api.force_authenticate(admin)
    assert post(network).status_code == 201
    first = ConsumptionCase.objects.get()
    provider_path = f"/api/v1/provider/commissions/{first.pk}/"
    admin_path = f"/api/v1/admin/commissions/{first.pk}/"

    def command(api, path, action, **data):
        return api.post(path + f"actions/{action}/", {"version": api.get(path).data["version"], **data},
                        format="json", HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()))

    assert command(owner_api, provider_path, "declare", outcome="NOT_RECEIVED", amount=None).status_code == 200
    assert post(network, folder=1).status_code == 201
    second = ConsumptionCase.objects.get(contact_open=True)
    assert second.pk != first.pk and second.collaborator_id == profiles[1].pk
    assert command(admin_api, admin_path, "request-correction", reason="Revisar resultado").status_code == 200
    first.refresh_from_db()
    assert not first.contact_open and first.commission.declaration_id is None
    assert command(owner_api, provider_path, "declare", outcome="CONSUMED", amount="100.00", deadline_choice="AFTER_48H", payment_policy_version="00000000-0000-0000-0000-000000000001", service_end_at="2026-12-17T12:00:00-03:00").status_code == 200
    assert ConsumptionCase.objects.get(contact_open=True).pk == second.pk
    first.refresh_from_db()
    second.refresh_from_db()
    assert not first.contact_open and first.commission.declaration.outcome == "CONSUMED"
    assert second.commission.state == "AWAITING_PROVIDER" and second.commission.declaration_id is None
    assert not second.commission.events.exists()


def test_concurrent_contact_approvals_only_one_effective_event(network):
    _, provider, _, profiles = network
    assert connection.vendor == "postgresql"
    owner = User.objects.create_user("concurrent-owner@example.test", role=User.Role.PROVIDER)
    ProviderMembership.objects.create(provider=provider, user=owner)
    admins = [User.objects.create_superuser(f"concurrent-admin-{i}@example.test") for i in range(2)]
    replace_bank_details(profiles[0].user_id, cbu="0000000000000000000000", alias="")
    owner_api = APIClient()
    owner_api.force_authenticate(owner)
    assert post(network).status_code == 201
    case = ConsumptionCase.objects.get()
    path = f"/api/v1/provider/commissions/{case.pk}/"
    declare = owner_api.post(path + "actions/declare/", {
        "version": owner_api.get(path).data["version"], "outcome": "CONSUMED", "amount": "100000.00",
        "deadline_choice": "AFTER_48H", "payment_policy_version": "00000000-0000-0000-0000-000000000001", "service_end_at": "2026-12-17T12:00:00-03:00",
    }, format="json", HTTP_IDEMPOTENCY_KEY="declare-concurrent")
    assert declare.status_code == 200
    path = f"/api/v1/admin/commissions/{case.pk}/"
    admin_api = APIClient()
    admin_api.force_authenticate(admins[0])
    version = admin_api.get(path).data["version"]
    barrier = Barrier(2)

    def approve(admin):
        try:
            client = APIClient()
            client.force_authenticate(admin)
            barrier.wait(timeout=5)
            return client.post(path + "actions/approve/", {"version": version, "amount": "100000.00", "reason": ""},
                               format="json", HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()))
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(approve, admins))
    assert sorted(response.status_code for response in responses) == [200, 409]
    commission = Commission.objects.get(pk=case.pk)
    assert commission.approval.amount == 7000
    assert list(commission.events.filter(kind="APPROVED").values_list("pk", flat=True)) == [commission.approval_id]


def test_open_contact_cannot_receive_current_declaration_by_direct_update(network):
    tourist, _, _, _ = network
    assert post(network).status_code == 201
    case = ConsumptionCase.objects.get()
    event = CommissionEvent.objects.create(
        commission=case.commission, actor=tourist, actor_name="Cliente", kind="DECLARED",
        created_at=timezone.now(), outcome="CONSUMED", amount="100.00",
        deadline_choice="AFTER_48H", deadline_days=2, service_end_at=timezone.now(),
        deadline_policy_version=uuid.UUID("00000000-0000-0000-0000-000000000001"),
    )
    with pytest.raises(DatabaseError), transaction.atomic():
        Commission.objects.filter(pk=case.pk).update(
            declaration_id=event.pk, state="TO_PAY", last_event_id=event.pk,
        )
    case.refresh_from_db()
    assert case.contact_open and case.commission.declaration_id is None


def test_commercial_deadline_policy_stale_and_maximum_snapshot(network):
    _, provider, _, profiles = network
    owner = User.objects.create_user("deadline-owner@example.test", role=User.Role.PROVIDER)
    ProviderMembership.objects.create(provider=provider, user=owner)
    admin = User.objects.create_superuser("deadline-admin@example.test")
    replace_bank_details(profiles[0].user_id, cbu="0000000000000000000000", alias="")
    owner_api, admin_api = APIClient(), APIClient()
    owner_api.force_authenticate(owner)
    admin_api.force_authenticate(admin)
    assert post(network).status_code == 201
    case = ConsumptionCase.objects.get()
    path = f"/api/v1/provider/commissions/{case.pk}/"
    detail = owner_api.get(path).data
    policy_path = "/api/v1/admin/commission-payment-policy/"
    policy = admin_api.get(policy_path).data
    direct = {"commission": case.commission, "actor": owner, "actor_name": "Prestador",
              "kind": "DECLARED", "created_at": timezone.now(), "outcome": "CONSUMED", "amount": "100",
              "deadline_choice": "MAXIMUM", "service_end_at": timezone.now(), "deadline_days": 30,
              "deadline_policy_version": uuid.UUID(policy["version"])}
    for invalid in ({"deadline_days": 5}, {"deadline_policy_version": uuid.uuid4()}):
        with pytest.raises(DatabaseError), transaction.atomic():
            CommissionEvent.objects.create(**{**direct, **invalid})
    update = admin_api.put(policy_path, {"version": policy["version"], "due_days": 5},
                           format="json", HTTP_IDEMPOTENCY_KEY="shorten")
    assert update.status_code == 200
    with pytest.raises(DatabaseError), transaction.atomic():
        CommissionEvent.objects.create(**direct)
    payload = {"version": detail["version"], "outcome": "CONSUMED", "amount": "100",
               "deadline_choice": "MAXIMUM", "service_end_at": "2026-12-17T12:00:00-03:00",
               "payment_policy_version": detail["payment_policy_version"]}
    assert owner_api.post(path + "actions/declare/", payload, format="json",
                          HTTP_IDEMPOTENCY_KEY="stale").status_code == 409
    payload["payment_policy_version"] = update.data["version"]
    assert owner_api.post(path + "actions/declare/", {**payload, "deadline_choice": "AFTER_7D"},
                          format="json", HTTP_IDEMPOTENCY_KEY="exceeds").status_code == 400
    assert owner_api.post(path + "actions/declare/", payload, format="json",
                          HTTP_IDEMPOTENCY_KEY="current").status_code == 200
    assert admin_api.put(policy_path, {"version": update.data["version"], "due_days": 30},
                         format="json", HTTP_IDEMPOTENCY_KEY="extend").status_code == 200
    admin_path = f"/api/v1/admin/commissions/{case.pk}/"
    assert admin_api.post(admin_path + "actions/approve/",
                          {"version": admin_api.get(admin_path).data["version"], "amount": "100", "reason": ""},
                          format="json", HTTP_IDEMPOTENCY_KEY="approve").status_code == 200
    approval = Commission.objects.get(pk=case.pk).approval
    assert approval.deadline_days == 5
    assert approval.deadline_choice == "MAXIMUM"
    assert (approval.due_at - approval.service_end_at).days == 5
