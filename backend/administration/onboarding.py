from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_field
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import AuthSession, User
from credits.services import Conflict
from providers.models import Provider, ProviderMembership
from referrals.models import CollaboratorProfile

from .commands import CommandResult, record_audit, run_command
from .operations import VersionAction
from .permissions import IsProgramAdmin
from .resource_versions import require_admin_resource_version

DESTINATION_ROLES = (User.Role.PROVIDER, User.Role.COLLABORATOR)


@extend_schema_field({"type": "string", "enum": list(DESTINATION_ROLES)}, component_name="AdminOnboardingRole")
class OnboardingRoleField(serializers.ChoiceField):
    pass


class OnboardClientRequest(VersionAction):
    role = OnboardingRoleField(choices=DESTINATION_ROLES)
    provider_id = serializers.UUIDField(required=False)
    provider_version = serializers.CharField(required=False, min_length=64, max_length=64)

    def validate(self, attrs):
        has_provider = "provider_id" in attrs
        has_version = "provider_version" in attrs
        if attrs["role"] == User.Role.PROVIDER:
            if not (has_provider and has_version):
                raise serializers.ValidationError({"provider_id": "Elegí un negocio y cargá su ficha vigente."})
        elif has_provider or has_version:
            raise serializers.ValidationError({"provider_id": "El Colaborador recibe una carpeta propia."})
        return attrs


class OnboardClientResult(serializers.Serializer):
    user_id = serializers.IntegerField()
    role = OnboardingRoleField(choices=DESTINATION_ROLES)
    provider_id = serializers.UUIDField(allow_null=True)
    collaborator_id = serializers.UUIDField(allow_null=True)


class OnboardClientView(APIView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(
        request=OnboardClientRequest,
        responses={200: OnboardClientResult},
        parameters=[OpenApiParameter("Idempotency-Key", str, OpenApiParameter.HEADER, required=True)],
    )
    def post(self, request, pk):
        serializer = OnboardClientRequest(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        result = run_command(
            request.user, "users.onboard", request.headers.get("Idempotency-Key"),
            {"user_id": pk, **serializer.data},
            lambda: onboard_client(request.user, pk, data),
        )
        return Response(result.data, status=result.status_code)


def onboard_client(actor, user_id, data):
    user = get_object_or_404(User.objects.select_for_update(), pk=user_id)
    require_admin_resource_version(user, data["version"])
    if user.role != User.Role.TOURIST or not user.is_active or user.is_staff or user.is_superuser:
        raise Conflict("Solo se puede incorporar una cuenta de Cliente activa.")

    if (ProviderMembership.objects.filter(user=user).exists()
            or CollaboratorProfile.objects.filter(user=user).exists()):
        raise Conflict("La cuenta ya tiene una relación con un negocio o una carpeta. Revisá su ficha.")

    provider = None
    if data["role"] == User.Role.PROVIDER:
        provider = get_object_or_404(Provider.objects.select_for_update(), pk=data["provider_id"])
        require_admin_resource_version(provider, data["provider_version"])

    user.role = data["role"]
    user.save(update_fields=["role"])
    profile = None
    if provider is not None:
        ProviderMembership.objects.create(user=user, provider=provider)
    else:
        profile = CollaboratorProfile.objects.create(user=user, enabled=True)

    AuthSession.objects.filter(user=user, revoked_at__isnull=True).update(revoked_at=timezone.now())
    record_audit(
        actor, "users.onboard", "users", user.pk,
        ("role", "provider_memberships" if provider is not None else "collaborator_profile"),
        f"Prestador. Negocio {provider.pk}." if provider is not None else f"Colaborador. Carpeta {profile.pk}.",
    )
    return CommandResult({
        "user_id": user.pk,
        "role": user.role,
        "provider_id": str(provider.pk) if provider is not None else None,
        "collaborator_id": str(profile.pk) if profile is not None else None,
    })
