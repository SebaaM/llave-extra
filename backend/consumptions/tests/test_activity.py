import uuid

import pytest
from django.db import DatabaseError, transaction
from rest_framework.test import APIClient

from accounts.models import User
from administration.models import AdminAudit
from commissions.models import BenefitCommissionRule, Commission
from consumptions.models import BenefitInteraction, CommercialMode, ConsumptionCase
from consumptions.tests import test_contacts, test_visit_verification
from credits.models import Consumption, Wallet
from referrals.access import sign_qr
from referrals.models import FolderAccess

network = test_contacts.network
visit = test_visit_verification.visit
post = test_contacts.post
verify = test_visit_verification.verify
client = test_visit_verification.client

pytestmark = pytest.mark.django_db(transaction=True)
REPORT = "/api/v1/admin/analytics/benefit-activity/"
VIEW = "/api/v3/consumptions/activity/view/"
SCAN = "/api/v3/consumptions/activity/scan/"
REDEEM = "/api/v1/referrals/redeem/"
MODE = "/api/v1/admin/commercial-mode/"


def event(api, url, key=None, **payload):
    return api.post(url, {"event_key": str(key or uuid.uuid4()), **payload}, format="json")


def report(**filters):
    admin = User.objects.filter(role=User.Role.ADMIN).first() or User.objects.create_superuser("activity-admin@example.test")
    response = client(admin).get(REPORT, filters)
    assert response.status_code == 200
    assert response["Cache-Control"] == "private, no-store"
    return response.data


def test_non_commissionable_has_activity_without_commission(network, visit):
    tourist, _, benefit, profiles = network
    BenefitCommissionRule.objects.filter(benefit=benefit).update(commissionable=False)
    assert event(client(tourist), VIEW, benefit_id=benefit.pk, folder_id=profiles[0].pk).status_code == 204
    assert post(network).status_code == 201
    assert verify(network, visit).status_code == 201
    assert report()["totals"]["benefit_views"] == 1
    assert report()["totals"]["contact_clicks"] == 1
    assert report()["totals"]["verified_visits"] == 1
    assert not Commission.objects.exists()


def test_page_view_refresh_counts_distinct_events(network):
    _, provider, benefit, profiles = network
    guest = APIClient()
    key = uuid.uuid4()
    assert event(guest, VIEW, key, benefit_id=benefit.pk).status_code == 204
    assert event(guest, VIEW, key, benefit_id=benefit.pk).status_code == 204
    assert event(guest, VIEW, benefit_id=benefit.pk).status_code == 204
    assert event(guest, VIEW, benefit_id=benefit.pk, folder_id=profiles[0].pk).status_code == 403
    assert BenefitInteraction.objects.filter(tourist__isnull=True).count() == 2
    assert report(provider_id=provider.pk)["totals"]["benefit_views"] == 2
    assert report(benefit_id=uuid.uuid4())["totals"]["benefit_views"] == 0
    row = BenefitInteraction.objects.first()
    with pytest.raises(DatabaseError), transaction.atomic():
        BenefitInteraction.objects.filter(pk=row.pk).update(demo=True)


def test_click_retry_does_not_increment_metrics(network, visit):
    tourist, provider, benefit, profiles = network
    assert post(network, key="activity-contact").status_code == 201
    assert post(network, key="activity-contact").status_code == 201
    assert post(network, key="activity-contact-2").status_code == 201
    assert post(network, key="activity-contact-3", channel="EMAIL").status_code == 201
    case = ConsumptionCase.objects.get()
    assert verify(network, visit, case=case).status_code == 201
    owner, _ = test_visit_verification.parties(network)
    assert test_visit_verification.command(
        owner, case, "provider", "declare", outcome="CONSUMED", amount="100.00",
        deadline_choice="AFTER_48H", payment_policy_version="00000000-0000-0000-0000-000000000001",
        service_end_at="2026-12-17T12:00:00-03:00",
    ).status_code == 200
    totals = report(provider_id=provider.pk, benefit_id=benefit.pk, collaborator_id=profiles[0].pk)["totals"]
    assert totals["contact_clicks"] == 3 and totals["verified_visits"] == 1 and totals["declared_sales"] == 1
    assert totals["whatsapp_clicks"] == 2 and totals["email_clicks"] == 1
    assert report(collaborator_id=profiles[1].pk)["totals"]["contact_clicks"] == 0
    assert client(tourist).get(REPORT).status_code == 403


def test_scan_is_distinct_from_verified_visit(network, visit):
    tourist, _, _, profiles = network
    api = client(tourist)
    key = uuid.uuid4()
    assert event(api, SCAN, key, qr_token=visit).status_code == 204
    assert event(api, SCAN, key, qr_token=visit).status_code == 204
    assert event(api, SCAN, qr_token="invalid").status_code == 400
    totals = report()["totals"]
    assert totals["provider_qr_scans"] == 1 and totals["verified_visits"] == 0
    assert verify(network, visit, direct=True).status_code == 201
    assert verify(network, visit, direct=True).status_code == 201
    totals = report()["totals"]
    assert totals["provider_qr_scans"] == 1 and totals["verified_visits"] == 2 and totals["repeat_visits"] == 1
    assert Consumption.objects.count() == 1 and Wallet.objects.get(tourist=tourist).balance == 1000
    assert report(collaborator_id=profiles[0].pk)["totals"]["verified_visits"] == 0


