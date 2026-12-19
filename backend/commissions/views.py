from django.db.models import (
    Case,
    CharField,
    Exists,
    F,
    OuterRef,
    Prefetch,
    Q,
    Subquery,
    Value,
    When,
)
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import CollaboratorBankDetails, User
from administration.permissions import IsProgramAdmin
from consumptions.models import CaseEvent, ConsumptionCase
from providers.models import Provider, ProviderMembership

from .communication_queries import unread_commission_messages
from .models import CommissionEvent, CommissionRule
from .models import CommissionState as State
from .models import EventKind as Event
from .serializers import (
    ACTION_REQUESTS,
    ActionResponseSerializer,
    AdminCommissionSerializer,
    BankRevealRequestSerializer,
    BankRevealResponseSerializer,
    CommissionAdminFilterSerializer,
    CommissionFilterSerializer,
    CommissionSerializer,
    CommissionSummaryFiltersSerializer,
    CommissionWorklistSummarySerializer,
    PaymentPolicySerializer,
    RuleListSerializer,
    RuleRequestSerializer,
    RuleSerializer,
)
from .services import (
    actions_for,
    apply_action,
    case_rate,
    deadline_data,
    effective_approval,
    late_approvals,
    next_step,
    payment_policy_data,
    reveal_bank,
    rule_data,
    update_payment_policy,
    update_rule,
    version,
)
from .worklist import filter_admin_worklist, filter_parties, worklist_summary

IDEMPOTENCY_KEY = OpenApiParameter("Idempotency-Key", str, OpenApiParameter.HEADER, required=True)


