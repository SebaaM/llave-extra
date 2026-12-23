from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework import permissions, serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.views import APIView

from accounts.security import rate_limit
from accounts.views import client_origin, private_response
from administration.concurrency import resource_version
from administration.permissions import IsProgramAdmin
from credits.serializers import ConsumptionOptionsRequestSerializer
from credits.services import parse_provider_qr
from credits.views import ConsumptionOptionsView

from .models import VisitVerification
from .serializers import (
    ContactRequestSerializer,
    ContactResponseSerializer,
    VisitAdminSerializer,
    VisitAnnulResponseSerializer,
    VisitAnnulSerializer,
    VisitConflictResponseSerializer,
    VisitOptionsSerializer,
    VisitRequestSerializer,
    VisitResponseSerializer,
)
from .services import record_contact
from .visits import annul_verification, cases_for, verify_visit


class ContactView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        request=ContactRequestSerializer,
        responses={
            201: ContactResponseSerializer,
            400: OpenApiResponse(description="Datos o beneficio inválidos"),
            403: OpenApiResponse(description="Cliente o carpeta no habilitados"),
            409: OpenApiResponse(description="Contacto cambiado, circuito cerrado o clave reutilizada"),
        },
        parameters=[OpenApiParameter("Idempotency-Key", str, OpenApiParameter.HEADER, required=True)],
    )
    def post(self, request):
        serializer = ContactRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = record_contact(request.user, **serializer.validated_data, key=request.headers.get("Idempotency-Key", ""))
        return private_response(result, 201)


class VisitVerifyView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        request=VisitRequestSerializer,
        responses={
            201: VisitResponseSerializer,
            400: OpenApiResponse(description="QR, PIN, clave o referencia inválidos"),
            401: OpenApiResponse(description="Sesión requerida"),
            403: OpenApiResponse(description="Cliente, email, carpeta o prestador no habilitados"),
            409: OpenApiResponse(response=VisitConflictResponseSerializer,
                                 description="Modo incompatible (commercial_mode), clave reutilizada o ficha ya verificada (case_id)"),
            429: OpenApiResponse(description="Control de intentos excedido o no disponible"),
        },
        parameters=[OpenApiParameter("Idempotency-Key", str, OpenApiParameter.HEADER, required=True)],
    )
    def post(self, request):
        serializer = VisitRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result, code = verify_visit(request.user, **serializer.validated_data,
                                    key=request.headers.get("Idempotency-Key", ""), origin=client_origin(request))
        return private_response(result, code)


class VisitOptionsView(ConsumptionOptionsView):
    @extend_schema(
        request=ConsumptionOptionsRequestSerializer,
        responses={
            200: VisitOptionsSerializer,
            400: OpenApiResponse(description="QR o datos inválidos"),
            401: OpenApiResponse(description="Sesión requerida"),
            403: OpenApiResponse(description="Cliente, email, carpeta o prestador no habilitados"),
            429: OpenApiResponse(description="Control de intentos excedido o no disponible"),
        },
    )
    def post(self, request):
        if not request.user.email_verified:
            raise PermissionDenied("Verificá tu email antes de acreditar")
        response = super().post(request)
        provider_id, _ = parse_provider_qr(request.data["qr_token"])
        data = dict(response.data)
        data["cases"] = list(cases_for(request.user, provider_id, request.data["folder_id"],
                                      [item["id"] for item in data["benefits"]]).order_by("-created_at", "-pk")
                             .values("id", "benefit_id", "created_at"))
        return private_response(data)


class VisitAnnulView(APIView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(responses={
        200: VisitAdminSerializer,
        401: OpenApiResponse(description="Sesión requerida"),
        403: OpenApiResponse(description="Administrador no habilitado"),
        404: OpenApiResponse(description="Verificación inexistente"),
    })
    def get(self, request, verification_id):
        item = get_object_or_404(VisitVerification, pk=verification_id)
        return private_response({"id": str(item.pk), "version": resource_version(item),
                                 "state": "ANNULLED" if item.annulled_at else "VALID",
                                 "repeat_visit": item.repeat_visit, "created_at": item.created_at, "annulled_at": item.annulled_at})

    @extend_schema(
        request=VisitAnnulSerializer,
        responses={
            200: VisitAnnulResponseSerializer,
            400: OpenApiResponse(description="Motivo, versión o clave inválidos"),
            401: OpenApiResponse(description="Sesión requerida"),
            403: OpenApiResponse(description="Administrador no habilitado"),
            404: OpenApiResponse(description="Verificación inexistente"),
            409: OpenApiResponse(description="Versión desactualizada, clave reutilizada o visita anulada"),
        },
        parameters=[OpenApiParameter("Idempotency-Key", str, OpenApiParameter.HEADER, required=True)],
    )
    def post(self, request, verification_id):
        serializer = VisitAnnulSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        get_object_or_404(VisitVerification, pk=verification_id)
        result = annul_verification(verification_id, request.user, key=request.headers.get("Idempotency-Key", ""),
                                    **serializer.validated_data)
        return private_response(result.data, result.status_code)


class CommercialModeSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=("LEGACY", "ACTIVE", "PAUSED"))
    version = serializers.CharField(max_length=64)


class CommercialModeTransitionSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=("ACTIVE", "PAUSED"))
    version = serializers.CharField(max_length=64)
    reason = serializers.CharField(max_length=500)


class CommercialModeView(APIView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(responses=CommercialModeSerializer)
    def get(self, request):
        from .mode import mode_data
        return private_response(mode_data())

    @extend_schema(request=CommercialModeTransitionSerializer, responses=CommercialModeSerializer,
                   parameters=[OpenApiParameter("Idempotency-Key", str, OpenApiParameter.HEADER, required=True)])
    def post(self, request):
        from .mode import transition_mode
        serializer = CommercialModeTransitionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = transition_mode(request.user, key=request.headers.get("Idempotency-Key"), **serializer.validated_data)
        return private_response(result.data, result.status_code)


class BenefitViewEventSerializer(serializers.Serializer):
    event_key = serializers.UUIDField()
    benefit_id = serializers.UUIDField()
    folder_id = serializers.UUIDField(required=False)


class ProviderScanEventSerializer(serializers.Serializer):
    event_key = serializers.UUIDField()
    qr_token = serializers.CharField(max_length=4096, write_only=True)
    folder_id = serializers.UUIDField(required=False)


class BenefitViewEventView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(request=BenefitViewEventSerializer, responses={204: None})
    def post(self, request):
        from .activity import record_view
        serializer = BenefitViewEventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        rate_limit("activity_view", f"origin:{client_origin(request)}")
        if request.user.is_authenticated:
            rate_limit("activity_view", f"account:{request.user.pk}")
        record_view(request.user, data["event_key"], data["benefit_id"], data.get("folder_id"))
        return private_response(None, 204)


class ProviderScanEventView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(request=ProviderScanEventSerializer, responses={204: None})
    def post(self, request):
        from .activity import record_scan
        serializer = ProviderScanEventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        rate_limit("activity_scan", f"origin:{client_origin(request)}")
        rate_limit("activity_scan", f"account:{request.user.pk}")
        record_scan(request.user, data["event_key"], data["qr_token"], data.get("folder_id"))
        return private_response(None, 204)
