import uuid
from hmac import compare_digest

from django.core import signing
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.urls import path
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.views.decorators.debug import sensitive_variables
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers, status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response

from accounts.models import User
from accounts.security import rate_limit
from administration.models import AdminAudit
from administration.permissions import IsProgramAdmin
from providers.access import locked_owned_provider
from referrals.models import CollaboratorProfile

from .collaborator import IsCollaborator
from .communication_queries import unread_messages
from .models import (
    Commission,
    CommissionFollowUp,
    CommissionMessage,
    CommissionMessageRead,
    CommissionMessageSeen,
    CommissionNote,
    CommissionState,
    EventKind,
)
from .serializers import ActionResponseSerializer, ActionSerializer, StrictCommandSerializer
from .services import (
    _command_replay,
    _event,
    _locked_case,
    _name,
    _save,
    _save_command,
    applicable_rule,
    conflict,
    current_receipt,
    digest,
    matching_payment,
    version,
)
from .views import IDEMPOTENCY_KEY, CommissionPagination, IsProvider, PrivateView

MAX_TEXT_LENGTH = 2000
WRITE_STATES = {CommissionState.AWAITING_PROVIDER, CommissionState.TO_PAY, CommissionState.NO_COMMISSION}
PERMISSIONS = {User.Role.ADMIN: IsProgramAdmin, User.Role.PROVIDER: IsProvider, User.Role.COLLABORATOR: IsCollaborator}
PAGINATION = [OpenApiParameter("page", int), OpenApiParameter("page_size", int)]


class MessageWriteSerializer(StrictCommandSerializer):
    text = serializers.CharField(max_length=MAX_TEXT_LENGTH)


class MessageReadSerializer(StrictCommandSerializer):
    message_id = serializers.RegexField(r"\A[1-9][0-9]{0,18}\Z", trim_whitespace=False, required=False)
    message_ids = serializers.ListField(child=serializers.RegexField(r"\A[1-9][0-9]{0,18}\Z"), min_length=1, max_length=100, required=False)

    def validate(self, attrs):
        if ("message_id" in attrs) == ("message_ids" in attrs):
            raise serializers.ValidationError("Enviá un cursor anterior o los identificadores de mensajes leídos.")
        return attrs


class MessageSerializer(serializers.ModelSerializer):
    id = serializers.CharField(read_only=True)
    mine = serializers.SerializerMethodField()

    def get_mine(self, message) -> bool:
        return self.context["user"].pk == message.author_id

    class Meta:
        model = CommissionMessage
        fields = ["id", "text", "author_name", "author_role", "created_at", "mine"]


class UnreadCountSerializer(serializers.Serializer):
    unread_count = serializers.IntegerField(min_value=0)


class TimelineEntrySerializer(serializers.Serializer):
    id = serializers.CharField()
    source = serializers.CharField()
    text = serializers.CharField()
    author_name = serializers.CharField()
    author_role = serializers.CharField()
    created_at = serializers.DateTimeField()
    message_id = serializers.CharField(allow_null=True)


class MessagesPageSerializer(UnreadCountSerializer):
    timeline = TimelineEntrySerializer(many=True)
    timeline_next = serializers.CharField(allow_null=True)
    count = serializers.IntegerField(min_value=0)
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = MessageSerializer(many=True)
    can_write = serializers.BooleanField()


class FollowUpWriteSerializer(ActionSerializer):
    review_on = serializers.DateField(allow_null=True, required=False)
    note = serializers.CharField(max_length=MAX_TEXT_LENGTH, required=False)

    def validate(self, attrs):
        if "review_on" not in attrs and "note" not in attrs:
            raise serializers.ValidationError("Ingresá una nota o indicá la próxima fecha de revisión.")
        return attrs


class NoteSerializer(serializers.ModelSerializer):
    id = serializers.CharField(read_only=True)

    class Meta:
        model = CommissionNote
        fields = ["id", "text", "author_name", "created_at"]


class FollowUpSerializer(serializers.Serializer):
    version = serializers.CharField()
    review_on = serializers.DateField(allow_null=True)
    count = serializers.IntegerField(min_value=0)
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    notes = NoteSerializer(many=True)


