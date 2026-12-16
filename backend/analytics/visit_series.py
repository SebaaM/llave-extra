from collections import defaultdict
from datetime import date, timedelta

from django.db.models import Count, Q
from django.db.models.functions import JSONObject, TruncDate
from rest_framework import serializers

from .periods import ANALYTICS_TIMEZONE, AnalyticsPeriod

DAY = timedelta(days=1)


class VisitBucketSerializer(serializers.Serializer):
    from_date = serializers.DateField()
    to = serializers.DateField()
    direct_visits = serializers.IntegerField(min_value=0)
    referred_visits = serializers.IntegerField(min_value=0)
    partial = serializers.BooleanField()

    def get_fields(self):
        fields = super().get_fields()
        fields["from"] = fields.pop("from_date")
        return fields


class VisitComparisonSerializer(serializers.Serializer):
    current = serializers.IntegerField(min_value=0)
    previous = serializers.IntegerField(min_value=0)


class VisitSeriesSerializer(serializers.Serializer):
    granularity = serializers.ChoiceField(choices=("day", "week", "month"))
    includes_today = serializers.BooleanField()
    series = VisitBucketSerializer(many=True)
    comparison = VisitComparisonSerializer(allow_null=True)


def preceding_period(period):
    duration = (period.end - period.start).days + 1
    if period.start.toordinal() <= duration:
        return None
    return AnalyticsPeriod(period.start - timedelta(days=duration), period.start - DAY)


def daily_visit_rows(visits, period, previous):
    # Embedded in the authorized report query so totals, rank and series
    # share the same PostgreSQL statement snapshot.
    window = AnalyticsPeriod((previous or period).start, period.end)
    return (
        visits.filter(**window.datetime_filters())
        .annotate(day=TruncDate("created_at", tzinfo=ANALYTICS_TIMEZONE))
        .values("day")
        .annotate(
            direct_visits=Count("pk", filter=Q(collaborator_id__isnull=True)),
            referred_visits=Count("pk", filter=Q(collaborator_id__isnull=False)),
        )
        .annotate(row=JSONObject(day="day", direct_visits="direct_visits", referred_visits="referred_visits"))
        .order_by()
        .values("row")
    )


def _bucket(day, granularity):
    if granularity == "week":
        start = day - timedelta(days=day.weekday())
        return start, start + timedelta(days=min(6, (date.max - start).days))
    if granularity == "month":
        start = day.replace(day=1)
        if day.year == date.max.year and day.month == 12:
            return start, date.max
        next_month = (start.replace(day=28) + timedelta(days=4)).replace(day=1)
        return start, next_month - DAY
    return day, day


def visit_series(rows, period, previous, today):
    duration = (period.end - period.start).days + 1
    granularity = "day" if duration <= 30 else "week" if duration <= 90 else "month"
    includes_today = period.start <= today <= period.end
    comparable = previous is not None and period.start < today
    current_days = min(duration, (today - period.start).days)
    current = prior = 0
    counts = defaultdict(lambda: [0, 0])
    for row in rows:
        day = date.fromisoformat(row["day"])
        direct, referred = row["direct_visits"], row["referred_visits"]
        if day < period.start:
            if comparable and (day - previous.start).days < current_days:
                prior += direct + referred
            continue
        if comparable and day < today:
            current += direct + referred
        start, _ = _bucket(day, granularity)
        counts[start][0] += direct
        counts[start][1] += referred

    series = []
    day = period.start
    while True:
        start, natural_end = _bucket(day, granularity)
        end = min(natural_end, period.end)
        direct, referred = counts[start]
        series.append({
            "from": day.isoformat(),
            "to": end.isoformat(),
            "direct_visits": direct,
            "referred_visits": referred,
            "partial": day != start or end != natural_end or day <= today <= end,
        })
        if end == period.end:
            break
        day = end + DAY
    return {
        "granularity": granularity,
        "includes_today": includes_today,
        "series": series,
        "comparison": {"current": current, "previous": prior} if comparable else None,
    }
