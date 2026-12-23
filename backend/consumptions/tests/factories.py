from django.db import transaction

from consumptions.services import record_legacy_case
from consumptions.visits import record_legacy_verification
from credits.models import Consumption


@transaction.atomic
def legacy_credit(**kwargs):
    credit = Consumption.objects.create(**kwargs)
    record_legacy_case(credit)
    record_legacy_verification(credit)
    return credit