def _commission_for(user, pk):
    cases = Commission.objects.filter(
        pk=pk, case__benefit_demo=False, case__collaborator__isnull=False,
    )
    if user.role == User.Role.PROVIDER:
        cases = cases.filter(case__provider__memberships__user=user)
    if user.role == User.Role.COLLABORATOR:
        cases = cases.filter(case__collaborator__user=user)
    return get_object_or_404(cases.select_related("case"))


def _locked_commission_for(user, role, pk):
    actor = User.objects.select_for_update(no_key=True).filter(pk=user.pk, role=role, is_active=True).first()
    if actor is None or (role == User.Role.ADMIN and not (actor.is_staff and actor.is_superuser)):
        raise PermissionDenied("La sesión no tiene permisos para esta operación.")
    current = _commission_for(actor, pk)
    provider = None
    collaborator_id = None
    if role == User.Role.PROVIDER:
        provider = locked_owned_provider(actor, current.case.provider_id)
    if role == User.Role.COLLABORATOR:
        profile = get_object_or_404(CollaboratorProfile.objects.select_for_update(of=("self",)), user_id=actor.pk)
        collaborator_id = profile.pk
    consumption, commission = _locked_case(pk, provider=provider)
    if commission is None or consumption.benefit_demo or (collaborator_id and consumption.collaborator_id != collaborator_id):
        raise NotFound()
    return actor, commission


def _can_write(commission):
    return commission.incident or commission.state in WRITE_STATES


def _message_payload(message, user):
    return MessageSerializer(message, context={"user": user}).data


def _follow_up_version(commission, follow_up):
    return digest("follow-up-version", [commission.pk, follow_up.version if follow_up else None])


class CommissionCommunicationView(PrivateView):
    role = User.Role.ADMIN

    def get_permissions(self):
        return [PERMISSIONS[self.role]()]


def _timeline_page(commission, cursor, limit):
    after = None
    if cursor:
        try:
            case_id, date, source, pk = signing.loads(cursor, salt="commission-timeline")
            if case_id != str(commission.pk):
                raise ValueError
            after = (parse_datetime(date), source, int(pk))
            if after[0] is None or after[1] not in ("case", "commission", "message"):
                raise ValueError
        except (ValueError, TypeError, signing.BadSignature):
            raise ValidationError({"cursor": "La página de conversación no es válida."}) from None

    def page(query, source):
        if after:
            date, previous_source, pk = after
            bound = Q(created_at__lt=date)
            if source < previous_source:
                bound |= Q(created_at=date)
            elif source == previous_source:
                bound |= Q(created_at=date, pk__lt=pk)
            query = query.filter(bound)
        return query.order_by("-created_at", "-pk")[:limit + 1]

    items = []
    for event in page(commission.case.events.all(), "case"):
        items.append((event.created_at, "case", event.pk, {
            "text": f"{event.get_kind_display()} · {event.get_channel_display()}",
            "author_name": "Cliente", "author_role": "",
        }))
    for event in page(commission.events.exclude(kind=EventKind.BANK_REVEALED), "commission"):
        label = event.get_kind_display()
        if event.outcome:
            label += f" · {event.get_outcome_display()}"
        if event.amount is not None:
            label += f" · ARS {event.amount}"
        if event.reference:
            label += f" · Referencia {event.reference}"
        if event.transferred_at:
            label += f" · Transferencia {timezone.localtime(event.transferred_at):%d/%m/%Y %H:%M}"
        elif event.date:
            label += f" · Transferencia {event.date:%d/%m/%Y}"
        if event.due_at:
            label += f" · Vence {timezone.localtime(event.due_at):%d/%m/%Y %H:%M}"
        if event.kind in (EventKind.CORRECTION_REQUESTED, EventKind.REPORT_REJECTED, EventKind.REOPENED) and event.reason:
            label += f" · {event.reason}"
        items.append((event.created_at, "commission", event.pk, {
            "text": label, "author_name": "Cliente" if event.kind == EventKind.VERIFIED else event.actor_name,
            "author_role": "",
        }))
    for message in page(commission.messages.all(), "message"):
        items.append((message.created_at, "message", message.pk, {
            "text": message.text, "author_name": message.author_name, "author_role": message.author_role,
        }))
    items.sort(key=lambda entry: entry[:3], reverse=True)
    result = []
    for date, source, pk, fields in items[:limit]:
        result.append({**fields, "id": f"{source}-{pk}", "created_at": date,
                       "source": source, "message_id": str(pk) if source == "message" else None})
    next_cursor = None
    if len(items) > limit:
        date, source, pk, _ = items[limit - 1]
        next_cursor = signing.dumps([str(commission.pk), date.isoformat(), source, pk], salt="commission-timeline")
    return result, next_cursor


