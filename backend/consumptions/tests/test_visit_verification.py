import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from django.db import DatabaseError, connections, transaction
from rest_framework.test import APIClient

from accounts.bank import replace_bank_details
from accounts.models import User
from administration.models import AdminAudit
from commissions.models import BenefitCommissionRule, Commission, PaymentReference
from consumptions.models import CommercialMode, ConsumptionCase, VisitVerification
from consumptions.tests import test_contacts
from credits.models import (
    Consumption,
    CreditMilestone,
    CreditPolicy,
    ProviderConsumptionCredential,
    Wallet,
    WalletEntry,
)
from credits.services import debit_wallet, rotate_provider_qr, set_provider_pin, sign_provider_qr
from providers.models import Benefit, FolderBenefit, Provider, ProviderMembership, Publication

network = test_contacts.network
post = test_contacts.post

URL = "/api/v3/consumptions/verify/"
pytestmark = pytest.mark.django_db(transaction=True)


@pytest.fixture
def visit(network):
    _, provider, _, _ = network
    set_provider_pin(provider.pk, "123456")
    return sign_provider_qr(ProviderConsumptionCredential.objects.get(provider=provider))


def client(user):
    api = APIClient()
    api.force_authenticate(user)
    return api


def verify(network, visit, *, case=None, folder=0, key=None, direct=False, **extras):
    tourist, _, benefit, profiles = network
    data = {"qr_token": visit, "pin": "123456"}
    if not direct:
        data.update(folder_id=str(profiles[folder].pk), benefit_id=str(benefit.pk))
    if case:
        data.update(case_id=str(case.pk))
    return client(tourist).post(URL, {**data, **extras}, format="json", HTTP_IDEMPOTENCY_KEY=key or str(uuid.uuid4()))


def command(api, case, prefix, action, **payload):
    url = f"/api/v1/{prefix}/commissions/{case.pk}/"
    return api.post(f"{url}actions/{action}/", {"version": api.get(url).data["version"], **payload},
                    format="json", HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()))


def parties(network):
    _, provider, _, profiles = network
    owner = User.objects.create_user("owner-visit@example.test", role=User.Role.PROVIDER)
    ProviderMembership.objects.create(provider=provider, user=owner)
    admin = User.objects.create_superuser("admin-visit@example.test")
    replace_bank_details(profiles[0].user_id, cbu="0000000000000000000000", alias="test.alias")
    return client(owner), client(admin)


def open_case(network):
    assert post(network).status_code == 201
    return ConsumptionCase.objects.order_by("-created_at").first()


@pytest.mark.parametrize("declare_first", [False, True])
def test_qr_links_existing_remote_sale_case(network, visit, declare_first):
    owner, _ = parties(network)
    case = open_case(network)
    if declare_first:
        assert command(owner, case, "provider", "declare", outcome="CONSUMED", amount="100.00", deadline_choice="AFTER_48H", payment_policy_version="00000000-0000-0000-0000-000000000001", service_end_at="2026-12-17T12:00:00-03:00").status_code == 200
    first = verify(network, visit, case=case, key="verify")
    assert first.status_code == 201, first.data
    assert first.data["case_id"] == str(case.pk)
    assert not first.data["repeat_visit"] and first.data["award"] == 1000
    assert verify(network, visit, case=case, key="verify").data == first.data
    duplicate = verify(network, visit, case=case)
    assert duplicate.status_code == 409
    assert duplicate.data == {"case_id": "La ficha ya tiene una visita verificada"}
    wrong_body = verify(network, visit, direct=True, key="verify")
    assert wrong_body.status_code == 409 and "case_id" not in wrong_body.data
    if not declare_first:
        assert command(owner, case, "provider", "declare", outcome="CONSUMED", amount="100.00", deadline_choice="AFTER_48H", payment_policy_version="00000000-0000-0000-0000-000000000001", service_end_at="2026-12-17T12:00:00-03:00").status_code == 200
    second_case = open_case(network)
    assert second_case.pk != case.pk
    second = verify(network, visit, case=second_case)
    assert second.status_code == 201, second.data
    assert second.data["repeat_visit"] and second.data["award"] == 0
    assert VisitVerification.objects.count() == Commission.objects.count() == 2
    assert Consumption.objects.count() == 1
    assert WalletEntry.objects.filter(kind=WalletEntry.Kind.EARN).count() == 1
    assert not ConsumptionCase.objects.filter(origin="LEGACY").exists()


