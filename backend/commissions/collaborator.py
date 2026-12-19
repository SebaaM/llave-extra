from decimal import Decimal

from django.db.models import (
    BooleanField,
    Case,
    CharField,
    DecimalField,
    F,
    OuterRef,
    Subquery,
    Sum,
    Value,
    When,
)
from django.urls import path
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from consumptions.models import CaseEvent, ConsumptionCase

from .communication_queries import unread_commission_messages
from .models import CommissionState
from .serializers import CommissionFilterSerializer, DeadlineDataSerializer, PaymentSerializer


class IsCollaborator(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return user.is_authenticated and user.is_active and user.role == User.Role.COLLABORATOR


class CollaboratorCommissionPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


class CollaboratorCommissionItemSerializer(DeadlineDataSerializer):
    version = serializers.CharField(allow_null=True)
    payment_id = serializers.CharField(allow_null=True)
    can_confirm_receipt = serializers.BooleanField()
    outcome = serializers.CharField(allow_null=True)
    first_contact_channel = serializers.CharField(allow_null=True)
    payment = PaymentSerializer(allow_null=True)
    contact_open = serializers.BooleanField()
    visit_verified_at = serializers.DateTimeField(allow_null=True)
    visit_annulled_at = serializers.DateTimeField(allow_null=True)
    id = serializers.CharField()
    created_at = serializers.DateTimeField()
    provider_name = serializers.CharField()
    benefit_title = serializers.CharField(allow_null=True)
    state = serializers.CharField()
    rate_fixed_at_origin = serializers.BooleanField()
    rate = serializers.DecimalField(max_digits=5, decimal_places=2, allow_null=True)
    approved_amount = serializers.DecimalField(max_digits=14, decimal_places=2, allow_null=True)
    payment_reported = serializers.BooleanField()
    unread_count = serializers.IntegerField()
    can_message = serializers.BooleanField()


class CollaboratorCommissionPageSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    pending_total = serializers.DecimalField(max_digits=14, decimal_places=2)
    results = CollaboratorCommissionItemSerializer(many=True)


class CollaboratorCommissionView(APIView):
    permission_classes = [IsCollaborator]

    @extend_schema(
        operation_id="collaborator_commissions_list",
        responses=CollaboratorCommissionPageSerializer,
        parameters=[CommissionFilterSerializer],
    )
    def get(self, request):
        from .services import (
            applicable_rule,
            current_receipt,
            deadline_data,
            matching_payment,
            version,
        )
        from .views import filter_deadlines

        filters = CommissionFilterSerializer(data=request.query_params.dict())
        filters.is_valid(raise_exception=True)
        params = filters.validated_data
        collaborator_id = request.user.pk
        rows = ConsumptionCase.objects.filter(collaborator__user_id=collaborator_id).select_related(
            "provider", "commission__approval", "commission__payment__basis", "commission__declaration", "legacy_consumption", "verification",
        ).annotate(
            first_contact_channel=Subquery(CaseEvent.objects.filter(case_id=OuterRef('pk'), kind=CaseEvent.Kind.CONTACT_STARTED).values('channel')[:1]),
            commission_state=Case(
                When(commission__isnull=True, legacy_consumption__annulled_at__isnull=False, then=Value(CommissionState.ANNULLED)),
                When(commission__isnull=True, benefit_demo=True, then=Value(CommissionState.DEMO)),
                When(commission__isnull=True, then=Value(CommissionState.HISTORICAL)),
                default=F("commission__state"), output_field=CharField(),
            ),
            applied_rate=Case(
                When(commission__approval__isnull=False, then=F("commission__approval__rate")),
                When(origin=ConsumptionCase.Origin.CONTACT, then=F("commercial_rate")),
                default=F("commission__verified_rate"),
                output_field=DecimalField(max_digits=5, decimal_places=2),
            ),
            approved_amount=F("commission__approval__amount"),
            payment_reported=Case(
                When(commission__payment__isnull=False, then=Value(True)), default=Value(False),
                output_field=BooleanField(),
            ),
            can_message=Case(
                When(commission__isnull=False, benefit_demo=False, then=Value(True)),
                default=Value(False),
                output_field=BooleanField(),
            ),
        ).order_by("-created_at", "-pk")

        # The aggregate includes all eligible obligations, not just the current page.
        pending_total = rows.filter(
            commission__state=CommissionState.TO_PAY,
            commission__approval__amount__gt=Decimal("0"),
        ).aggregate(total=Sum("commission__approval__amount"))["total"] or Decimal("0.00")

        rows = filter_deadlines(rows, params)
        if "provider" in params:
            rows = rows.filter(provider_id=params["provider"])
        if "state" in params:
            rows = rows.filter(commission_state=params["state"])
        paginator = CollaboratorCommissionPagination()
        page = paginator.paginate_queryset(unread_commission_messages(rows, request.user), request, view=self)
        results = [{
            "id": str(row.pk),
            "contact_open": row.contact_open,
            "first_contact_channel": row.first_contact_channel,
            "payment": row.commission.payment if hasattr(row, "commission") else None,
            "outcome": row.commission.declaration.outcome if hasattr(row, "commission") and row.commission.declaration else None,
            "visit_verified_at": row.verification.created_at if hasattr(row, "verification") else None,
            "visit_annulled_at": row.verification.annulled_at if hasattr(row, "verification") else None,
            **deadline_data(getattr(row, "commission", None)),
            "version": version(row, row.commission, applicable_rule(row.provider_id)) if hasattr(row, "commission") else None,
            "payment_id": row.commission.payment_id if hasattr(row, "commission") else None,
            "can_confirm_receipt": matching_payment(getattr(row, "commission", None)) and not current_receipt(row.commission),
            "created_at": row.created_at,
            "provider_name": row.provider.name,
            "benefit_title": row.benefit_title or None,
            "state": row.commission_state,
            "rate": row.applied_rate,
            "rate_fixed_at_origin": row.origin == ConsumptionCase.Origin.CONTACT,
            "approved_amount": row.approved_amount,
            "payment_reported": row.payment_reported,
            "unread_count": row.unread_count,
            "can_message": row.can_message,
        } for row in page]
        payload = paginator.get_paginated_response(results).data
        payload["pending_total"] = pending_total
        response = Response(CollaboratorCommissionPageSerializer(payload).data)
        response["Cache-Control"] = "private, no-store"
        return response


urlpatterns = [
    path("collaborator/commissions/", CollaboratorCommissionView.as_view(), name="collaborator-commissions"),
]