class CommissionMessagesView(CommissionCommunicationView):
    @extend_schema(parameters=[*PAGINATION, OpenApiParameter("cursor", str)], responses=MessagesPageSerializer)
    def get(self, request, pk):
        commission = _commission_for(request.user, pk)
        messages = commission.messages.order_by("-pk")
        paginator = CommissionPagination()
        page = paginator.paginate_queryset(messages, request, view=self)
        result = paginator.get_paginated_response(MessageSerializer(page, many=True, context={"user": request.user}).data)
        timeline, cursor = _timeline_page(commission, request.query_params.get("cursor"), paginator.get_page_size(request))
        result.data.update(can_write=_can_write(commission), unread_count=unread_messages(pk, request.user).count(),
                           timeline=TimelineEntrySerializer(timeline, many=True).data, timeline_next=cursor)
        return result

    @extend_schema(request=MessageWriteSerializer, parameters=[IDEMPOTENCY_KEY], responses={201: MessageSerializer})
    @sensitive_variables("request", "serializer", "message")
    @transaction.atomic
    def post(self, request, pk):
        from .notifications import enqueue_message_notifications

        serializer = MessageWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        actor, commission = _locked_commission_for(request.user, self.role, pk)
        key = request.headers.get("Idempotency-Key")
        fingerprint = digest("message", [self.role, pk, request.data])
        previous = _command_replay(actor, key, fingerprint)
        if previous is not None:
            message = get_object_or_404(commission.messages, pk=previous["id"], author=actor)
            return Response(_message_payload(message, actor), status=status.HTTP_201_CREATED)
        if not _can_write(commission):
            conflict("La conversación está cerrada. Podés consultar los mensajes anteriores.")
        rate_limit("commission_message", str(actor.pk))
        message = commission.messages.create(
            author=actor, author_name=_name(actor), author_role=actor.role, text=serializer.validated_data["text"],
        )
        enqueue_message_notifications(message, commission, actor)
        if actor.role == User.Role.ADMIN:
            AdminAudit.objects.create(actor=actor, action="commissions.message", resource="commissions", object_id=str(pk))
        _save_command(actor, key, fingerprint, {"id": str(message.pk)})
        return Response(_message_payload(message, actor), status=status.HTTP_201_CREATED)


class ReceiptSerializer(ActionSerializer):
    payment_id = serializers.RegexField(r"\A[1-9][0-9]{0,18}\Z", trim_whitespace=False)


class ReceiptView(CommissionCommunicationView):
    role = User.Role.COLLABORATOR

    @extend_schema(request=ReceiptSerializer, responses=ActionResponseSerializer, parameters=[IDEMPOTENCY_KEY])
    @transaction.atomic
    def post(self, request, pk):
        serializer = ReceiptSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        actor, commission = _locked_commission_for(request.user, self.role, pk)
        key = request.headers.get("Idempotency-Key")
        fingerprint = digest("confirm-receipt", [pk, request.data])
        replay = _command_replay(actor, key, fingerprint)
        if replay is not None:
            return Response(replay)
        if not compare_digest(data["version"], version(commission.case, commission, applicable_rule(commission.case.provider_id))):
            conflict("La ficha cambió. Recargala antes de guardar.")
        if not matching_payment(commission) or str(commission.payment_id) != data["payment_id"] or current_receipt(commission):
            conflict("El informe vigente no admite una nueva confirmación.")
        event = _event(commission, actor, EventKind.RECEIPT_CONFIRMED, basis=commission.payment)
        _save(commission, event)
        return Response(_save_command(actor, key, fingerprint, {"id": str(pk), "state": commission.state}))


