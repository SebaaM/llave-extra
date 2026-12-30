from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from memberships.models import NetworkEnrollmentPeriod, NetworkPlan, NetworkTermsAcceptance
from memberships.policy import effective_network_enrollment
from memberships.services import add_months
from providers.catalog import catalog_benefits
from providers.models import Benefit, Provider, ProviderMembership, Publication

pytestmark = pytest.mark.django_db


@pytest.fixture
def network():
    admin = User.objects.create_user("admin-memberships@example.test", role=User.Role.ADMIN,
                                     is_staff=True, is_superuser=True)
    owner = User.objects.create_user("owner-memberships@example.test", role=User.Role.PROVIDER)
    provider = Provider.objects.create(name="Negocio", slug="network-test", status=Publication.PUBLISHED)
    benefit = Benefit.objects.create(provider=provider, title="Oferta", conditions="Reserva", status=Publication.PUBLISHED)
    ProviderMembership.objects.create(user=owner, provider=provider)
    client = APIClient()
    client.force_authenticate(admin)
    return admin, owner, provider, benefit, client


def command(client, path, body, key):
    return client.post("/api/v1/admin/" + path, body, format="json", HTTP_IDEMPOTENCY_KEY=key)


@pytest.mark.parametrize(("months", "end"), [(1, date(2028, 2, 29)), (3, date(2028, 4, 30)),
                                              (6, date(2028, 7, 31)), (12, date(2029, 1, 31))])
def test_four_plan_durations(months, end):
    assert add_months(date(2028, 1, 31), months) == end
    NetworkPlan.objects.create(name="Plan", months=months, price=12)


def test_renewal_month_end():
    assert add_months(date(2027, 1, 31), 1) == date(2027, 2, 28)


def test_existing_providers_transition_without_silent_expiry(network):
    _, _, provider, benefit, client = network
    assert effective_network_enrollment(provider.pk)
    assert catalog_benefits().filter(pk=benefit.pk).exists()
    policy = client.get("/api/v1/admin/network-policy/").data
    assert len(policy["excluded"]) == 1
    assert not policy["enforced"]
    assert command(client, "network-policy/", {"version": policy["version"], "enforced": True}, "fail").status_code == 400


def test_paid_period_terms_and_expiration(network):
    _, owner, provider, benefit, client = network
    root = f"network-enrollments/{provider.pk}/"
    plan = command(client, "network-plans/", {"name": "Mensual", "months": 1, "price": "120.00"}, "plan")
    assert plan.status_code == 201, plan.data
    terms = command(client, "network-terms/", {"version": "prueba", "text": "Documento sintético de prueba."}, "terms")
    assert terms.status_code == 201, terms.data
    policy = client.get("/api/v1/admin/network-policy/", {"terms_id": terms.data["id"]}).data
    published = command(client, "network-policy/", {"version": policy["version"], "terms_id": terms.data["id"], "confirm_commission_commitment": True}, "publish")
    assert published.status_code == 200, published.data
    enrollment = client.get("/api/v1/admin/" + root).data
    today = timezone.localdate()
    body = {"plan_id": plan.data["id"], "plan_version": plan.data["version"], "version": enrollment["version"],
            "starts_on": str(today), "paid_on": str(today), "reference": "cobro-sintetico"}
    paid = command(client, root + "periods/", body, "paid")
    assert paid.status_code == 201, paid.data
    assert command(client, root + "periods/", body, "paid").data == paid.data
    edit = client.patch(f"/api/v1/admin/network-plans/{plan.data['id']}/", {"price": "200", "version": plan.data["version"]},
                        HTTP_IDEMPOTENCY_KEY="edit", format="json")
    assert edit.status_code == 200, edit.data
    assert NetworkEnrollmentPeriod.objects.get().price == Decimal("120.00")
    with pytest.raises(IntegrityError), transaction.atomic():
        NetworkEnrollmentPeriod.objects.all().update(price=999)
    policy = client.get("/api/v1/admin/network-policy/").data
    assert command(client, "network-policy/", {"version": policy["version"], "enforced": True, "confirm_exclusions": True}, "enforce").status_code == 200
    assert not catalog_benefits().filter(pk=benefit.pk).exists()
    own = APIClient()
    own.force_authenticate(owner)
    url = "/api/v1/provider/" + root
    accepted = own.post(url, {"terms_id": terms.data["id"], "accepted": True}, HTTP_IDEMPOTENCY_KEY="accept", format="json")
    assert accepted.status_code == 200, accepted.data
    assert own.get(url).data["accepted"]
    assert NetworkTermsAcceptance.objects.count() == 1
    assert catalog_benefits().filter(pk=benefit.pk).exists()
    end = NetworkEnrollmentPeriod.objects.get().ends_on
    assert effective_network_enrollment(provider.pk, date=end - timedelta(days=1))
    assert not effective_network_enrollment(provider.pk, date=end)
    assert not catalog_benefits(date=end).filter(pk=benefit.pk).exists()
    with pytest.raises(IntegrityError), transaction.atomic():
        period = NetworkEnrollmentPeriod.objects.get()
        period.pk = None
        period.reference = "duplicado"
        period.save(force_insert=True)


