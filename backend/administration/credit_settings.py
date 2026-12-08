import json

from django.db import connection, transaction
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from credits.models import Consumption, CreditMilestone, CreditPolicy, MilestoneJob
from credits.services import Conflict
from shop.services import require_admin

from .commands import CommandResult, record_audit, run_command
from .concurrency import require_version
from .permissions import IsProgramAdmin
from .serializers import CreditSettingsSerializer, StrictSerializer
from .views import validate_model

KEY = OpenApiParameter("Idempotency-Key", str, OpenApiParameter.HEADER, required=True)


class CreditEstimateSerializer(serializers.Serializer):
    customers = serializers.IntegerField()
    credits = serializers.IntegerField()


class CreditRetrySerializer(StrictSerializer):
    version = serializers.CharField(max_length=64)
    job_id = serializers.IntegerField(min_value=1)


def validate_draft(policy, data):
    if not isinstance(data, dict):
        raise ValidationError("Se requiere un objeto JSON.")
    require_version(policy, data.get("version"))
    serializer = CreditSettingsSerializer(policy, data=data, partial=True)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


def estimate(rows):
    # Include ungranted rewards and new entitlements deferred by an open review.
    with connection.cursor() as cursor:
        cursor.execute("""
            WITH totals AS (
                SELECT c.tourist_id, COUNT(*) AS visits
                FROM credits_consumption c JOIN accounts_user u ON u.id = c.tourist_id
                WHERE c.state = %s AND u.role = %s
                GROUP BY c.tourist_id
            )
            SELECT COUNT(DISTINCT t.tourist_id), COALESCE(SUM(r.credits), 0)
              FROM totals t
              JOIN jsonb_to_recordset(%s::jsonb) AS r(visits integer, credits integer)
                ON r.visits <= t.visits
              LEFT JOIN credits_milestoneaccount a
                ON a.tourist_id = t.tourist_id AND a.milestone_id = r.visits
              LEFT JOIN credits_adjustmentcase c ON c.id = a.review_id
             WHERE COALESCE(a.amount, 0) = 0 OR c.pending_bonus = 0
        """, [Consumption.State.VALID, User.Role.TOURIST, json.dumps(rows)])
        customers, credits = cursor.fetchone()
    return {"customers": customers, "credits": credits}


class CreditEstimateView(APIView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(request=CreditSettingsSerializer, responses=CreditEstimateSerializer)
    def post(self, request):
        policy = CreditPolicy.objects.filter(pk=1).first() or CreditPolicy()
        data = validate_draft(policy, request.data)
        if "milestones" not in data:
            raise ValidationError({"milestones": "Incluí los hitos para estimar el impacto."})
        return Response(estimate(data["milestones"]))


def publish(actor, payload):
    CreditPolicy.objects.get_or_create(singleton=1)
    policy = CreditPolicy.objects.select_for_update().get(pk=1)
    require_admin(actor)
    data = validate_draft(policy, payload)
    changed = []
    for field in ("base_reward", "target_visits"):
        if field in data and data[field] != getattr(policy, field):
            setattr(policy, field, data[field])
            changed.append(field)
    rows = data.get("milestones")
    if rows is not None:
        previous = list(CreditMilestone.objects.filter(active=True).values("visits", "credits"))
        if rows != previous:
            changed.append("milestones")
            CreditMilestone.objects.filter(active=True).exclude(
                visits__in=[row["visits"] for row in rows],
            ).update(active=False)
            if rows:
                CreditMilestone.objects.bulk_create(
                    [CreditMilestone(**row) for row in rows], update_conflicts=True,
                    update_fields=["active", "credits"], unique_fields=["visits"],
                )
            policy.revision += 1
            MilestoneJob.objects.create(
                author=actor, revision=policy.revision,
                rules={"milestones": rows, "target_visits": policy.target_visits, "base_reward": policy.base_reward},
                through_user=User.objects.order_by("-pk").values_list("pk", flat=True).first() or 0,
                status=MilestoneJob.Status.PENDING if rows else MilestoneJob.Status.COMPLETED,
            )
    validate_model(policy)
    if changed:
        policy.save()
        record_audit(actor, "settings.update", "settings.credits", "1", changed)
    return CommandResult(dict(CreditSettingsSerializer(policy).data))


class CreditSettingsView(APIView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(responses=CreditSettingsSerializer)
    def get(self, request):
        policy = CreditPolicy.objects.filter(pk=1).first() or CreditPolicy()
        return Response(CreditSettingsSerializer(policy).data)

    @extend_schema(request=CreditSettingsSerializer, responses=CreditSettingsSerializer, parameters=[
        OpenApiParameter("Idempotency-Key", str, OpenApiParameter.HEADER,
                         description="Obligatoria al publicar la lista de hitos."),
    ])
    def patch(self, request):
        payload = request.data
        key = request.headers.get("Idempotency-Key")
        if not isinstance(payload, dict):
            raise ValidationError("Se requiere un objeto JSON.")
        if "milestones" in payload or key is not None:
            result = run_command(request.user, "credits.publish", key, payload, lambda: publish(request.user, payload))
        else:
            # Existing clients can still edit just the base and target with their version.
            with transaction.atomic():
                result = publish(request.user, payload)
        return Response(result.data)


class CreditRetryView(APIView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(request=CreditRetrySerializer, responses=CreditSettingsSerializer, parameters=[KEY])
    def post(self, request):
        serializer = CreditRetrySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        def retry():
            job = MilestoneJob.objects.select_for_update().filter(pk=data["job_id"]).first()
            policy = CreditPolicy.objects.select_for_update().filter(pk=1).first()
            require_admin(request.user)
            if not policy or not job or job.revision != policy.revision or job.status != MilestoneJob.Status.FAILED:
                raise Conflict("El lote ya no admite reintentos. Recargá la configuración.")
            require_version(policy, data["version"])
            job.status = MilestoneJob.Status.PENDING
            job.save(update_fields=["status"])
            record_audit(request.user, "credits.retry", "settings.credits", job.pk, ["status"])
            return CommandResult(dict(CreditSettingsSerializer(policy).data))

        result = run_command(request.user, "credits.retry", request.headers.get("Idempotency-Key"), data, retry)
        return Response(result.data)
