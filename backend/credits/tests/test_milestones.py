from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch

import pytest
from django.core.management import call_command
from django.db import DatabaseError, IntegrityError, connections, transaction
from django.db.models import Sum

from administration.models import AdminAudit, AdminCommand
from analytics.provenance import DEMO_ACTIVITY_ACTION, DEMO_ACTIVITY_RESOURCE
from credits.jobs import process_batch
from credits.models import (
    AdjustmentCase,
    Consumption,
    CreditMilestone,
    MilestoneAccount,
    MilestoneJob,
    MilestonePosting,
    Wallet,
    WalletEntry,
)
from credits.services import (
    Conflict,
    annul_consumption,
    award_consumption,
    debit_wallet,
    resolve_adjustment,
)
from credits.tests import test_credits
from credits.tests.test_credits import authorized, post, post_direct

pytestmark = pytest.mark.django_db
domain = test_credits.domain
PATH = "/api/v1/admin/settings/credits/"
PROGRESS = "/api/v1/me/progress/"


def draft(api, *rules, base=0, target=5):
    return {"version": api.get(PATH).data["version"], "target_visits": target, "base_reward": base,
            "milestones": [{"visits": visits, "credits": credits} for visits, credits in rules]}


def publish(api, data, key="publish"):
    response = api.patch(PATH, data, format="json", HTTP_IDEMPOTENCY_KEY=key)
    assert response.status_code == 200, response.data
    return response.data


def check_wallet(user, balance, frozen=False):
    wallet = Wallet.objects.get(tourist=user)
    assert wallet.balance == balance == (wallet.entries.aggregate(amount=Sum("delta"))["amount"] or 0)
    assert wallet.redemptions_frozen is frozen


def test_finance_counts_verified_milestones_and_excludes_demo_accounts(domain):
    user, demo_user, admin, _, _, _, token, _ = domain
    api = authorized(admin)
    AdminAudit.objects.create(
        actor=admin, action=DEMO_ACTIVITY_ACTION, resource=DEMO_ACTIVITY_RESOURCE,
        object_id=str(demo_user.pk),
    )
    publish(api, draft(api, (1, 35)))
    for customer in (user, demo_user):
        assert post_direct(authorized(customer), token).status_code == 201
        consumption = Consumption.objects.get(tourist=customer)
        assert annul_consumption(consumption.pk, admin, "Anular visita") is None

    response = api.get("/api/v1/admin/analytics/finance/")
    assert response.status_code == 200
    assert response.data["credits"]["earn"] == {"status": "available", "value": 35}
    assert response.data["credits"]["reversal"] == {"status": "available", "value": -35}


def test_publication_preview_replay_stale_writer_and_resumable_grants(domain):
    user, other, admin, profile, _, _, first, second = domain
    api = authorized(admin)
    client = authorized(user)
    original = post_direct(client, first)
    post(client, profile, second, "654321", "second")
    post_direct(authorized(other), first)
    data = draft(api, (2, 80), (1, 35))
    assert api.post(PATH + "estimate/", data, format="json").data == {"customers": 2, "credits": 150}
    assert not CreditMilestone.objects.exists()
    assert api.patch(PATH, data, format="json").status_code == 400
    result = publish(api, data)
    assert publish(api, data) == result
    assert api.patch(PATH, data, format="json", HTTP_IDEMPOTENCY_KEY="stale").status_code == 409
    assert api.patch(PATH, {**data, "base_reward": 1}, format="json", HTTP_IDEMPOTENCY_KEY="publish").status_code == 409
    assert AdminAudit.objects.count() == AdminCommand.objects.count() == MilestoneJob.objects.count() == 1
    assert result["job"]["status"] == "pending"
    assert [row["status"] for row in client.get(PROGRESS).data["milestones"]] == ["pending", "pending"]
    call_command("process_milestones", batch_size=1)
    assert MilestoneJob.objects.get().processed == 1
    check_wallet(user, 2115)
    with patch("credits.jobs.grant_eligible", side_effect=RuntimeError("interrumpido")), pytest.raises(RuntimeError):
        process_batch()
    job = api.get(PATH).data["job"]
    assert job["status"] == "failed" and job["processed"] == 1
    retry = {"version": result["version"], "job_id": job["id"]}
    for _ in range(2):
        response = api.post(PATH + "retry/", retry, format="json", HTTP_IDEMPOTENCY_KEY="retry")
        assert response.status_code == 200 and response.data["job"]["status"] == "pending"
    process_batch()
    process_batch()
    check_wallet(other, 1035)
    assert api.get(PATH).data["job"] == {
        "id": job["id"], "status": "completed", "processed": 2, "credits": 150, "grants": 3,
    }
    assert post_direct(client, first).data == original.data
    assert api.post(PATH + "estimate/", draft(api, (1, 42), (2, 80)), format="json").data == {
        "customers": 0, "credits": 0,
    }


