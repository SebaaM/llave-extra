import uuid

import pytest
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User as CurrentUser
from commissions.services import digest
from credits.services import _fingerprint


@pytest.mark.django_db(transaction=True)
def test_backfill_keeps_historical_identity():
    executor = MigrationExecutor(connection)
    latest = executor.loader.graph.leaf_nodes()
    without_cases = [node for node in latest if node[0] not in ("consumptions", "commissions")]
    after = latest
    without_cases.append(("commissions", "0006_alter_benefitcommissionrule_version"))
    before = without_cases + [("consumptions", None)]
    executor.migrate(before)
    old = executor.loader.project_state(without_cases).apps
    try:
        User = old.get_model("accounts", "User")
        Profile = old.get_model("referrals", "CollaboratorProfile")
        Provider = old.get_model("providers", "Provider")
        Consumption = old.get_model("credits", "Consumption")
        tourist = User.objects.create(email="migration-customer@example.test", role="TOURIST")
        collaborator = User.objects.create(email="migration-collab@example.test", role="COLLABORATOR")
        admin = User.objects.create(email="migration-admin@example.test", role="ADMIN", is_active=True,
                                    is_superuser=True, is_staff=True)
        profile = Profile.objects.create(user=collaborator, enabled=True)
        expected = []
        for i, (benefit, demo, annulled, referred) in enumerate([
            (True, False, False, True), (False, False, False, True),
            (True, True, False, True), (True, False, True, True), (False, False, False, False),
        ]):
            provider = Provider.objects.create(name=f"Prestador {i}", slug=f"migration-provider-{i}")
            item = Consumption.objects.create(
                tourist=tourist, provider=provider, collaborator=profile if referred else None,
                benefit_id=uuid.uuid4() if benefit else None, benefit_title="Histórico" if benefit else "",
                benefit_demo=demo, award=100 if i == 0 else 0, rule_snapshot={},
                **({"state": "ANNULLED", "annulled_at": timezone.now(), "annulled_by": admin,
                    "annul_reason": "Histórico anulado"} if annulled else {}),
            )
            if referred:
                expected.append(item)
        wallet = old.get_model("credits", "Wallet").objects.create(tourist=tourist, balance=100)
        entry = old.get_model("credits", "WalletEntry").objects.create(
            wallet=wallet, kind="EARN", delta=100, reference=f"consumption:{expected[0].pk}:earn",
        )
        credit_body = {"folder_id": str(profile.pk), "benefit_id": str(expected[0].benefit_id),
                       "qr_token": "historical-qr", "pin": "123456"}
        credit_response = {"id": str(expected[0].pk), "provider_id": str(expected[0].provider_id),
                           "collaborator_id": str(profile.pk), "award": 100, "balance": 100,
                           "state": "VALID", "created_at": expected[0].created_at.isoformat()}
        old.get_model("credits", "ConsumptionIdempotency").objects.create(
            actor=tourist, operation="consume", key="historical-credit",
            fingerprint=_fingerprint(credit_body["folder_id"], credit_body["qr_token"], credit_body["pin"], credit_body["benefit_id"]),
            status_code=201, response=credit_response,
        )
        Commission = old.get_model("commissions", "Commission")
        Event = old.get_model("commissions", "CommissionEvent")
        Command = old.get_model("commissions", "CommissionCommand")
        PaymentReference = old.get_model("commissions", "PaymentReference")
        commission = Commission.objects.create(consumption=expected[0], verified_rate="7.00", verified_source="BENEFIT")
        event = Event.objects.create(commission=commission, actor=tourist, kind="VERIFIED",
                                     actor_name="Cliente", created_at=expected[0].created_at)
        declaration = Event.objects.create(commission=commission, actor=admin, kind="DECLARED",
                                           actor_name="Prestador", created_at=expected[0].created_at,
                                           outcome="CONSUMED", amount="100000.00")
        approval = Event.objects.create(commission=commission, actor=admin, kind="APPROVED",
                                        actor_name="Administrador", created_at=expected[0].created_at,
                                        basis_id=declaration.pk, rate="7.00", base_amount="100000.00",
                                        amount="7000.00", rule_source="BENEFIT", bank_version=uuid.uuid4())
        payment = Event.objects.create(commission=commission, actor=admin, kind="PAYMENT_REPORTED",
                                       actor_name="Prestador", created_at=expected[0].created_at,
                                       basis_id=approval.pk, amount="7000.00", date=timezone.localdate(),
                                       reference="migration-reference")
        reconciled = Event.objects.create(commission=commission, actor=admin, kind="PAYMENT_RECONCILED",
                                          actor_name="Administrador", created_at=expected[0].created_at,
                                          basis_id=payment.pk, receipt_checked=True, receipt_confirmed=True)
        commission.declaration_id = declaration.pk
        commission.approval_id = approval.pk
        commission.payment_id = payment.pk
        commission.last_event_id = reconciled.pk
        commission.state = "COMPLETED"
        commission.save(update_fields=["declaration", "approval", "payment", "last_event", "state"])
        payment_reference = PaymentReference.objects.create(provider_id=expected[0].provider_id,
                                                            commission=commission, reference="migration-reference")
        payload = {
            "version": digest("version", [commission.pk, expected[0].state, payment.pk, None]),
            "receipt_checked": True, "receipt_confirmed": True,
        }
        command = Command.objects.create(actor=admin, key="old-command",
                                         fingerprint=digest("command", [True, commission.pk, "reconcile", payload]),
                                         response={"id": str(commission.pk), "state": "COMPLETED"})
        Message = old.get_model("commissions", "CommissionMessage")
        message = Message.objects.create(commission=commission, author=admin, author_role="ADMIN",
                                         author_name="Administrador", text="Mensaje histórico")
        read = old.get_model("commissions", "CommissionMessageRead").objects.create(
            commission=commission, user=collaborator, last_message=message,
        )
        follow_up = old.get_model("commissions", "CommissionFollowUp").objects.create(
            commission=commission, review_on=timezone.localdate(),
        )
        delivery = old.get_model("commissions", "CommissionMailDelivery").objects.create(
            message=message, recipient_id=collaborator.pk, recipient_role="COLLABORATOR",
        )
        executor = MigrationExecutor(connection)
        executor.migrate(after)
        new = executor.loader.project_state(after).apps
        Case = new.get_model("consumptions", "ConsumptionCase")
        assert Case.objects.count() == len(expected)
        for item in expected:
            case = Case.objects.get(pk=item.pk)
            assert (case.tourist_id, case.provider_id, case.collaborator_id, case.benefit_id,
                    case.benefit_title, case.benefit_demo, case.created_at, case.legacy_consumption_id) == (
                        item.tourist_id, item.provider_id, item.collaborator_id, item.benefit_id,
                        item.benefit_title, item.benefit_demo, item.created_at, item.pk,
                    )
            assert case.origin == "LEGACY"
            assert case.first_contact_at is case.commercial_rate is None
            assert case.commercial_source == ""
            assert not case.contact_open
        Verification = new.get_model("consumptions", "VisitVerification")
        assert Verification.objects.count() == 5
        for credit in new.get_model("credits", "Consumption").objects.all():
            visit = Verification.objects.get(pk=credit.pk)
            assert visit.credit_id == credit.pk and visit.created_at == credit.created_at
            assert visit.annulled_at == credit.annulled_at and visit.annul_reason == credit.annul_reason
            assert visit.case_id == (credit.pk if credit.collaborator_id else None)
        migrated = new.get_model("commissions", "Commission").objects.get(pk=commission.pk)
        assert migrated.case_id == expected[0].pk
        assert str(migrated.verified_rate) == str(commission.verified_rate)
        assert migrated.last_event_id == reconciled.pk
        assert migrated.state == "COMPLETED"
        assert migrated.approval_id == approval.pk and migrated.payment_id == payment.pk
        assert migrated.approval.amount == 7000 and migrated.approval.basis_id == declaration.pk
        assert migrated.approval.due_at is None and migrated.declaration.service_end_at is None
        assert migrated.payment.transferred_at is None
        assert new.get_model("commissions", "CommissionEvent").objects.get(pk=event.pk).commission_id == commission.pk
        assert new.get_model("commissions", "PaymentReference").objects.get(pk=payment_reference.pk).commission_id == commission.pk
        assert new.get_model("commissions", "CommissionCommand").objects.get(pk=command.pk).response == command.response
        # The old receipt must still replay through the live API after the FK retarget.
        api = APIClient()
        api.force_authenticate(CurrentUser.objects.get(pk=admin.pk))
        event_count = new.get_model("commissions", "CommissionEvent").objects.filter(commission_id=commission.pk).count()
        replay = api.post(f"/api/v1/admin/commissions/{commission.pk}/actions/reconcile/", payload, format="json",
                          HTTP_IDEMPOTENCY_KEY=command.key)
        assert replay.status_code == 200 and replay.data == command.response
        assert new.get_model("commissions", "CommissionEvent").objects.filter(commission_id=commission.pk).count() == event_count
        assert new.get_model("commissions", "PaymentReference").objects.filter(commission_id=commission.pk).count() == 1
        assert new.get_model("commissions", "CommissionMessage").objects.get(pk=message.pk).commission_id == commission.pk
        assert new.get_model("commissions", "CommissionMessageRead").objects.get(pk=read.pk).last_message_id == message.pk
        assert new.get_model("commissions", "CommissionFollowUp").objects.get(pk=commission.pk).version == follow_up.version
        migrated_delivery = new.get_model("commissions", "CommissionMailDelivery").objects.get(pk=delivery.pk)
        assert migrated_delivery.message_id == message.pk and migrated_delivery.state == "PENDING"
        assert not new.get_model("consumptions", "CaseEvent").objects.exists()
        assert not new.get_model("consumptions", "ContactInteraction").objects.exists()
        assert not new.get_model("consumptions", "BenefitInteraction").objects.exists()
        assert not new.get_model("consumptions", "CommercialMode").objects.exists()
        assert new.get_model("credits", "Wallet").objects.get(pk=wallet.pk).balance == 100
        assert new.get_model("credits", "WalletEntry").objects.get(pk=entry.pk).delta == 100
        assert api.get("/api/v1/admin/analytics/benefit-activity/").data["totals"]["verified_visits"] == 3
        tourist_api = APIClient()
        tourist_api.force_authenticate(CurrentUser.objects.get(pk=tourist.pk))
        credit_replay = tourist_api.post("/api/v2/consumptions/", credit_body, format="json",
                                         HTTP_IDEMPOTENCY_KEY="historical-credit")
        assert credit_replay.status_code == 201 and credit_replay.data == credit_response
    finally:
        MigrationExecutor(connection).migrate(latest)