def test_linked_clients_are_not_conversion_denominator(network):
    tourist, _, _, profiles = network
    api = client(tourist)
    key = uuid.uuid4()
    for event_key in (key, key, uuid.uuid4()):
        assert event(api, REDEEM, event_key, token=sign_qr(profiles[0])).status_code == 200
    assert FolderAccess.objects.filter(tourist=tourist, collaborator=profiles[0]).count() == 1
    assert report(collaborator_id=profiles[0].pk)["totals"]["collaborator_qr_opens"] == 2


def test_demo_excluded_and_repeat_annulled(network, visit):
    tourist, _, _, _ = network
    assert verify(network, visit, direct=True).status_code == 201
    additional = verify(network, visit, direct=True)
    assert additional.status_code == 201
    admin = User.objects.create_superuser("annul-activity@example.test")
    api = client(admin)
    briefing = api.get(f"/api/v1/admin/visit-verifications/{additional.data['verification_id']}/annul/")
    assert briefing.status_code == 200
    cancelled = api.post(f"/api/v1/admin/visit-verifications/{additional.data['verification_id']}/annul/",
                         {"version": briefing.data["version"], "reason": "Prueba"}, format="json",
                         HTTP_IDEMPOTENCY_KEY="annul-activity")
    assert cancelled.status_code == 200
    assert report()["totals"]["repeat_visits"] == 0
    AdminAudit.objects.create(actor=admin, action="DEMO_ACTIVITY", resource="users", object_id=str(tourist.pk))
    assert report()["totals"]["verified_visits"] == 0


def test_activation_is_versioned_audited_and_monotonic():
    admin = User.objects.create_superuser("operator-mode@example.test")
    api = client(admin)
    tourist = User.objects.create_user("tourist-mode@example.test")
    assert client(tourist).get(MODE).status_code == 403
    current = api.get(MODE).data
    assert current["mode"] == "LEGACY" and not CommercialMode.objects.exists()

    def transition(mode, key, version):
        return api.post(MODE, {"mode": mode, "version": version, "reason": "Corte laboratorio"},
                        format="json", HTTP_IDEMPOTENCY_KEY=key)

    active = transition("ACTIVE", "activate", current["version"])
    assert active.status_code == 200
    assert transition("ACTIVE", "activate", current["version"]).data == active.data
    assert transition("PAUSED", "stale", current["version"]).status_code == 409
    paused = transition("PAUSED", "pause", active.data["version"])
    assert paused.status_code == 200
    assert transition("LEGACY", "invalid", paused.data["version"]).status_code == 400
    with pytest.raises(DatabaseError), transaction.atomic():
        CommercialMode.objects.filter(pk=1).update(mode="LEGACY")
    assert transition("ACTIVE", "resume", paused.data["version"]).status_code == 200
    assert AdminAudit.objects.filter(action="commercial-mode.transition").count() == 3
    assert api.get(MODE).data["mode"] == "ACTIVE"



def test_legacy_visits_counted_once(network, visit):
    tourist, _, benefit, profiles = network
    api = client(tourist)
    body = {"qr_token": visit, "pin": "123456", "folder_id": profiles[0].pk, "benefit_id": benefit.pk}
    result = api.post("/api/v2/consumptions/", body, format="json", HTTP_IDEMPOTENCY_KEY="legacy")
    assert result.status_code == 201
    assert report()["totals"]["verified_visits"] == 1
    CommercialMode.objects.create(mode="ACTIVE")
    assert api.post("/api/v2/consumptions/", body, format="json", HTTP_IDEMPOTENCY_KEY="legacy").data == result.data
    assert verify(network, visit).status_code == 201
    assert report()["totals"]["verified_visits"] == 2
    assert Consumption.objects.count() == 1


def test_pause_preserves_contact_replay_and_existing_case_verification(network, visit):
    assert post(network, key="old-contact").status_code == 201
    case = ConsumptionCase.objects.get()
    admin = User.objects.create_superuser("pause-operator@example.test")
    api = client(admin)
    paused = api.post(MODE, {"mode": "PAUSED", "version": api.get(MODE).data["version"], "reason": "Pausa laboratorio"},
                      format="json", HTTP_IDEMPOTENCY_KEY="pause-commercial")
    assert paused.status_code == 200
    assert post(network, key="old-contact").status_code == 201
    assert post(network, key="new-contact").status_code == 409
    assert verify(network, visit, case=case).status_code == 201
    assert verify(network, visit, direct=True).data["repeat_visit"]
    assert Commission.objects.count() == 1
    assert Consumption.objects.count() == 1