def test_retirement_reactivation_and_historical_reversal(domain):
    user, _, admin, profile, _, _, first, second = domain
    api = authorized(admin)
    publish(api, draft(api, (1, 200)))
    client = authorized(user)
    result = post(client, profile, first)
    assert result.data["award"] == 0 and result.data["balance"] == 200
    assert post_direct(client, second, "654321", "second").data["balance"] == 200
    publish(api, draft(api), "retire")
    publish(api, draft(api, (1, 500)), "activate")
    process_batch()
    assert client.get(PROGRESS).data["milestones"] == [{"visits": 1, "credits": 200, "status": "awarded"}]
    publish(api, draft(api), "retire-again")
    for index, consumption in enumerate(Consumption.objects.order_by("created_at")):
        assert annul_consumption(consumption.pk, admin, "Anular visita") is None
        check_wallet(user, 200 if index == 0 else 0)
    assert MilestonePosting.objects.count() == 2


@pytest.mark.parametrize("spent", [False, True])
def test_requalification_with_and_without_open_adjustment(domain, spent):
    user, _, admin, _, _, _, first, second = domain
    api, client = authorized(admin), authorized(user)
    publish(api, draft(api, (1, 200)))
    original = post_direct(client, first)
    if spent:
        with transaction.atomic():
            debit_wallet(user.pk, 200, "test:redeem")
    case = annul_consumption(original.data["id"], admin, "Anulación")
    check_wallet(user, 0, spent)
    publish(api, draft(api, (1, 300)), "new")
    result = post_direct(client, second, "654321", key="other")
    assert result.data["balance"] == (0 if spent else 300)
    process_batch()
    if spent:
        case.refresh_from_db()
        assert case.bonus_amount == case.shortfall == 200 and case.pending_bonus == 300
        assert client.get(PROGRESS).data["milestones"][0]["status"] == "review"
        assert api.get(f"/api/v1/admin/adjustments/{case.pk}/").data["base_amount"] == 0
        with transaction.atomic(), pytest.raises(Conflict):
            debit_wallet(user.pk, 1, "test:blocked")
        publish(api, draft(api, (1, 400)), "later")
        resolve_adjustment(case.pk, admin, "REVERSAL", "Conciliar nuevo bono")
        with pytest.raises(Conflict):
            resolve_adjustment(case.pk, admin, "REVERSAL", "Reintentar")
    check_wallet(user, 100 if spent else 300)
    assert MilestoneAccount.objects.get().cycle == 2
    assert MilestonePosting.objects.count() == 3
    assert client.get(PROGRESS).data["milestones"][0] == {"visits": 1, "credits": 300, "status": "awarded"}


@pytest.mark.parametrize("worker_first", [False, True])
def test_reactivated_reward_reconciles_before_or_after_job(domain, worker_first):
    user, _, admin, _, _, _, first, second = domain
    api, client = authorized(admin), authorized(user)
    publish(api, draft(api, (1, 200)))
    original = post_direct(client, first)
    with transaction.atomic():
        debit_wallet(user.pk, 200, "test:redeem")
    case = annul_consumption(original.data["id"], admin, "Anulación")
    assert case is not None
    publish(api, draft(api), "retire")
    assert post_direct(client, second, "654321", "second").data["balance"] == 0
    adjustment_path = f"/api/v1/admin/adjustments/{case.pk}/"
    prior = api.get(adjustment_path).data
    assert prior["pending_bonus"] == 0
    reactivation = draft(api, (1, 250))
    assert api.post(PATH + "estimate/", reactivation, format="json").data == {
        "customers": 1, "credits": 250,
    }
    publish(api, reactivation, "reactivate")
    if worker_first:
        process_batch()
    path = adjustment_path + "actions/resolve/"
    payload = {"resolution": "REVERSAL", "reason": "Conciliar nuevo bono"}
    response = api.post(path, {**payload, "version": prior["version"]},
                        format="json", HTTP_IDEMPOTENCY_KEY="stale-adjustment")
    assert response.status_code == 409
    current = api.get(adjustment_path).data
    assert current["available_balance"] == prior["available_balance"] == 0
    assert current["pending_bonus"] == 250
    response = api.post(path, {**payload, "version": current["version"]},
                        format="json", HTTP_IDEMPOTENCY_KEY="resolve-adjustment")
    assert response.status_code == 200
    process_batch()
    check_wallet(user, 50)
    case.refresh_from_db()
    assert case.pending_bonus == 250
    assert MilestonePosting.objects.count() == 3


