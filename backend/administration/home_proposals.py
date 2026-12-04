from django.db.models import Exists, OuterRef
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from providers.catalog import catalog_benefits
from providers.models import Benefit
from shop.services import require_admin

from .commands import CommandResult, record_audit, run_command
from .concurrency import require_version, resource_version
from .models import HomeProposalConfig
from .permissions import IsProgramAdmin
from .serializers import StrictSerializer

ACTION = "home-proposals.update"
RESOURCE = "home-proposals"
SLOTS = HomeProposalConfig.SLOTS


class HomeProposalSelectionSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    title = serializers.CharField()
    provider_name = serializers.CharField()
    eligible = serializers.BooleanField(help_text="Publicación y vigencia; no incluye el interruptor del catálogo.")


class AdminHomeProposalsSerializer(serializers.Serializer):
    version = serializers.CharField(min_length=64, max_length=64)
    selections = HomeProposalSelectionSerializer(many=True, max_length=len(SLOTS))


class HomeProposalUpdateSerializer(StrictSerializer):
    version = serializers.RegexField(r"\A[0-9a-f]{64}\Z", trim_whitespace=False)
    benefit_ids = serializers.ListField(child=serializers.UUIDField(), max_length=len(SLOTS))

    def validate_benefit_ids(self, ids):
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError("No se puede repetir un beneficio.")
        return ids


def configuration_payload():
    # Read names, selection order and eligibility from the same snapshot.
    config = HomeProposalConfig.objects.select_related(
        *(f"{slot}__provider" for slot in SLOTS),
    ).annotate(**{
        f"{slot}_eligible": Exists(catalog_benefits().filter(pk=OuterRef(f"{slot}_id")))
        for slot in SLOTS
    }).filter(pk=1).first() or HomeProposalConfig()
    return {
        "version": resource_version(config),
        "selections": [
            {
                "id": str(benefit.pk),
                "title": benefit.title,
                "provider_name": benefit.provider.name,
                "eligible": getattr(config, f"{slot}_eligible"),
            }
            for slot in SLOTS
            if (benefit := getattr(config, slot)) is not None
        ],
    }


def update_proposals(actor, version, ids):
    # Lock selected benefits in PK order before the config: provider-side
    # deletes can hold a benefit lock when Django clears the matching slot.
    existing = list(
        Benefit.objects.filter(pk__in=ids).order_by("pk")
        .select_for_update().values_list("pk", flat=True),
    )
    if len(existing) != len(ids):
        raise serializers.ValidationError({"benefit_ids": "Uno o más beneficios ya no existen."})

    config, _ = HomeProposalConfig.objects.select_for_update().get_or_create(pk=1)
    require_admin(actor)
    require_version(config, version)
    changed = []
    for slot, benefit_id in zip(SLOTS, [*ids, *([None] * (len(SLOTS) - len(ids)))], strict=True):
        id_field = f"{slot}_id"
        if getattr(config, id_field) != benefit_id:
            setattr(config, id_field, benefit_id)
            changed.append(slot)
    if changed:
        config.revision += 1
        config.save(update_fields=[*changed, "revision"])
        record_audit(actor, ACTION, RESOURCE, config.pk, changed)
    return CommandResult(configuration_payload())


class AdminHomeProposalsView(APIView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(operation_id="admin_home_proposals_retrieve", responses=AdminHomeProposalsSerializer)
    def get(self, request):
        return Response(configuration_payload())

    @extend_schema(
        operation_id="admin_home_proposals_update",
        request=HomeProposalUpdateSerializer,
        parameters=[OpenApiParameter("Idempotency-Key", str, OpenApiParameter.HEADER, required=True)],
        responses={
            200: AdminHomeProposalsSerializer,
            400: OpenApiResponse(description="Selección o clave inválida"),
            409: OpenApiResponse(description="Versión desactualizada o clave en conflicto"),
        },
    )
    def post(self, request):
        serializer = HomeProposalUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        version = serializer.validated_data["version"]
        ids = serializer.validated_data["benefit_ids"]
        result = run_command(
            request.user, ACTION, request.headers.get("Idempotency-Key"),
            {"version": version, "benefit_ids": [str(benefit_id) for benefit_id in ids]},
            lambda: update_proposals(request.user, version, ids),
        )
        return Response(result.data, status=result.status_code)