def test_zero_first_reward_hitos_and_repetition(network, visit):
    tourist, _, _, _ = network
    CreditPolicy.objects.create(base_reward=0, revision=1)
    CreditMilestone.objects.create(visits=1, credits=20)
    first = verify(network, visit, direct=True)
    repeat = verify(network, visit, direct=True)
    assert first.status_code == repeat.status_code == 201
    assert first.data["award"] == repeat.data["award"] == 0
    assert not first.data["repeat_visit"] and repeat.data["repeat_visit"]
    assert first.data["balance"] == repeat.data["balance"] == 20
    assert client(tourist).get("/api/v1/me/progress/").data["total"] == 1
    assert not ConsumptionCase.objects.exists()


def test_non_commissionable_visit_earns(network, visit):
    _, _, benefit, _ = network
    BenefitCommissionRule.objects.filter(benefit=benefit).update(commissionable=False)
    assert post(network).status_code == 201
    result = verify(network, visit)
    assert result.status_code == 201 and result.data["case_id"] is None
    assert Consumption.objects.count() == 1 and not Commission.objects.exists()


def test_invalid_case_or_folder_never_falls_back(network, visit):
    tourist, provider, benefit, profiles = network
    case = open_case(network)
    assert verify(network, visit, case=case, folder=1).status_code == 400
    assert verify(network, visit, case=case, direct=True).status_code == 400
    api = client(tourist)
    options = api.post("/api/v3/consumptions/options/", {"qr_token": visit, "folder_id": str(profiles[1].pk)}, format="json")
    assert options.status_code == 200 and options.data["cases"] == []
    options = api.post("/api/v3/consumptions/options/", {"qr_token": visit, "folder_id": str(profiles[0].pk)}, format="json")
    assert options.data["cases"][0]["id"] == case.pk
    assert verify(network, visit, case=case, pin="000000").status_code == 400
    FolderBenefit.remove(profiles[0].pk, benefit.pk)
    assert verify(network, visit, case=case).status_code == 400
    rotate_provider_qr(provider.pk)
    assert verify(network, visit, direct=True).status_code == 400
    assert not Consumption.objects.exists()


def test_bank_payment_then_annulment_preserves_evidence(network, visit):
    owner, admin = parties(network)
    case = open_case(network)
    assert command(owner, case, "provider", "declare", outcome="CONSUMED", amount="100.00", deadline_choice="AFTER_48H", payment_policy_version="00000000-0000-0000-0000-000000000001", service_end_at="2026-12-17T12:00:00-03:00").status_code == 200
    assert command(admin, case, "admin", "approve", amount="100.00", reason="").status_code == 200
    from django.utils import timezone
    assert command(owner, case, "provider", "report-payment", transferred_at=timezone.now().isoformat(), amount="7.00", reference="payment").status_code == 200
    assert command(admin, case, "admin", "reconcile", receipt_checked=True, receipt_confirmed=True).status_code == 200
    result = verify(network, visit, case=case)
    assert result.status_code == 201
    url = f"/api/v1/admin/visit-verifications/{result.data['verification_id']}/annul/"
    payload = {"version": admin.get(url).data["version"], "reason": "Presencia incorrecta"}
    first = admin.post(url, payload, format="json", HTTP_IDEMPOTENCY_KEY="annul")
    assert first.status_code == 200, first.data
    assert admin.post(url, payload, format="json", HTTP_IDEMPOTENCY_KEY="annul").data == first.data
    assert admin.post(url, payload, format="json", HTTP_IDEMPOTENCY_KEY="another").status_code == 409
    assert Commission.objects.get().state == "COMPLETED"
    assert PaymentReference.objects.count() == 1
    assert Commission.objects.get().events.filter(kind="VISIT_ANNULLED").count() == AdminAudit.objects.count() == 1
    assert Consumption.objects.get().state == "ANNULLED"
    assert Wallet.objects.get().balance == 0
    assert verify(network, visit, direct=True).data["repeat_visit"]


def test_parallel_direct_visits_credit_once(network, visit):
    gate = Barrier(2)

    def run(_):
        try:
            gate.wait(timeout=5)
            return verify(network, visit, direct=True)
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(run, range(2)))
    assert [r.status_code for r in results] == [201, 201]
    assert sorted(r.data["award"] for r in results) == [0, 1000]
    assert Consumption.objects.count() == 1 and VisitVerification.objects.count() == 2


def test_database_blocks_cross_case_identity(network, visit):
    case = open_case(network)
    result = verify(network, visit, direct=True)
    assert result.status_code == 201
    item = VisitVerification.objects.get()
    with pytest.raises(DatabaseError), transaction.atomic():
        VisitVerification.objects.create(tourist=item.tourist, provider=item.provider, case=case, repeat_visit=True)
    with pytest.raises(DatabaseError), transaction.atomic():
        VisitVerification.objects.filter(pk=item.pk).update(case=case)



