"""Durable milestone backfills with one transaction per customer and checkpoint."""

from django.db import transaction

from accounts.models import User

from .milestones import grant_eligible, valid_visits
from .models import CreditPolicy, MilestoneJob
from .services import _wallet_locked


def _advance(job):
    customer = User.objects.select_for_update().filter(
        role=User.Role.TOURIST, pk__gt=job.last_user, pk__lte=job.through_user,
    ).order_by("pk").first()
    if customer is None:
        job.status = MilestoneJob.Status.COMPLETED
    else:
        # Never apply a retired rule from an older job. Each new revision scans afresh.
        policy = CreditPolicy.objects.select_for_update().get(pk=1)
        if job.revision != policy.revision:
            job.status = MilestoneJob.Status.COMPLETED
        else:
            total = valid_visits(customer.pk)
            if total:
                grants, credits = grant_eligible(_wallet_locked(customer.pk), total)
                job.grants += grants
                job.credits += credits
            job.last_user = customer.pk
            job.processed += 1
    job.save(update_fields=["last_user", "processed", "grants", "credits", "status"])


def process_batch(batch_size=100):
    for _ in range(batch_size):
        with transaction.atomic():
            job = MilestoneJob.objects.select_for_update(skip_locked=True).filter(
                status=MilestoneJob.Status.PENDING,
            ).order_by("pk").first()
            if job is None:
                return False
            try:
                with transaction.atomic():
                    _advance(job)
            except Exception as exc:
                # A failed customer has no effects. Retain the last committed cursor.
                MilestoneJob.objects.filter(pk=job.pk).update(status=MilestoneJob.Status.FAILED)
                error = exc
            else:
                error = None
        if error is not None:
            raise error
    return True