def test_terms_revision_requires_configured_acceptance(network):
    from memberships.models import NetworkPolicy, NetworkTerms

    admin, owner, provider, benefit, client = network
    first = NetworkTerms.objects.create(version="primera", text="Prueba", actor=admin, published_at=timezone.now())
    second = NetworkTerms.objects.create(version="segunda", text="Prueba revisión", actor=admin)
    NetworkPolicy.objects.create(terms=first)
    own = APIClient()
    own.force_authenticate(owner)
    url = f"/api/v1/provider/network-enrollments/{provider.pk}/"
    first_body = {"terms_id": str(first.pk), "accepted": True}
    original = own.post(url, first_body, format="json", HTTP_IDEMPOTENCY_KEY="first")
    assert original.status_code == 200
    policy = client.get("/api/v1/admin/network-policy/", {"terms_id": str(second.pk)}).data
    assert command(client, "network-policy/", {"version": policy["version"], "terms_id": str(second.pk), "confirm_commission_commitment": True}, "revision").status_code == 200
    assert not own.get(url).data["accepted"]
    assert own.post(url, first_body, format="json", HTTP_IDEMPOTENCY_KEY="first").data == original.data
    assert own.post(url, first_body, format="json", HTTP_IDEMPOTENCY_KEY="new").status_code == 409
    replacement = User.objects.create_user("replacement-memberships@example.test", role=User.Role.PROVIDER)
    ProviderMembership.objects.filter(provider=provider).delete()
    ProviderMembership.objects.create(provider=provider, user=replacement)
    assert own.post(url, {"terms_id": str(second.pk), "accepted": True}, format="json", HTTP_IDEMPOTENCY_KEY="new").status_code == 404
    own.force_authenticate(replacement)
    assert own.post(url, {"terms_id": str(second.pk), "accepted": True}, format="json", HTTP_IDEMPOTENCY_KEY="new").status_code == 200
    assert NetworkTermsAcceptance.objects.filter(terms=first, actor=owner).exists()




@pytest.mark.django_db(transaction=True)
def test_concurrent_renewals_one_period_per_command(network):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    from django.db import connections

    from memberships.services import enrollment_data, plan_data

    actor, _, provider, _, client = network
    plan = NetworkPlan.objects.create(name="Mensual", months=1, price=Decimal("10.00"))
    today = timezone.localdate()
    root = f"network-enrollments/{provider.pk}/periods/"
    body = {"plan_id": str(plan.pk), "plan_version": plan_data(plan)["version"],
            "version": enrollment_data(provider)["version"], "starts_on": str(today), "paid_on": str(today)}
    barrier = Barrier(2)

    def send(index):
        try:
            thread_client = APIClient()
            thread_client.force_authenticate(actor)
            barrier.wait(timeout=10)
            return command(thread_client, root, {**body, "reference": f"cobro-{index}"}, f"period-{index}").status_code
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as executor:
        assert sorted(executor.map(send, range(2))) == [201, 409]
    first = NetworkEnrollmentPeriod.objects.get()
    summary = enrollment_data(provider)
    assert summary["next_expires_on"] == summary["renewal_starts_on"] == str(first.ends_on)
    renewal = command(client, root, {
        **body, "version": enrollment_data(provider)["version"], "reference": "renovacion",
    }, "renew")
    assert renewal.status_code == 201, renewal.data
    assert renewal.data["starts_on"] == str(first.ends_on)
    assert NetworkEnrollmentPeriod.objects.count() == 2
    summary = enrollment_data(provider)
    assert summary["next_expires_on"] == str(first.ends_on)
    assert summary["renewal_starts_on"] == renewal.data["ends_on"]


