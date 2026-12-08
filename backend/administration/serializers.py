from collections.abc import Mapping

from rest_framework import serializers

from credits.models import MAX_CREDITS, CreditMilestone, CreditPolicy, MilestoneJob
from providers.models import CatalogConfig
from shop.models import ShopSettings

from .concurrency import resource_version
from .models import AdminAudit, SiteSettings
from .validators import validate_plain_text


class StrictSerializer(serializers.Serializer):
    def to_internal_value(self, data):
        if not isinstance(data, Mapping) or set(data) - set(self.fields) or any(
            field in data for field, definition in self.fields.items() if definition.read_only
        ):
            raise serializers.ValidationError({"non_field_errors": ["Campos no permitidos."]})
        return super().to_internal_value(data)


class StrictModelSerializer(StrictSerializer, serializers.ModelSerializer):
    pass


class PublicSiteSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = SiteSettings
        fields = ("site_name", "home_title", "home_description", "footer_text", "contact_email", "whatsapp_url", "instagram_url")


class VersionedSettingsSerializer(StrictModelSerializer):
    version = serializers.CharField(required=False, max_length=64)

    def to_representation(self, instance):
        # version is a request precondition and a computed response field.
        instance.version = resource_version(instance)
        return super().to_representation(instance)


class GeneralSettingsSerializer(VersionedSettingsSerializer):
    class Meta(PublicSiteSettingsSerializer.Meta):
        fields = (*PublicSiteSettingsSerializer.Meta.fields, "version")


class CatalogSettingsSerializer(VersionedSettingsSerializer):
    network_title = serializers.CharField(max_length=100, validators=[validate_plain_text])
    network_page_size = serializers.IntegerField(min_value=10, max_value=15)
    network_interval_seconds = serializers.IntegerField(min_value=8, max_value=60)

    class Meta:
        model = CatalogConfig
        fields = ("enabled", "network_title", "network_layout", "network_theme", "network_background", "network_page_size", "network_interval_seconds", "version")


class CreditIntegerField(serializers.IntegerField):
    def to_internal_value(self, data):
        if type(data) is not int:
            self.fail("invalid")
        return super().to_internal_value(data)


class MilestoneRuleSerializer(StrictSerializer):
    visits = CreditIntegerField(min_value=1, max_value=1000)
    credits = CreditIntegerField(min_value=1, max_value=MAX_CREDITS)


class MilestoneJobSerializer(serializers.ModelSerializer):
    class Meta:
        model = MilestoneJob
        fields = ("id", "status", "processed", "grants", "credits")


class CreditSettingsSerializer(VersionedSettingsSerializer):
    base_reward = CreditIntegerField(min_value=0, max_value=MAX_CREDITS)
    target_visits = CreditIntegerField(min_value=1, max_value=1000)
    milestones = MilestoneRuleSerializer(many=True, max_length=1000)
    job = MilestoneJobSerializer(read_only=True, allow_null=True)

    def to_representation(self, instance):
        instance.milestones = list(CreditMilestone.objects.filter(active=True).values("visits", "credits"))
        instance.job = MilestoneJob.objects.filter(revision=instance.revision).first()
        return super().to_representation(instance)

    def validate(self, attrs):
        target = attrs.get("target_visits", self.instance.target_visits)
        rows = attrs.get("milestones")
        if rows is None:
            rows = list(CreditMilestone.objects.filter(active=True).values("visits", "credits"))
        seen = set()
        errors = {}
        for index, row in enumerate(rows):
            if set(row) != {"visits", "credits"}:
                errors[index] = "Ingresá las visitas y los créditos del hito."
            elif row["visits"] > target:
                errors[index] = "Las visitas del hito superan la meta."
            elif row["visits"] in seen:
                errors[index] = "Ya hay un hito con esa cantidad de visitas."
            else:
                seen.add(row["visits"])
        if errors:
            raise serializers.ValidationError({"milestones": errors})
        if "milestones" in attrs:
            attrs["milestones"] = sorted(rows, key=lambda row: row["visits"])
        return attrs

    class Meta:
        model = CreditPolicy
        fields = ("base_reward", "target_visits", "version", "milestones", "job")


class ShopSettingsSerializer(VersionedSettingsSerializer):
    payment_provider = serializers.CharField(read_only=True)
    pickup_name = serializers.CharField(max_length=160, allow_blank=True, validators=[validate_plain_text])
    pickup_address = serializers.CharField(max_length=300, allow_blank=True, validators=[validate_plain_text])
    pickup_hours = serializers.CharField(max_length=300, allow_blank=True, validators=[validate_plain_text])

    class Meta:
        model = ShopSettings
        fields = ("pickup_name", "pickup_address", "pickup_hours", "pickup_enabled", "low_stock_threshold", "payment_provider", "version")

    def to_representation(self, instance):
        from django.conf import settings
        instance.payment_provider = settings.SHOP_PAYMENT_PROVIDER
        return super().to_representation(instance)

    def validate(self, attrs):
        enabled = attrs.get("pickup_enabled", self.instance.pickup_enabled)
        if enabled and not all(attrs.get(name, getattr(self.instance, name)).strip()
                               for name in ("pickup_name", "pickup_address", "pickup_hours")):
            raise serializers.ValidationError({"pickup_enabled": "Completá punto, dirección y horarios para habilitar el retiro."})
        return attrs


class AdminAuditSerializer(serializers.ModelSerializer):
    actor_email = serializers.EmailField(source="actor.email", read_only=True)
    source = serializers.ChoiceField(choices=("admin", "order"), read_only=True, default="admin")

    class Meta:
        model = AdminAudit
        fields = ("id", "source", "actor_email", "action", "resource", "object_id", "changed_fields", "reason", "created_at")
