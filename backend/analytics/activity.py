from collections import defaultdict
from math import ceil

from django.db.models import Count, Q

from consumptions.models import (
    BenefitInteraction,
    ConsumptionCase,
    ContactInteraction,
    VisitVerification,
)
from providers.models import Provider

from .periods import BUSINESSES_PAGE_SIZE
from .provenance import exclude_activity_demo_tourists

METRICS = ("benefit_views", "contact_clicks", "whatsapp_clicks", "email_clicks", "collaborator_qr_opens", "provider_qr_scans",
           "verified_visits", "repeat_visits", "declared_sales")


def benefit_activity(period, *, provider_id=None, collaborator_id=None, benefit_id=None, page=1):
    filters = {field: value for field, value in {
        "provider_id": provider_id, "collaborator_id": collaborator_id, "benefit_id": benefit_id,
    }.items() if value is not None}
    counts = defaultdict(lambda: dict.fromkeys(METRICS, 0))

    def accumulate(source, **aggregates):
        for row in source.values("provider_id").annotate(**aggregates).order_by():
            for name in aggregates:
                counts[row["provider_id"]][name] += row[name]

    interactions = exclude_activity_demo_tourists(BenefitInteraction.objects.filter(
        demo=False, **period.datetime_filters(), **filters,
    ).filter(Q(provider__isnull=True) | Q(provider__demo=False)))
    accumulate(interactions,
               benefit_views=Count("pk", filter=Q(kind="BENEFIT_VIEW")),
               collaborator_qr_opens=Count("pk", filter=Q(kind="COLLABORATOR_QR_OPEN")),
               provider_qr_scans=Count("pk", filter=Q(kind="PROVIDER_QR_SCAN")))
    contacts = exclude_activity_demo_tourists(ContactInteraction.objects.filter(
        benefit_demo=False, provider__demo=False, **period.datetime_filters(), **filters,
    ))
    accumulate(contacts, contact_clicks=Count("pk"),
               whatsapp_clicks=Count("pk", filter=Q(channel="WHATSAPP")),
               email_clicks=Count("pk", filter=Q(channel="EMAIL")))
    visits = exclude_activity_demo_tourists(VisitVerification.objects.filter(
        demo=False, provider__demo=False, annulled_at__isnull=True, **period.datetime_filters(), **filters,
    ))
    accumulate(visits, verified_visits=Count("pk"), repeat_visits=Count("pk", filter=Q(repeat_visit=True)))
    sales = exclude_activity_demo_tourists(ConsumptionCase.objects.filter(
        benefit_demo=False, provider__demo=False, benefit_id__isnull=False,
        commission__declaration__outcome="CONSUMED", commission__declaration__amount__gt=0,
        **period.datetime_filters("commission__declaration__created_at"), **filters,
    ))
    accumulate(sales, declared_sales=Count("pk"))
    totals = {name: sum(row[name] for row in counts.values()) for name in METRICS}
    names = dict(Provider.objects.filter(pk__in=[pk for pk in counts if pk]).values_list("pk", "name"))
    rows = [{"provider_id": str(pk), "provider_name": names[pk], **values}
            for pk, values in counts.items() if pk in names]
    rows.sort(key=lambda row: (-row["repeat_visits"], row["provider_name"], row["provider_id"]))
    if page > max(1, ceil(len(rows) / BUSINESSES_PAGE_SIZE)):
        raise ValueError("La página solicitada no existe.")
    offset = (page - 1) * BUSINESSES_PAGE_SIZE
    return {"period": period.as_dict(), "totals": totals,
            "businesses": {"count": len(rows), "page": page, "page_size": BUSINESSES_PAGE_SIZE,
                           "results": rows[offset:offset + BUSINESSES_PAGE_SIZE]}}