class CommissionMessageReadView(CommissionCommunicationView):
    @extend_schema(request=MessageReadSerializer, responses=UnreadCountSerializer)
    @transaction.atomic
    def post(self, request, pk):
        serializer = MessageReadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        actor, commission = _locked_commission_for(request.user, self.role, pk)
        if "message_ids" in serializer.validated_data:
            ids = set(serializer.validated_data["message_ids"])
            messages = list(commission.messages.filter(pk__in=ids).values_list("pk", flat=True))
            if len(messages) != len(ids):
                raise NotFound()
            CommissionMessageSeen.objects.bulk_create([
                CommissionMessageSeen(message_id=message_id, user=actor) for message_id in messages
            ], ignore_conflicts=True)
            return Response({"unread_count": unread_messages(pk, actor).count()})
        message = get_object_or_404(commission.messages, pk=serializer.validated_data["message_id"])
        cursor, _ = CommissionMessageRead.objects.get_or_create(
            commission=commission, user=actor, defaults={"last_message": message},
        )
        if cursor.last_message_id < message.pk:
            cursor.last_message = message
            cursor.save(update_fields=["last_message"])
        return Response({"unread_count": unread_messages(pk, actor).count()})


class FollowUpPagination(CommissionPagination):
    def get_page_number(self, request, paginator):
        return 1 if request.method == "PATCH" else super().get_page_number(request, paginator)


class CommissionFollowUpView(CommissionCommunicationView):
    def _response(self, request, commission, follow_up):
        notes = follow_up.notes.order_by("-pk") if follow_up else CommissionNote.objects.none()
        paginator = FollowUpPagination()
        page = paginator.paginate_queryset(notes, request, view=self)
        result = paginator.get_paginated_response(NoteSerializer(page, many=True).data)
        result.data.update(
            version=_follow_up_version(commission, follow_up),
            review_on=follow_up.review_on.isoformat() if follow_up and follow_up.review_on else None,
            notes=result.data.pop("results"),
        )
        return result

    @extend_schema(parameters=PAGINATION, responses=FollowUpSerializer)
    def get(self, request, pk):
        commission = _commission_for(request.user, pk)
        return self._response(request, commission, getattr(commission, "follow_up", None))

    @extend_schema(request=FollowUpWriteSerializer, parameters=[IDEMPOTENCY_KEY], responses=FollowUpSerializer)
    @sensitive_variables("request", "serializer", "data")
    @transaction.atomic
    def patch(self, request, pk):
        serializer = FollowUpWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        actor, commission = _locked_commission_for(request.user, self.role, pk)
        follow_up = getattr(commission, "follow_up", None)
        key = request.headers.get("Idempotency-Key")
        fingerprint = digest("follow-up", [pk, request.data])
        if _command_replay(actor, key, fingerprint) is not None:
            return self._response(request, commission, follow_up)
        if not compare_digest(data["version"], _follow_up_version(commission, follow_up)):
            conflict("El seguimiento cambió. Actualizalo antes de guardar.")
        current_review = follow_up.review_on if follow_up else None
        review_on = data.get("review_on", current_review)
        changed = []
        if review_on != current_review:
            changed.append("review_on")
        if "note" in data:
            changed.append("note")
        if changed:
            if follow_up is None:
                follow_up = CommissionFollowUp.objects.create(commission=commission, review_on=review_on)
            else:
                follow_up.review_on = review_on
                follow_up.version = uuid.uuid4()
                follow_up.save(update_fields=["review_on", "version"])
            if "note" in data:
                follow_up.notes.create(author=actor, author_name=_name(actor), text=data["note"])
            AdminAudit.objects.create(
                actor=actor, action="commissions.follow-up", resource="commissions", object_id=str(pk),
                changed_fields=changed,
            )
        _save_command(actor, key, fingerprint, {"id": str(pk)})
        return self._response(request, commission, follow_up)


urlpatterns = [
    path("admin/commissions/<uuid:pk>/follow-up/", CommissionFollowUpView.as_view(), name="commission-follow-up"),
    path("collaborator/commissions/<uuid:pk>/actions/confirm-receipt/", ReceiptView.as_view(), name="collaborator-confirm-receipt"),
]
for role in PERMISSIONS:
    prefix = f"{role.lower()}/commissions/<uuid:pk>/messages/"
    urlpatterns += [
        path(prefix, CommissionMessagesView.as_view(role=role), name=f"{role.lower()}-commission-messages"),
        path(prefix + "read/", CommissionMessageReadView.as_view(role=role), name=f"{role.lower()}-commission-messages-read"),
    ]