def test_period_invalid_financial_snapshot_rejected(network):
    admin, owner, provider, _, _ = network
    from rest_framework.exceptions import ValidationError

    from memberships.models import NetworkTerms

    with pytest.raises(ValidationError):
        add_months(date(9999, 12, 1), 1)
    plan = NetworkPlan.objects.create(name="Mensual", months=1, price=10)
    today = timezone.localdate()
    values = dict(provider=provider, plan=plan, plan_name=plan.name, price=plan.price, months=1,
                  starts_on=today, ends_on=add_months(today, 1), paid_on=today, reference="prueba", actor=admin)
    with pytest.raises(IntegrityError), transaction.atomic():
        NetworkEnrollmentPeriod.objects.create(**{**values, "price": 11})
    with pytest.raises(IntegrityError), transaction.atomic():
        NetworkEnrollmentPeriod.objects.create(**{**values, "actor": owner})
    with pytest.raises(IntegrityError), transaction.atomic():
        NetworkEnrollmentPeriod.objects.create(**{**values, "paid_on": today + timedelta(days=1)})
    first = NetworkEnrollmentPeriod.objects.create(**values)
    with pytest.raises(IntegrityError), transaction.atomic():
        NetworkEnrollmentPeriod.objects.create(**{**values, "reference": "otra-referencia"})
    terms = NetworkTerms.objects.create(version="borrador", text="Prueba", actor=admin)
    with pytest.raises(IntegrityError), transaction.atomic():
        NetworkTermsAcceptance.objects.create(provider=provider, terms=terms, actor=owner)
    assert NetworkEnrollmentPeriod.objects.count() == 1
    assert first.ends_on == add_months(today, 1)