class IsProvider(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return user.is_authenticated and user.is_active and user.role == User.Role.PROVIDER


class CommissionPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


def _cases(user, *, admin):
    cases = ConsumptionCase.objects.filter(collaborator__isnull=False)
    if not admin:
        provider = ProviderMembership.objects.filter(user=user).values("provider_id")
        cases = cases.filter(provider_id__in=provider, commission__isnull=False)
    cases = cases.select_related(
        "legacy_consumption", "provider", "collaborator__user", "commission__declaration", "commission__approval", "commission__payment__basis", "verification",
    ).prefetch_related(Prefetch(
        "commission__events",
        queryset=CommissionEvent.objects.order_by("id") if admin else
        CommissionEvent.objects.exclude(kind=Event.BANK_REVEALED).order_by("id"),
        to_attr="visible_events",
    )).annotate(
        first_contact_channel=Subquery(CaseEvent.objects.filter(case_id=OuterRef('pk'), kind=CaseEvent.Kind.CONTACT_STARTED).values('channel')[:1]),
        commission_state=Case(
            When(commission__isnull=False, then=F("commission__state")),
            When(benefit_demo=True, then=Value(State.DEMO)),
            default=Value(State.HISTORICAL), output_field=CharField(),
        ),
    )
    if admin:
        bank_version = CollaboratorBankDetails.objects.filter(
            user_id=OuterRef("collaborator__user_id"),
        ).values("version")
        cases = cases.select_related("tourist", "legacy_consumption__annulled_by").annotate(
            bank_version=Subquery(bank_version), review_on=F("commission__follow_up__review_on"),
        )
    return unread_commission_messages(cases, user).order_by("-created_at", "-pk")


def _name(user):
    return user.get_full_name().strip() or user.get_role_display()


def _timeline_event(*, kind, created_at, actor, reason, event=None):
    reconciled = event is not None and kind == Event.PAYMENT_RECONCILED
    return {
        "id": event.pk if event else None, "basis_id": event.basis_id if event else None,
        "kind": kind, "label": "Primer contacto" if kind == "CONTACT_STARTED" else Event(kind).label, "created_at": created_at, "actor": actor, "reason": reason,
        "outcome": (event.outcome or None) if event else None, "amount": event.amount if event else None,
        "base_amount": event.base_amount if event else None, "rate": event.rate if event else None,
        "reference": (event.reference or None) if event else None, "date": event.date if event else None,
        "receipt_checked": event.receipt_checked if reconciled else None,
        "receipt_confirmed": event.receipt_confirmed if reconciled else None,
    }


def _timeline(consumption, commission, *, admin):
    if commission:
        events = [
            _timeline_event(
                kind=event.kind, created_at=event.created_at, event=event,
                actor="Cliente" if not admin and event.kind == Event.VERIFIED else event.actor_name,
                reason=event.reason if admin or event.kind in (
                    Event.CORRECTION_REQUESTED, Event.REPORT_REJECTED, Event.REOPENED,
                ) else "",
            )
            for event in commission.visible_events
            if (commission.last_event_id and event.id <= commission.last_event_id) or event.kind == Event.BANK_REVEALED
        ]
        if consumption.origin == ConsumptionCase.Origin.CONTACT:
            events.insert(0, _timeline_event(
                kind="CONTACT_STARTED", created_at=consumption.first_contact_at, actor="Cliente", reason="",
            ))
        return events
    consumption = consumption.legacy_consumption
    events = [_timeline_event(
        kind=Event.VERIFIED, created_at=consumption.created_at, actor=_name(consumption.tourist), reason="",
    )]
    if consumption.annulled_at:
        events.append(_timeline_event(
            kind=Event.ANNULLED, created_at=consumption.annulled_at,
            actor=_name(consumption.annulled_by), reason=consumption.annul_reason,
        ))
    return events


def _serialize(cases, *, admin, detail=False):
    providers = {case.provider_id for case in cases}
    rules = {
        rule.provider_id: rule for rule in CommissionRule.objects.filter(
            Q(provider_id__in=providers) | Q(provider__isnull=True),
        )
    }
    policy = payment_policy_data()
    for case in cases:
        commission = getattr(case, "commission", None)
        rule = rules.get(case.provider_id, rules.get(None))
        actions = actions_for(commission, admin=admin)
        rate = case_rate(commission, rule)
        if rate is None and "approve" in actions:
            actions.remove("approve")
        approval = effective_approval(commission) if commission else None
        item = {
            "id": case.pk, "created_at": case.created_at,
            "origin": case.origin, "contact_open": case.contact_open, "maximum_due_days": policy["due_days"], "payment_policy_version": policy["version"],
            **deadline_data(commission),
            "first_contact_channel": case.first_contact_channel,
            "visit_verified_at": case.verification.created_at if hasattr(case, "verification") else None,
            "visit_annulled_at": case.verification.annulled_at if hasattr(case, "verification") else None,
            "provider_id": case.provider_id, "provider_name": case.provider.name,
            "collaborator_id": case.collaborator_id, "collaborator_name": _name(case.collaborator.user),
            "benefit_title": case.benefit_title,
            "state": case.commission_state, "next_step": next_step(case.commission_state, commission, rule),
            "version": version(case, commission, rule), "declaration": commission.declaration if commission else None,
            "approval": approval, "payment": commission.payment if commission else None,
            "payment_approvals": late_approvals(commission),
            "events": _timeline(case, commission, admin=admin), "actions": actions,
            "incident": bool(commission and commission.incident), "current_rate": rate,
            "rate_origin": case.commercial_source or (commission.verified_source if commission else "") or None,
            "rate_fixed_at_origin": case.origin == ConsumptionCase.Origin.CONTACT,
            "contact_references": list(case.interactions.values_list("pk", flat=True)) if detail and not admin else [],
            "rate_fixed_at_validation": bool(commission and commission.verified_rate is not None),
            "unread_count": case.unread_count,
        }
        if admin:
            item.update(
                tourist_name=_name(case.tourist), bank_configured=case.bank_version is not None,
                bank_changed=bool(approval and approval.bank_version and approval.bank_version != case.bank_version),
                review_on=case.review_on,
            )
        yield item


class PrivateView(APIView):
    admin = True

    def get_permissions(self):
        return [IsProgramAdmin() if self.admin else IsProvider()]

    def finalize_response(self, *args, **kwargs):
        response = super().finalize_response(*args, **kwargs)
        response["Cache-Control"] = "private, no-store"
        return response


def filter_deadlines(cases, params):
    if status := params.get("payment_status"):
        confirmed = CommissionEvent.objects.filter(commission_id=OuterRef("pk"), kind=Event.RECEIPT_CONFIRMED,
                                                   basis_id=OuterRef("commission__payment_id"))
        late = Q(commission__payment__kind=Event.LATE_PAYMENT_REPORTED)
        matching = Q(commission__payment__isnull=False) & (
            (late & Q(commission__payment__amount=F("commission__payment__basis__amount")))
            | (~late & Q(commission__approval__isnull=False, commission__payment__amount=F("commission__approval__amount")))
        )
        cases = cases.annotate(payment_progress=Case(
            When(commission__isnull=True, then=Value(None)),
            When(commission__state=State.COMPLETED, commission__payment__isnull=False, then=Value("RECONCILED")),
            When(matching & Q(Exists(confirmed)), then=Value("RECEIPT_CONFIRMED")),
            When(matching, then=Value("PAID_PENDING_RECEIPT")),
            When(commission__payment__isnull=False, then=Value("REPORTED_MISMATCH")),
            default=Value("UNPAID"), output_field=CharField(),
        )).filter(payment_progress=status)
    if "outcome" in params:
        cases = cases.filter(commission__declaration__outcome=params["outcome"])
    if "overdue" in params:
        overdue = (Q(commission__state=State.TO_PAY, commission__approval__due_at__lt=timezone.now())
                   & (Q(commission__payment__isnull=True) | ~Q(commission__payment__amount=F("commission__approval__amount"))))
        cases = cases.filter(overdue) if params["overdue"] else cases.exclude(overdue)
    return cases


class PaymentPolicyView(PrivateView):
    @extend_schema(responses=PaymentPolicySerializer)
    def get(self, request):
        return Response(payment_policy_data())

    @extend_schema(request=PaymentPolicySerializer, responses=PaymentPolicySerializer, parameters=[IDEMPOTENCY_KEY])
    def put(self, request):
        serializer = PaymentPolicySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(update_payment_policy(request.user, key=request.headers.get("Idempotency-Key"),
                                              data=serializer.validated_data, payload=request.data))


class CommissionListView(PrivateView):
    def get(self, request):
        serializer_class = CommissionAdminFilterSerializer if self.admin else CommissionFilterSerializer
        filters = serializer_class(data=request.query_params.dict())
        filters.is_valid(raise_exception=True)
        cases = _cases(request.user, admin=self.admin)
        params = filters.validated_data
        if self.admin:
            cases = filter_admin_worklist(cases, params)
        else:
            if "provider" in params:
                raise ValidationError({"provider": "El Prestador se determina por la sesión."})
            cases = filter_parties(cases, params)
            if "contact_reference" in params:
                cases = cases.filter(interactions__pk=params["contact_reference"])
            if "state" in params:
                cases = cases.filter(commission_state=params["state"])
        cases = filter_deadlines(cases, params)
        pagination = CommissionPagination()
        page = pagination.paginate_queryset(cases, request, view=self)
        data = _serialize(page, admin=self.admin)
        serializer = AdminCommissionSerializer if self.admin else CommissionSerializer
        return pagination.get_paginated_response(serializer(list(data), many=True).data)


class AdminCommissionSummaryView(PrivateView):
    @extend_schema(parameters=[CommissionSummaryFiltersSerializer], responses=CommissionWorklistSummarySerializer)
    def get(self, request):
        filters = CommissionSummaryFiltersSerializer(data=request.query_params)
        filters.is_valid(raise_exception=True)
        summary = worklist_summary(filters.validated_data)
        return Response(CommissionWorklistSummarySerializer(summary).data)


class CommissionDetailView(PrivateView):
    def get(self, request, pk):
        consumption = get_object_or_404(_cases(request.user, admin=self.admin), pk=pk)
        item = next(_serialize([consumption], admin=self.admin, detail=True))
        serializer = AdminCommissionSerializer if self.admin else CommissionSerializer
        return Response(serializer(item).data)


class ActionView(PrivateView):
    action = None

    def post(self, request, pk):
        serializer = ACTION_REQUESTS[self.action](data=request.data)
        serializer.is_valid(raise_exception=True)
        result = apply_action(
            request.user, admin=self.admin, pk=pk, action=self.action,
            key=request.headers.get("Idempotency-Key"), data=serializer.validated_data, payload=request.data,
        )
        return Response(ActionResponseSerializer(result).data)


class BankRevealView(PrivateView):
    @extend_schema(request=BankRevealRequestSerializer, responses=BankRevealResponseSerializer)
    def post(self, request, pk):
        serializer = BankRevealRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(reveal_bank(request.user, pk, serializer.validated_data["reason"]))


class RuleListView(PrivateView):
    @extend_schema(responses=RuleListSerializer)
    def get(self, request):
        rules = {rule.provider_id: rule for rule in CommissionRule.objects.all()}
        result = {
            "global": rule_data(None, rules.get(None)),
            "providers": [
                rule_data(provider, rules.get(provider.pk))
                for provider in Provider.objects.order_by("name", "pk").only("name")
            ],
        }
        return Response(RuleListSerializer(result).data)


class RuleWriteView(PrivateView):
    @extend_schema(request=RuleRequestSerializer, responses=RuleSerializer, parameters=[IDEMPOTENCY_KEY])
    def put(self, request, provider_id=None):
        serializer = RuleRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = update_rule(
            request.user, provider_id, key=request.headers.get("Idempotency-Key"),
            data=serializer.validated_data, payload=request.data,
        )
        return Response(RuleSerializer(result).data)
