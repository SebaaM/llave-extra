"""Milestone accounting. All mutations run under the E4 User and Wallet locks."""

from django.db.models import Q

from .models import (
    AdjustmentCase,
    Consumption,
    CreditMilestone,
    MilestoneAccount,
    MilestonePosting,
    WalletEntry,
)
from .services import _entry


def valid_visits(tourist_id):
    return Consumption.objects.filter(tourist_id=tourist_id, state=Consumption.State.VALID).count()


def progress(tourist_id, total):
    accounts = {item.milestone_id: item for item in MilestoneAccount.objects.filter(
        tourist_id=tourist_id, amount__gt=0,
    )}
    result = []
    for rule in CreditMilestone.objects.filter(Q(active=True) | Q(pk__in=[
        visits for visits, account in accounts.items() if account.review_id
    ])):
        account = accounts.get(rule.pk)
        if account:
            status = "review" if account.review_id else "awarded"
        else:
            status = "pending" if total >= rule.visits else "upcoming"
        result.append({"visits": rule.visits, "credits": account.amount if account else rule.credits,
                       "status": status})
    return result


def _post(wallet, account, cycle, delta, adjustment=None):
    if not delta:
        return
    action = "earn" if delta > 0 else "reversal"
    entry = _entry(wallet, WalletEntry.Kind.EARN if delta > 0 else WalletEntry.Kind.REVERSAL,
                   delta, f"milestone:{account.pk}:{cycle}:{action}")
    MilestonePosting.objects.create(account=account, cycle=cycle, reversal=delta < 0,
                                    entry=entry, adjustment=adjustment)


def grant_eligible(wallet, total):
    """Inline awards and backfills share the same locked calculation and references."""
    rules = list(CreditMilestone.objects.filter(active=True, visits__lte=total))
    if not rules:
        return 0, 0
    accounts = {account.milestone_id: account for account in MilestoneAccount.objects.filter(
        tourist_id=wallet.tourist_id,
    ).select_related("review")}
    grants = credits = 0
    for rule in rules:
        account = accounts.get(rule.pk)
        if account is None:
            account = MilestoneAccount.objects.create(tourist_id=wallet.tourist_id, milestone=rule)
        if account.review_id:
            if not account.review.pending_bonus:
                account.review.pending_bonus = rule.credits
                account.review.save(update_fields=["pending_bonus"])
        elif not account.amount:
            account.cycle += 1
            account.amount = rule.credits
            _post(wallet, account, account.cycle, account.amount)
            account.save(update_fields=["cycle", "amount"])
            grants += 1
            credits += account.amount
    return grants, credits


def reverse_visit(wallet, consumption):
    # Annulment lowers the total by exactly one. Even retired thresholds can be crossed.
    crossed = valid_visits(wallet.tourist_id) + 1
    account = MilestoneAccount.objects.filter(
        tourist_id=wallet.tourist_id, milestone_id=crossed, amount__gt=0,
    ).select_related("review").first()
    if account and account.review_id:
        # A further annulment can cancel a requalification before it is settled.
        if account.review.pending_bonus:
            account.review.pending_bonus = 0
            account.review.save(update_fields=["pending_bonus"])
        account = None
    bonus = account.amount if account else 0
    shortfall = consumption.award + bonus - wallet.balance
    if shortfall > 0:
        case = AdjustmentCase.objects.create(consumption=consumption, shortfall=shortfall,
                                             bonus_amount=bonus)
        if account:
            account.review = case
            account.save(update_fields=["review"])
        wallet.redemptions_frozen = True
        wallet.save(update_fields=["redemptions_frozen"])
        return case
    _entry(wallet, WalletEntry.Kind.REVERSAL, -consumption.award, f"consumption:{consumption.pk}:reversal")
    if account:
        _post(wallet, account, account.cycle, -account.amount)
        account.amount = 0
        account.save(update_fields=["amount"])
    return None


def adjustment_entitlement(case, account):
    if case.pending_bonus or account is None:
        return case.pending_bonus
    # A published reactivation can qualify before the backfill reaches this account.
    if account.milestone.active and valid_visits(account.tourist_id) >= account.milestone_id:
        return account.milestone.credits
    return 0


def settle_bonus(wallet, case, account):
    """Apply the new entitlement before debiting the old cycle, preserving both entries."""
    if case.pending_bonus:
        _post(wallet, account, account.cycle + 1, case.pending_bonus, case)


def close_bonus(wallet, account, case):
    _post(wallet, account, account.cycle, -min(case.bonus_amount, wallet.balance), case)
    account.review = None
    account.amount = case.pending_bonus
    if case.pending_bonus:
        account.cycle += 1
    account.save(update_fields=["review", "amount", "cycle"])