def test_legacy_v2_receipt_and_v3_entry_modes(network, visit, settings):
    tourist, _, benefit, profiles = network
    api = client(tourist)
    payload = {"folder_id": str(profiles[0].pk), "benefit_id": str(benefit.pk), "qr_token": visit, "pin": "123456"}
    rejected_v3 = verify(network, visit, direct=True)
    assert rejected_v3.status_code == 409 and rejected_v3.data["commercial_mode"] == "LEGACY"
    old = api.post("/api/v2/consumptions/", payload, format="json", HTTP_IDEMPOTENCY_KEY="legacy")
    assert old.status_code == 201
    assert VisitVerification.objects.get().pk == Consumption.objects.get().pk
    assert VisitVerification.objects.get().case_id == ConsumptionCase.objects.get().pk
    CommercialMode.objects.create(mode="ACTIVE")
    rejected = api.post("/api/v2/consumptions/", payload, format="json", HTTP_IDEMPOTENCY_KEY="old-client-new")
    assert rejected.status_code == 409 and rejected.data["commercial_mode"] == "ACTIVE"
    assert api.post("/api/v2/consumptions/", payload, format="json", HTTP_IDEMPOTENCY_KEY="legacy").data == old.data
    next_visit = verify(network, visit, key="next")
    assert next_visit.status_code == 201 and next_visit.data["repeat_visit"]
    CommercialMode.objects.filter(pk=1).update(mode="PAUSED")
    rejected = api.post("/api/v1/consumptions/", {"qr_token": visit, "pin": "123456"}, format="json",
                        HTTP_IDEMPOTENCY_KEY="old-client-paused")
    assert rejected.status_code == 409 and rejected.data["commercial_mode"] == "PAUSED"
    assert verify(network, visit, key="next").data == next_visit.data
    assert verify(network, visit, direct=True).status_code == 201
    assert api.get("/api/v1/auth/me/").data["commercial_consumptions_mode"] == "PAUSED"
    assert VisitVerification.objects.count() == 3
    assert Wallet.objects.get().balance == 1000


def test_repeat_visit_annulment_preserves_credit(network, visit):
    tourist, _, _, _ = network
    first = verify(network, visit, direct=True)
    second = verify(network, visit, direct=True)
    assert first.status_code == second.status_code == 201
    admin = client(User.objects.create_superuser("admin-repeat@example.test"))
    url = f"/api/v1/admin/visit-verifications/{second.data['verification_id']}/annul/"
    assert client(tourist).get(url).status_code == 403
    response = admin.post(url, {"version": admin.get(url).data["version"], "reason": "Visita repetida inválida"},
                          format="json", HTTP_IDEMPOTENCY_KEY="repeat-annul")
    assert response.status_code == 200 and response.data["adjustment_id"] is None
    assert VisitVerification.objects.filter(annulled_at__isnull=True).count() == 1
    assert Consumption.objects.get().state == "VALID"
    assert Wallet.objects.get().balance == 1000


def test_annulment_with_spent_credits_returns_adjustment(network, visit):
    tourist, _, _, _ = network
    first = verify(network, visit, direct=True)
    assert first.status_code == 201
    with transaction.atomic():
        debit_wallet(tourist.pk, 1000, "test:purchase")
    admin = client(User.objects.create_superuser("admin-adjustment@example.test"))
    url = f"/api/v1/admin/visit-verifications/{first.data['verification_id']}/annul/"
    payload = {"version": admin.get(url).data["version"], "reason": "Rectificación"}
    result = admin.post(url, payload, format="json", HTTP_IDEMPOTENCY_KEY="adjustment")
    assert result.status_code == 200 and result.data["adjustment_id"] is not None
    assert admin.post(url, payload, format="json", HTTP_IDEMPOTENCY_KEY="adjustment").data == result.data
    assert Wallet.objects.get().redemptions_frozen


def test_two_businesses_progress_and_repeated_visits(network, visit):
    tourist, _, _, _ = network
    CreditPolicy.objects.create(base_reward=100, revision=1)
    CreditMilestone.objects.create(visits=2, credits=25)
    other = Provider.objects.create(name="Segundo negocio", slug="second-business", status=Publication.PUBLISHED)
    Benefit.objects.create(provider=other, title="Otra oferta", conditions="Condiciones", status=Publication.PUBLISHED)
    set_provider_pin(other.pk, "123456")
    other_token = sign_provider_qr(ProviderConsumptionCredential.objects.get(provider=other))
    first = verify(network, visit, direct=True)
    second = verify(network, other_token, direct=True)
    repeated = verify(network, visit, direct=True)
    assert first.status_code == second.status_code == repeated.status_code == 201
    assert [first.data["balance"], second.data["balance"], repeated.data["balance"]] == [100, 225, 225]
    assert client(tourist).get("/api/v1/me/progress/").data["total"] == 2
    assert Consumption.objects.count() == 2 and VisitVerification.objects.count() == 3
