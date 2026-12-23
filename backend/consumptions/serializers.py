from rest_framework import serializers

from accounts.serializers import StrictSerializer
from credits.serializers import ConsumptionOptionSerializer

from .models import ContactChannel


class ContactRequestSerializer(serializers.Serializer):
    folder_id = serializers.UUIDField()
    benefit_id = serializers.UUIDField()
    channel = serializers.ChoiceField(choices=ContactChannel.choices)
    contact_version = serializers.RegexField(r"\A[0-9a-f]{64}\Z", trim_whitespace=False)

    def to_internal_value(self, data):
        if hasattr(data, "keys") and set(data) - set(self.fields):
            raise serializers.ValidationError({"non_field_errors": ["La solicitud contiene campos desconocidos."]})
        return super().to_internal_value(data)


class ContactResponseSerializer(serializers.Serializer):
    recorded = serializers.BooleanField()
    contact_event_id = serializers.UUIDField()


class VisitRequestSerializer(StrictSerializer):
    qr_token = serializers.CharField(max_length=1000, trim_whitespace=False, write_only=True)
    pin = serializers.RegexField(r"^[0-9]{6,12}$", write_only=True)
    folder_id = serializers.UUIDField(required=False)
    benefit_id = serializers.UUIDField(required=False)
    case_id = serializers.UUIDField(required=False)


class VisitResponseSerializer(serializers.Serializer):
    verification_id = serializers.UUIDField()
    case_id = serializers.UUIDField(allow_null=True)
    provider_id = serializers.UUIDField()
    collaborator_id = serializers.UUIDField(allow_null=True)
    award = serializers.IntegerField()
    balance = serializers.IntegerField()
    created_at = serializers.DateTimeField()
    repeat_visit = serializers.BooleanField()


class VisitCaseSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    benefit_id = serializers.UUIDField()
    created_at = serializers.DateTimeField()


class VisitOptionsSerializer(serializers.Serializer):
    benefits = ConsumptionOptionSerializer(many=True)
    cases = VisitCaseSerializer(many=True)


class VisitAnnulSerializer(StrictSerializer):
    reason = serializers.CharField(max_length=500)
    version = serializers.RegexField(r"\A[0-9a-f]{64}\Z")

class VisitAdminSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    version = serializers.CharField()
    state = serializers.CharField()
    repeat_visit = serializers.BooleanField()
    created_at = serializers.DateTimeField()
    annulled_at = serializers.DateTimeField(allow_null=True)


class VisitAnnulResponseSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    state = serializers.CharField()
    adjustment_id = serializers.CharField(allow_null=True)


class VisitConflictResponseSerializer(serializers.Serializer):
    detail = serializers.CharField(required=False)
    commercial_mode = serializers.CharField(required=False)
    case_id = serializers.CharField(required=False)
