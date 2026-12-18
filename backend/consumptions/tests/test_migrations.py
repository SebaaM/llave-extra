import uuid

import pytest
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.utils import timezone


@pytest.mark.django_db(transaction=True)
def test_backfill_keeps_historical_identity():
    executor = MigrationExecutor(connection)
    latest = executor.loader.graph.leaf_nodes()
    without_cases = [node for node in latest if node[0] != "consumptions"]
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
        admin = User.objects.create(email="migration-admin@example.test", role="ADMIN")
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
                benefit_demo=demo, award=0, rule_snapshot={},
                **({"state": "ANNULLED", "annulled_at": timezone.now(), "annulled_by": admin,
                    "annul_reason": "Histórico anulado"} if annulled else {}),
            )
            if referred:
                expected.append(item)
        executor = MigrationExecutor(connection)
        executor.migrate(latest)
        new = executor.loader.project_state(latest).apps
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
        assert not new.get_model("consumptions", "CaseEvent").objects.exists()
        assert not new.get_model("consumptions", "ContactInteraction").objects.exists()
    finally:
        MigrationExecutor(connection).migrate(latest)
