from decimal import Decimal

from rest_framework import serializers

from commissions.serializers import StrictCommandSerializer


class PlanWrite(StrictCommandSerializer):
    name = serializers.CharField(max_length=160)
    months = serializers.ChoiceField(choices=[1, 3, 6, 12])
    price = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    active = serializers.BooleanField(default=True)
    version = serializers.CharField(required=False)


class PeriodWrite(StrictCommandSerializer):
    plan_id = serializers.UUIDField()
    plan_version = serializers.CharField()
    version = serializers.CharField()
    starts_on = serializers.DateField()
    paid_on = serializers.DateField()
    reference = serializers.CharField(max_length=160)


class TermsWrite(StrictCommandSerializer):
    version = serializers.CharField(max_length=80)
    text = serializers.CharField(max_length=100000, trim_whitespace=False)

    def validate_text(self, value):
        if not value.strip():
            raise serializers.ValidationError("Ingresá las condiciones.")
        return value


class PolicyWrite(StrictCommandSerializer):
    version = serializers.CharField()
    terms_id = serializers.UUIDField(required=False)
    enforced = serializers.BooleanField(required=False)
    confirm_commission_commitment = serializers.BooleanField(required=False)
    confirm_exclusions = serializers.BooleanField(required=False)

    def validate(self, attrs):
        if "terms_id" in attrs and "enforced" in attrs:
            raise serializers.ValidationError("Publicá condiciones y cambiá el modo en comandos separados.")
        if "terms_id" not in attrs and "enforced" not in attrs:
            raise serializers.ValidationError("Elegí una versión o un modo.")
        if "terms_id" in attrs and not attrs.get("confirm_commission_commitment"):
            raise serializers.ValidationError("Confirmá el compromiso de pago en el texto a publicar.")
        if attrs.get("enforced") and not attrs.get("confirm_exclusions"):
            raise serializers.ValidationError("Confirmá la revisión de las exclusiones.")
        return attrs


class AcceptanceWrite(StrictCommandSerializer):
    terms_id = serializers.UUIDField()
    accepted = serializers.BooleanField()


class PlanRead(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    months = serializers.IntegerField()
    price = serializers.DecimalField(max_digits=12, decimal_places=2)
    active = serializers.BooleanField()
    version = serializers.CharField()


class PeriodRead(serializers.Serializer):
    id = serializers.UUIDField()
    plan_id = serializers.UUIDField()
    plan_name = serializers.CharField()
    months = serializers.IntegerField()
    price = serializers.DecimalField(max_digits=12, decimal_places=2)
    starts_on = serializers.DateField()
    ends_on = serializers.DateField()
    paid_on = serializers.DateField()
    reference = serializers.CharField()


class TermsRead(serializers.Serializer):
    id = serializers.UUIDField()
    version = serializers.CharField()
    text = serializers.CharField()
    published_at = serializers.DateTimeField(allow_null=True)


class EnrollmentRead(serializers.Serializer):
    provider_id = serializers.UUIDField()
    provider_name = serializers.CharField()
    version = serializers.CharField()
    enforced = serializers.BooleanField()
    eligible = serializers.BooleanField()
    terms = TermsRead(allow_null=True)
    accepted = serializers.BooleanField()
    current = PeriodRead(allow_null=True)
    next_expires_on = serializers.DateField(allow_null=True)
    renewal_starts_on = serializers.DateField(allow_null=True)
    periods = PeriodRead(many=True)


class ExcludedProvider(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class PolicyRead(serializers.Serializer):
    enforced = serializers.BooleanField()
    terms = TermsRead(allow_null=True)
    target_terms = TermsRead(allow_null=True)
    excluded = ExcludedProvider(many=True)
    published_providers = ExcludedProvider(many=True)
    version = serializers.CharField()


class PlansRead(serializers.Serializer):
    results = PlanRead(many=True)


class TermsListRead(serializers.Serializer):
    results = TermsRead(many=True)


class AcceptanceRead(serializers.Serializer):
    terms_id = serializers.UUIDField()
    accepted_at = serializers.DateTimeField()
