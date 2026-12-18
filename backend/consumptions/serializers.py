from rest_framework import serializers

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
