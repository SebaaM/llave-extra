from django.db.models import Case, Value, When
from drf_spectacular.utils import OpenApiResponse, extend_schema, inline_serializer
from rest_framework import permissions
from rest_framework.response import Response
from rest_framework.views import APIView

from administration.models import HomeProposalConfig

from .catalog import catalog_benefits
from .catalog_serializers import PublicBenefitSerializer
from .catalog_views import require_catalog

SLOTS = HomeProposalConfig.SLOTS
PROPOSAL_TIE_BREAK = ("provider__name", "title", "pk")


def public_home_proposals():
    slot_ids = HomeProposalConfig.objects.filter(pk=1).values_list(
        *(f"{slot}_id" for slot in SLOTS),
    ).first() or ()
    manual_ids = [benefit_id for benefit_id in slot_ids if benefit_id is not None]
    candidates = catalog_benefits()
    manual = candidates.in_bulk(manual_ids)
    results = [manual[benefit_id] for benefit_id in manual_ids if benefit_id in manual]
    selected_ids = {benefit.pk for benefit in results}
    provider_ids = {benefit.provider_id for benefit in results}

    # Re-rank each open slot so the provider chosen for this slot affects
    # the next one. Each refill inspects one result; no full catalog is loaded.
    while len(results) < len(SLOTS):
        ordering = ("featured", *PROPOSAL_TIE_BREAK)
        if provider_ids:
            priority = Case(When(provider_id__in=provider_ids, then=Value(1)), default=Value(0))
            ordering = (priority, *ordering)
        choice = candidates.exclude(pk__in=selected_ids).order_by(*ordering).first()
        if choice is None:
            break
        results.append(choice)
        selected_ids.add(choice.pk)
        provider_ids.add(choice.provider_id)
    return results


class CatalogHomeProposalsView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        operation_id="catalog_home_proposals_list",
        description="Hasta tres propuestas públicas, con selección editorial y complemento automático.",
        responses={
            200: inline_serializer(
                "PublicHomeProposals",
                fields={"results": PublicBenefitSerializer(many=True, max_length=len(SLOTS))},
            ),
            404: OpenApiResponse(description="Catálogo público deshabilitado"),
        },
    )
    def get(self, request):
        require_catalog()
        return Response({"results": PublicBenefitSerializer(public_home_proposals(), many=True).data})
