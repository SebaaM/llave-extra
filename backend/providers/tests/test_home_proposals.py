from datetime import timedelta

import pytest
from django.contrib.admin.sites import AdminSite
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from providers.admin import BenefitAdmin
from providers.models import Benefit, CatalogConfig, Provider, Publication

URL = "/api/v1/catalog/home-proposals/"


def offer(provider, title, **fields):
    return Benefit.objects.create(
        provider=provider, title=title, conditions="Con reserva",
        **{"status": Publication.PUBLISHED, **fields},
    )


def result_ids(client):
    response = client.get(URL, HTTP_AUTHORIZATION="Bearer invalid")
    assert response.status_code == 200
    assert response["Cache-Control"] == "no-store"
    assert set(response.data) == {"results"}
    return [item["id"] for item in response.data["results"]]


@pytest.mark.django_db
def test_defaults_prefer_distinct_providers_then_non_featured_and_use_catalog_dto():
    client = APIClient()
    assert result_ids(client) == []
    a = Provider.objects.create(slug="a", name="A", status=Publication.PUBLISHED)
    b = Provider.objects.create(slug="b", name="B", status=Publication.PUBLISHED)
    c = Provider.objects.create(slug="c", name="C", status=Publication.PUBLISHED)
    d = Provider.objects.create(slug="d", name="D", status=Publication.INACTIVE)
    plain = offer(a, "B", provenance="https://private.test/offer")
    alternate = offer(a, "C")
    offer(a, "A", featured=True)
    second = offer(b, "B")
    third = offer(c, "C", featured=True)
    offer(d, "A")
    offer(b, "A", status=Publication.DRAFT)
    offer(b, "A temprano", valid_from=timezone.localdate() + timedelta(days=1))
    offer(b, "A vencido", valid_until=timezone.localdate() - timedelta(days=1))

    assert result_ids(client) == [str(row.pk) for row in (plain, second, third)]
    item = client.get(URL).data["results"][0]
    assert item == client.get(f"/api/v1/catalog/benefits/{plain.pk}/").data
    assert "private.test" not in str(item)

    c.status = Publication.INACTIVE
    c.save(update_fields=["status"])
    assert result_ids(client) == [str(row.pk) for row in (plain, second, alternate)]


@pytest.mark.django_db
def test_manual_order_and_ineligible_slot_fallback_never_duplicate_an_offer():
    from administration.models import HomeProposalConfig

    a = Provider.objects.create(slug="a", name="A", status=Publication.PUBLISHED)
    b = Provider.objects.create(slug="b", name="B", status=Publication.PUBLISHED)
    first = offer(a, "Elegido 1", featured=True)
    second = offer(a, "Elegido 2")
    retired = offer(b, "Baja", status=Publication.INACTIVE)
    fallback = offer(b, "Nuevo prestador", featured=True)
    offer(a, "Sin destacar")
    HomeProposalConfig.objects.create(benefit_1=second, benefit_2=retired, benefit_3=first)

    client = APIClient()
    assert result_ids(client) == [str(row.pk) for row in (second, first, fallback)]
    fallback.delete()
    a.benefits.exclude(pk__in=(first.pk, second.pk)).delete()
    assert result_ids(client) == [str(second.pk), str(first.pk)]
    assert client.get("/api/v1/catalog/benefits/", {"featured": "true"}).data["count"] == 1


@pytest.mark.django_db
def test_catalog_disabled_hides_proposals():
    CatalogConfig.objects.update_or_create(pk=1, defaults={"enabled": False})
    response = APIClient().get(URL)
    assert response.status_code == 404
    assert response["Cache-Control"] == "no-store"


@pytest.mark.django_db
@pytest.mark.parametrize("bulk", [False, True])
def test_technical_admin_delete_locks_benefits_before_clearing_proposals(bulk):
    from administration.models import HomeProposalConfig

    provider = Provider.objects.create(slug="a", name="A", status=Publication.PUBLISHED)
    first = offer(provider, "Primero")
    second = offer(provider, "Segundo")
    kept = offer(provider, "Borrador", status=Publication.DRAFT)
    config = HomeProposalConfig.objects.create(benefit_1=first, benefit_2=second, benefit_3=kept)
    model_admin = BenefitAdmin(Benefit, AdminSite())

    with CaptureQueriesContext(connection) as captured:
        if bulk:
            model_admin.delete_queryset(None, Benefit.objects.filter(status=Publication.PUBLISHED))
        else:
            model_admin.delete_model(None, first)
    queries = [row["sql"] for row in captured.captured_queries]
    lock = next((i for i, sql in enumerate(queries) if 'FROM "providers_benefit"' in sql and "FOR UPDATE" in sql), None)
    unset = next(i for i, sql in enumerate(queries) if sql.startswith('UPDATE "administration_homeproposalconfig"'))
    assert lock is not None and lock < unset
    if bulk:
        lock_sql = queries[lock]
        assert lock_sql.startswith('SELECT "providers_benefit"."id"')
        assert 'ORDER BY 1 ASC' in lock_sql or 'ORDER BY "providers_benefit"."id" ASC' in lock_sql
    config.refresh_from_db()
    assert config.benefit_1_id is None
    assert config.benefit_2_id == (None if bulk else second.pk)
    assert config.benefit_3_id == kept.pk