def test_policy_preview_binds_target_and_materialized_exclusions(network):
    from memberships.models import NetworkPolicy, NetworkTerms

    admin, owner, provider, _, client = network
    first = NetworkTerms.objects.create(version="primera", text="Prueba", actor=admin, published_at=timezone.now())
    second = NetworkTerms.objects.create(version="segunda", text="Prueba revisión", actor=admin)
    NetworkPolicy.objects.create(terms=first)
    NetworkTermsAcceptance.objects.create(provider=provider, terms=first, actor=owner)
    stale = client.get("/api/v1/admin/network-policy/").data
    assert [p["id"] for p in stale["excluded"]] == [str(provider.pk)]
    plan = NetworkPlan.objects.create(name="Mensual", months=1, price=10)
    today = timezone.localdate()
    NetworkEnrollmentPeriod.objects.create(
        provider=provider, plan=plan, plan_name=plan.name, price=plan.price, months=1,
        starts_on=today, ends_on=add_months(today, 1), paid_on=today,
        reference="pago", actor=admin,
    )
    path = "network-policy/"
    assert command(client, path, {"version": stale["version"], "enforced": True,
                                  "confirm_exclusions": True}, "stale").status_code == 409
    current = client.get("/api/v1/admin/network-policy/").data
    assert current["excluded"] == []
    assert command(client, path, {"version": current["version"], "enforced": True, "terms_id": str(second.pk),
                                  "confirm_exclusions": True, "confirm_commission_commitment": True}, "compound").status_code == 400
    assert command(client, path, {"version": current["version"], "enforced": True,
                                  "confirm_exclusions": True}, "cut").status_code == 200
    preview = client.get("/api/v1/admin/network-policy/", {"terms_id": str(second.pk)}).data
    assert preview["terms"]["id"] == str(first.pk) and preview["target_terms"]["id"] == str(second.pk)
    assert [p["id"] for p in preview["excluded"]] == [str(provider.pk)]
    body = {"terms_id": str(second.pk), "confirm_exclusions": True, "confirm_commission_commitment": True}
    current = client.get("/api/v1/admin/network-policy/").data
    assert command(client, path, {**body, "version": current["version"]}, "wrong-preview").status_code == 409
    assert command(client, path, {**body, "version": preview["version"]}, "revision").status_code == 200
    assert not effective_network_enrollment(provider.pk)
    prior = client.get("/api/v1/admin/network-policy/", {"terms_id": str(first.pk)}).data
    assert prior["excluded"] == []
    assert command(client, path, {**body, "terms_id": str(first.pk), "version": prior["version"]}, "restore").status_code == 200
    assert effective_network_enrollment(provider.pk)


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("technical_insert", [False, True])
def test_provider_edit_and_period_share_admin_without_deadlock(network, technical_insert):
    from concurrent.futures import ThreadPoolExecutor
    from queue import Queue
    from time import monotonic, sleep

    from django.db import connection, connections

    from administration.models import AdminAudit
    from memberships.services import enrollment_data, plan_data

    actor, _, provider, _, client = network
    plan = NetworkPlan.objects.create(name="Mensual", months=1, price=Decimal("10.00"))
    today = timezone.localdate()
    provider_url = f"/api/v1/admin/providers/{provider.pk}/"
    provider_version = client.get(provider_url).data["version"]
    body = {"plan_id": str(plan.pk), "plan_version": plan_data(plan)["version"],
            "version": enrollment_data(provider)["version"], "starts_on": str(today),
            "paid_on": str(today), "reference": "cobro-concurrente"}
    backend_pid = Queue()

    def register():
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_backend_pid()")
                backend_pid.put(cursor.fetchone()[0])
            if technical_insert:
                NetworkEnrollmentPeriod.objects.create(
                    provider=provider, plan=plan, plan_name=plan.name, months=1, price=plan.price,
                    starts_on=today, ends_on=add_months(today, 1), paid_on=today,
                    reference="cobro-concurrente", actor=actor,
                )
                return 201
            thread_client = APIClient()
            thread_client.force_authenticate(actor)
            return command(thread_client, f"network-enrollments/{provider.pk}/periods/", body, "concurrent-period").status_code
        finally:
            connections.close_all()

    assert connection.vendor == "postgresql"
    with ThreadPoolExecutor(max_workers=1) as executor:
        with transaction.atomic():
            # The existing administrative edit takes Provider first. Wait until
            # the period command (or its SQL trigger) is waiting for this lock.
            Provider.objects.select_for_update().get(pk=provider.pk)
            future = executor.submit(register)
            pid = backend_pid.get(timeout=10)
            deadline = monotonic() + 10
            with connection.cursor() as cursor:
                while monotonic() < deadline:
                    cursor.execute("SELECT pg_backend_pid() = ANY(pg_blocking_pids(%s))", [pid])
                    if cursor.fetchone()[0]:
                        break
                    sleep(0.02)
                else:
                    pytest.fail("El registro concurrente no esperó al Prestador bloqueado")
            response = client.patch(provider_url, {"name": "Nombre actualizado", "version": provider_version}, format="json")
            assert response.status_code == 200, response.data
        # The edit's deferred audit FK must commit before the waiting period.
        assert future.result(timeout=15) == 201

    assert Provider.objects.get(pk=provider.pk).name == "Nombre actualizado"
    assert NetworkEnrollmentPeriod.objects.filter(provider=provider, actor=actor).count() == 1
    assert AdminAudit.objects.filter(actor=actor, action="providers.update", object_id=str(provider.pk)).count() == 1
    if not technical_insert:
        assert AdminAudit.objects.filter(actor=actor, action="network-period.register", object_id=str(provider.pk)).count() == 1
