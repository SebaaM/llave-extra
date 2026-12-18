from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework import permissions
from rest_framework.views import APIView

from accounts.views import private_response

from .serializers import ContactRequestSerializer, ContactResponseSerializer
from .services import record_contact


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
