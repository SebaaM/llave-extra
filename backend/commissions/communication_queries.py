from django.db.models import BigIntegerField, Count, Exists, IntegerField, OuterRef, Subquery, Value
from django.db.models.functions import Coalesce

from .models import CommissionMessage, CommissionMessageRead, CommissionMessageSeen


def unread_messages(commission_id, actor):
    last_seen = CommissionMessageRead.objects.filter(
        commission_id=OuterRef("commission_id"), user_id=actor.pk,
    ).values("last_message_id")
    seen = CommissionMessageSeen.objects.filter(message_id=OuterRef('pk'), user_id=actor.pk)
    return CommissionMessage.objects.filter(commission_id=commission_id).exclude(author_id=actor.pk).filter(~Exists(seen),
        pk__gt=Coalesce(Subquery(last_seen), Value(0), output_field=BigIntegerField()),
    )


def unread_commission_messages(queryset, actor):
    # The cursor subquery is correlated to the commission of each message, not the outer list.
    totals = unread_messages(OuterRef("pk"), actor).values("commission_id").annotate(
        count=Count("pk"),
    ).values("count")
    return queryset.annotate(unread_count=Coalesce(Subquery(totals, output_field=IntegerField()), Value(0)))
