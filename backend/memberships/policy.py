from django.db.models import Exists, OuterRef, Q
from django.utils import timezone

from providers.models import Provider

from .models import NetworkEnrollmentPeriod, NetworkPolicy, NetworkTermsAcceptance


def network_eligible_providers(queryset, *, date=None, require_enrollment=False):
    date = date or timezone.localdate()
    active = NetworkEnrollmentPeriod.objects.filter(
        provider_id=OuterRef("pk"), starts_on__lte=date, ends_on__gt=date,
    )
    accepted = NetworkTermsAcceptance.objects.filter(
        provider_id=OuterRef("pk"), terms__networkpolicy__singleton=1,
        terms__published_at__isnull=False,
    )
    eligible = Q(Exists(active), Exists(accepted))
    if not require_enrollment:
        eligible |= Q(~Exists(NetworkPolicy.objects.filter(singleton=1, enforced=True)))
    return queryset.filter(eligible)


def effective_network_enrollment(provider_id, *, date=None):
    return network_eligible_providers(Provider.objects.filter(pk=provider_id), date=date).exists()