@pytest.mark.parametrize("resolution,expected", [("FUNDED", 240), ("FORGIVEN", 240)])
def test_base_and_bonus_shortfall_and_lost_requalification(domain, resolution, expected):
    user, _, admin, _, _, _, first, second = domain
    api, client = authorized(admin), authorized(user)
    publish(api, draft(api, (1, 200), base=50))
    original = post_direct(client, first)
    with transaction.atomic():
        debit_wallet(user.pk, 240, "test:redeem")
    case = annul_consumption(original.data["id"], admin, "Anulación")
    assert case.shortfall == 240 and case.bonus_amount == 200
    another = post_direct(client, second, "654321", "other")
    annul_consumption(another.data["id"], admin, "Anular la nueva visita")
    case.refresh_from_db()
    assert case.pending_bonus == 0
    case = resolve_adjustment(case.pk, admin, resolution, "Ajuste con motivo")
    assert case.funded_amount + case.forgiven_amount == expected
    check_wallet(user, 0)
    assert not AdjustmentCase.objects.filter(resolved_at__isnull=True).exists()


def test_invalid_and_unauthorized_drafts(domain):
    user, _, admin, *_ = domain
    api = authorized(admin)
    outsider = authorized(user)
    for path in ("estimate/", "retry/"):
        assert outsider.post(PATH + path, {}, format="json").status_code == 403
    for rules in [[(0, 1)], [(1, 0)], [(1, 1000001)], [(1, 1), (1, 2)], [(6, 1)], [(1.2, 1)], [(1, "2")]]:
        data = draft(api, *rules)
        assert api.post(PATH + "estimate/", data, format="json").status_code == 400
        assert api.patch(PATH, data, format="json", HTTP_IDEMPOTENCY_KEY="invalid").status_code == 400
    assert not MilestoneJob.objects.exists()
    with pytest.raises(IntegrityError), transaction.atomic():
        CreditMilestone.objects.create(visits=1, credits=0)
    result = publish(api, draft(api, (5, 80)))
    assert api.patch(PATH, {"version": result["version"], "target_visits": 4}, format="json").status_code == 400


def test_database_protects_milestone_posting_history_and_ledger_links(domain):
    user, other, admin, _, _, _, first, _ = domain
    api = authorized(admin)
    publish(api, draft(api, (1, 200)))
    post_direct(authorized(user), first)
    posting = MilestonePosting.objects.get()
    wallet = Wallet.objects.get(tourist=user)
    other_wallet = Wallet.objects.create(tourist=other)
    history = MilestonePosting.objects.filter(pk=posting.pk)
    with pytest.raises(DatabaseError), transaction.atomic():
        history.update(cycle=2)
    with pytest.raises(DatabaseError), transaction.atomic():
        history.delete()

    ref = f"milestone:{posting.account_id}"
    for owner, kind, delta, reference, cycle, reversal in (
        (other_wallet, "EARN", 200, ref + ":2:earn", 2, False),
        (wallet, "REVERSAL", -200, ref + ":2:earn", 2, False),
        (wallet, "EARN", 200, "invalid:milestone:reference", 2, False),
        (wallet, "EARN", 200, ref + ":0:earn", 0, False),
        (wallet, "EARN", 200, ref + ":3:earn", 3, False),
        (wallet, "REVERSAL", -201, ref + ":1:reversal", 1, True),
    ):
        with pytest.raises(IntegrityError), transaction.atomic():
            entry = WalletEntry.objects.create(wallet=owner, kind=kind, delta=delta, reference=reference)
            MilestonePosting.objects.create(account=posting.account, cycle=cycle, reversal=reversal, entry=entry)

    assert history.get().entry_id == posting.entry_id
    check_wallet(user, 200)


@pytest.mark.django_db(transaction=True)
def test_concurrent_inline_and_backfill_use_one_cycle(domain):
    user, _, admin, _, _, _, first, second = domain
    post_direct(authorized(user), first)
    api = authorized(admin)
    publish(api, draft(api, (1, 70), (2, 30)))
    gate = Barrier(2)

    def run(fn):
        try:
            gate.wait(timeout=10)
            fn()
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(run, process_batch),
                   pool.submit(run, lambda: award_consumption(user, None, second, "654321", "other"))]
        for future in futures:
            future.result(timeout=20)
    check_wallet(user, 1100)
    assert MilestonePosting.objects.count() == 2
    assert WalletEntry.objects.count() == 3
