from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from analytics.provenance import exclude_activity_demo_tourists
from consumptions.models import VisitVerification
from referrals.models import CollaboratorProfile, FolderAccess

from .permissions import IsProgramAdmin


class CollaboratorSummarySerializer(serializers.Serializer):
    collaborator_id = serializers.UUIDField()
    linked_clients = serializers.IntegerField(help_text="Clientes históricos distintos; independiente de las visitas y de E6.1.")
    valid_attributed_consumptions = serializers.IntegerField(help_text="Verificaciones presenciales válidas, incluidas repetidas sin acreditación; excluye DEMO y anuladas.")


class CollaboratorSummaryView(APIView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(responses={200: CollaboratorSummarySerializer})
    def get(self, request, pk):
        profile = get_object_or_404(CollaboratorProfile, pk=pk)
        # Conteos separados evitan multiplicar vínculos por consumos y conservan historia.
        return Response({
            "collaborator_id": str(profile.pk),
            "linked_clients": FolderAccess.objects.filter(collaborator=profile).values("tourist_id").distinct().count(),
            "valid_attributed_consumptions": exclude_activity_demo_tourists(VisitVerification.objects.filter(
                collaborator=profile, annulled_at__isnull=True, demo=False, provider__demo=False,
            )).count(),
        })
