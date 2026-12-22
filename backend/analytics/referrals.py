from datetime import datetime, timedelta
from math import ceil

from django.db.models import Count
from django.db.models.functions import TruncDate

from consumptions.models import VisitVerification
from referrals.models import FolderAccess

from .periods import ANALYTICS_TIMEZONE, BUSINESSES_PAGE_SIZE
from .provenance import exclude_activity_demo_tourists, linked_client_metrics


def daily_visits(visits, period, *, today):
    counts = {
        row["date"]: row["visits"]
        for row in visits.annotate(date=TruncDate("created_at", tzinfo=ANALYTICS_TIMEZONE))
        .values("date").annotate(visits=Count("pk")).order_by("date")
    }
    return [
        {"date": day.isoformat(), "visits": counts.get(day, 0), "partial": day == today}
        for day in (period.start + timedelta(days=offset)
                    for offset in range((period.end - period.start).days + 1))
    ]


def attributed_visit_report(period, *, collaborator_id=None, page=1, include_series=False, today=None):
    if page < 1:
        raise ValueError("El parámetro page debe ser un entero positivo.")

    accesses = FolderAccess.objects.filter(**period.datetime_filters())
    visits = VisitVerification.objects.filter(
        **period.datetime_filters(),
        annulled_at__isnull=True,
        collaborator__isnull=False,
        demo=False,
        provider__demo=False,
    )
    if collaborator_id is not None:
        accesses = accesses.filter(collaborator_id=collaborator_id)
        visits = visits.filter(collaborator_id=collaborator_id)

    accesses = exclude_activity_demo_tourists(accesses)
    linked_clients = linked_client_metrics(accesses)

    visits = exclude_activity_demo_tourists(visits)
    series = daily_visits(visits, period, today=today or datetime.now(ANALYTICS_TIMEZONE).date()) if include_series else None
    valid_attributed_visits = visits.count() if series is None else sum(row["visits"] for row in series)
    business_rows = visits.values("provider_id", "provider__name").annotate(
        visits=Count("pk"),
    ).order_by("-visits", "provider__name", "provider_id")
    business_count = business_rows.count()
    page_count = max(1, ceil(business_count / BUSINESSES_PAGE_SIZE))
    if page > page_count:
        raise ValueError("La página solicitada no existe.")

    offset = (page - 1) * BUSINESSES_PAGE_SIZE
    results = [
        {
            "provider_id": str(row["provider_id"]),
            "provider_name": row["provider__name"],
            "visits": row["visits"],
        }
        for row in business_rows[offset:offset + BUSINESSES_PAGE_SIZE]
    ]

    report = {
        "period": period.as_dict(),
        "linked_clients": linked_clients,
        "valid_attributed_visits": valid_attributed_visits,
        "businesses": {
            "count": business_count,
            "page": page,
            "page_size": BUSINESSES_PAGE_SIZE,
            "results": results,
        },
    }
    if series is not None:
        report["series"] = series
    return report
