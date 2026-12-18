from decimal import Decimal
from uuid import UUID

from django.db.models import Count, Q, Sum
from django.utils import timezone

from analytics.periods import ANALYTICS_TIMEZONE
from consumptions.models import ConsumptionCase

from .models import CommissionState as State

INCIDENT = Q(commission__incident=True)
PAYABLE = Q(
    benefit_demo=False,
    commission__state=State.TO_PAY,
    commission__incident=False,
    commission__approval__amount__gt=0,
) & (Q(origin=ConsumptionCase.Origin.CONTACT) | Q(legacy_consumption__state="VALID"))
UNREPORTED = PAYABLE & Q(commission__payment__isnull=True)
REPORTED = PAYABLE & Q(commission__payment__isnull=False)
STAGES = {"unreported": UNREPORTED, "reported": REPORTED, "incident": INCIDENT}

NEEDS_ADMIN = INCIDENT | Q(commission__state=State.NO_COMMISSION) | (
    Q(commission__state=State.TO_PAY)
    & (Q(commission__approval__isnull=True) | Q(commission__payment__isnull=False))
)
WAITS_FOR_PROVIDER = Q(commission__state=State.AWAITING_PROVIDER, commission__incident=False) | UNREPORTED


def filter_parties(cases, filters):
    for name in ("provider", "collaborator"):
        if name in filters:
            cases = cases.filter(**{f"{name}_id": filters[name]})
    return cases


def filter_admin_worklist(cases, filters):
    cases = filter_parties(cases, filters)
    if "contact_reference" in filters:
        cases = cases.filter(interactions__pk=filters["contact_reference"])
    if "state" in filters:
        cases = cases.filter(commission_state=filters["state"])
    if term := filters.get("search"):
        matching = Q(provider__name__icontains=term) | Q(benefit_title__icontains=term)
        try:
            matching |= Q(pk=UUID(term))
        except ValueError:
            pass
        cases = cases.filter(matching)
    if stage := filters.get("stage"):
        cases = cases.filter(STAGES[stage])
    if review := filters.get("review"):
        today = timezone.localdate(timezone=ANALYTICS_TIMEZONE)
        date_filter = {"overdue": "lt", "today": "exact", "upcoming": "gt"}[review]
        cases = cases.filter(**{f"commission__follow_up__review_on__{date_filter}": today})

    queue = filters.get("queue")
    if queue == "action":
        return cases.filter(NEEDS_ADMIN).order_by("-commission__incident", "created_at", "pk")
    if queue == "waiting":
        return cases.filter(WAITS_FOR_PROVIDER).order_by("created_at", "pk")
    if queue == "follow-up":
        return cases.filter(commission__follow_up__review_on__isnull=False).order_by("review_on", "created_at", "pk")
    return cases


def worklist_summary(filters):
    cases = filter_parties(ConsumptionCase.objects.filter(collaborator__isnull=False), filters)
    totals = cases.aggregate(
        unreported_count=Count("pk", filter=UNREPORTED),
        unreported_amount=Sum("commission__approval__amount", filter=UNREPORTED, default=Decimal("0.00")),
        reported_count=Count("pk", filter=REPORTED),
        reported_amount=Sum("commission__approval__amount", filter=REPORTED, default=Decimal("0.00")),
        incidents=Count("pk", filter=INCIDENT),
    )
    return {
        "unreported": {"count": totals["unreported_count"], "amount": totals["unreported_amount"]},
        "reported": {"count": totals["reported_count"], "amount": totals["reported_amount"]},
        "incidents": totals["incidents"],
    }
