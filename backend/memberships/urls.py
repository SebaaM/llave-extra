from django.shortcuts import get_object_or_404
from django.urls import path
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from administration.permissions import IsProgramAdmin
from commissions.views import IsProvider, PrivateView
from providers.access import owned_provider
from providers.models import Provider

from .models import NetworkPlan, NetworkTerms
from .serializers import (
    AcceptanceRead,
    AcceptanceWrite,
    EnrollmentRead,
    PeriodRead,
    PeriodWrite,
    PlanRead,
    PlansRead,
    PlanWrite,
    PolicyRead,
    PolicyWrite,
    TermsListRead,
    TermsRead,
    TermsWrite,
)
from .services import (
    accept_terms,
    change_policy,
    create_terms,
    enrollment_data,
    plan_data,
    policy_data,
    register_paid_period,
    save_plan,
    terms_data,
)

IDEMPOTENCY = [OpenApiParameter("Idempotency-Key", str, OpenApiParameter.HEADER, required=True)]


def validated(request, serializer, **kwargs):
    form = serializer(data=request.data, **kwargs)
    form.is_valid(raise_exception=True)
    return form.validated_data


def command_response(result):
    return Response(result.data, status=result.status_code)


class PlansView(PrivateView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(responses=PlansRead)
    def get(self, request):
        return Response({"results": [plan_data(p) for p in NetworkPlan.objects.order_by("months", "name")]})

    @extend_schema(request=PlanWrite, responses={201: PlanRead}, parameters=IDEMPOTENCY)
    def post(self, request):
        return command_response(save_plan(request.user, request.headers.get("Idempotency-Key"), validated(request, PlanWrite)))


class PlanView(PrivateView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(request=PlanWrite, responses=PlanRead, parameters=IDEMPOTENCY)
    def patch(self, request, plan_id):
        payload = validated(request, PlanWrite, partial=True)
        if "version" not in payload:
            raise ValidationError("Falta la versión del plan.")
        return command_response(save_plan(request.user, request.headers.get("Idempotency-Key"), payload, plan_id))


class EnrollmentView(PrivateView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(responses=EnrollmentRead)
    def get(self, request, provider_id):
        return Response(enrollment_data(get_object_or_404(Provider, pk=provider_id)))


class PeriodView(PrivateView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(request=PeriodWrite, responses={201: PeriodRead}, parameters=IDEMPOTENCY)
    def post(self, request, provider_id):
        return command_response(register_paid_period(
            request.user, provider_id, key=request.headers.get("Idempotency-Key"), payload=validated(request, PeriodWrite),
        ))


class TermsView(PrivateView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(responses=TermsListRead)
    def get(self, request):
        return Response({"results": [terms_data(t) for t in NetworkTerms.objects.order_by("-created_at")]})

    @extend_schema(request=TermsWrite, responses={201: TermsRead}, parameters=IDEMPOTENCY)
    def post(self, request):
        return command_response(create_terms(request.user, request.headers.get("Idempotency-Key"), validated(request, TermsWrite)))


class PolicyView(PrivateView):
    permission_classes = [IsProgramAdmin]

    @extend_schema(responses=PolicyRead, parameters=[OpenApiParameter("terms_id", str, OpenApiParameter.QUERY)])
    def get(self, request):
        terms_id = request.query_params.get("terms_id")
        if terms_id is not None:
            terms_id = serializers.UUIDField().run_validation(terms_id)
        return Response(policy_data(terms_id=terms_id))

    @extend_schema(request=PolicyWrite, responses=PolicyRead, parameters=IDEMPOTENCY)
    def post(self, request):
        return command_response(change_policy(request.user, request.headers.get("Idempotency-Key"), validated(request, PolicyWrite)))


class OwnEnrollmentView(PrivateView):
    admin = False
    permission_classes = [IsProvider]

    @extend_schema(responses=EnrollmentRead)
    def get(self, request, provider_id):
        return Response(enrollment_data(owned_provider(request.user, provider_id)))

    @extend_schema(request=AcceptanceWrite, responses=AcceptanceRead, parameters=IDEMPOTENCY)
    def post(self, request, provider_id):
        return Response(accept_terms(request.user, provider_id, validated(request, AcceptanceWrite), key=request.headers.get("Idempotency-Key")))


urlpatterns = [
    path("admin/network-plans/", PlansView.as_view()),
    path("admin/network-plans/<uuid:plan_id>/", PlanView.as_view()),
    path("admin/network-enrollments/<uuid:provider_id>/", EnrollmentView.as_view()),
    path("admin/network-enrollments/<uuid:provider_id>/periods/", PeriodView.as_view()),
    path("admin/network-terms/", TermsView.as_view()),
    path("admin/network-policy/", PolicyView.as_view()),
    path("provider/network-enrollments/<uuid:provider_id>/", OwnEnrollmentView.as_view()),
]
