import uuid
from datetime import timedelta
from email.utils import parseaddr
from smtplib import SMTPException

from django.conf import settings
from django.core.mail import EmailMessage
from django.db import connection, transaction
from django.db.models import Q
from django.urls import path
from django.utils import timezone
from django.views.decorators.debug import sensitive_variables
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from administration.models import AdminAudit
from administration.permissions import IsProgramAdmin

from .notification_models import (
    CommissionMailDelivery,
    CommissionMailPreference,
    CommissionMailSettings,
)
from .serializers import StrictCommandSerializer
from .services import _command_replay, _save_command, conflict, digest
from .views import IDEMPOTENCY_KEY

DEFAULT_VERSION = uuid.UUID(int=0)
MAIL_LOCK = (1200471901, 2)
RETRY_MINUTES = (1, 5, 30)
MAX_ATTEMPTS = len(RETRY_MINUTES) + 1
State = CommissionMailDelivery.State
WORKSPACE_PATHS = {
    User.Role.PROVIDER: "/prestador/consumos-referidos",
    User.Role.COLLABORATOR: "/colaborador/comisiones",
}


def _lock_mail():
    # Serialize enqueue/disable/claim. Call after acquiring any domain locks.
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(%s, %s)", MAIL_LOCK)


def _global_settings():
    return CommissionMailSettings.objects.filter(singleton=1).first()


def _enabled(record):
    return record is None or record.enabled


def _version(record):
    return record.version if record is not None else DEFAULT_VERSION


def _payload(record, global_record):
    return {"enabled": _enabled(record), "version": str(_version(record)), "globally_enabled": _enabled(global_record)}


def _recipients(commission):
    consumption = commission.consumption
    return User.objects.filter(is_active=True, email_verified=True).exclude(email="").filter(
        Q(role=User.Role.PROVIDER, provider_memberships__provider_id=consumption.provider_id)
        | Q(role=User.Role.COLLABORATOR, pk=consumption.collaborator.user_id),
    ).exclude(commission_mail_preference__enabled=False).distinct()


def enqueue_message_notifications(message, commission, actor):
    if not connection.in_atomic_block:
        raise RuntimeError("El aviso debe registrarse en la misma transacción que el mensaje.")
    _lock_mail()
    if not _enabled(_global_settings()):
        return
    recipients = _recipients(commission).exclude(pk=actor.pk).values_list("pk", "role")
    CommissionMailDelivery.objects.bulk_create([
        CommissionMailDelivery(message=message, recipient_id=recipient_id, recipient_role=role)
        for recipient_id, role in recipients
    ], ignore_conflicts=True)


def _cancel_deliveries(deliveries):
    deliveries.update(state=State.CANCELED, lease_until=None, claim_token=None, retry_canceled=False)


@transaction.atomic
def update_notification_setting(user, role, key, data):
    actor = User.objects.select_for_update(no_key=True).filter(pk=user.pk, is_active=True, role=role).first()
    is_admin = role == User.Role.ADMIN
    if actor is None or (is_admin and not (actor.is_staff and actor.is_superuser)):
        raise PermissionDenied("La sesión no tiene permisos para esta operación.")
    fingerprint = digest("notification-setting", [role, data])
    replay = _command_replay(actor, key, fingerprint)
    if replay is not None:
        return replay

    _lock_mail()
    global_record = _global_settings()
    record = global_record if is_admin else CommissionMailPreference.objects.filter(user=actor).first()
    if data["version"] != _version(record):
        conflict("La preferencia cambió. Actualizala antes de guardar.")
    enabled = data["enabled"]
    if enabled != _enabled(record):
        if record is None:
            record = CommissionMailSettings() if is_admin else CommissionMailPreference(user=actor)
        record.enabled = enabled
        record.version = uuid.uuid4()
        record.save()
        if not enabled:
            deliveries = CommissionMailDelivery.objects.all() if is_admin else CommissionMailDelivery.objects.filter(recipient=actor)
            _cancel_deliveries(deliveries.filter(state__in=(State.PENDING, State.CLAIMED)))
            deliveries.filter(state=State.SENDING).update(retry_canceled=True)
        if is_admin:
            global_record = record
            AdminAudit.objects.create(
                actor=actor, action="commissions.notifications.update", resource="commission-notifications",
                object_id="global", changed_fields=["enabled"],
            )
    return _save_command(actor, key, fingerprint, _payload(record, global_record))


class NotificationRolePermission(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return bool(user.is_authenticated and user.is_active and user.role == view.role)


class NotificationSetting(serializers.Serializer):
    enabled = serializers.BooleanField()
    version = serializers.UUIDField()
    globally_enabled = serializers.BooleanField()


class NotificationUpdate(StrictCommandSerializer):
    enabled = serializers.BooleanField()
    version = serializers.UUIDField()


class NotificationSettingsView(APIView):
    role = None

    def get_permissions(self):
        return [IsProgramAdmin() if self.role == User.Role.ADMIN else NotificationRolePermission()]

    def finalize_response(self, *args, **kwargs):
        response = super().finalize_response(*args, **kwargs)
        response["Cache-Control"] = "private, no-store"
        return response

    @extend_schema(responses=NotificationSetting)
    def get(self, request):
        global_record = _global_settings()
        record = (global_record if self.role == User.Role.ADMIN else
                  CommissionMailPreference.objects.filter(user=request.user).first())
        return Response(_payload(record, global_record))

    @extend_schema(request=NotificationUpdate, responses=NotificationSetting, parameters=[IDEMPOTENCY_KEY])
    def patch(self, request):
        serializer = NotificationUpdate(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(update_notification_setting(
            request.user, self.role, request.headers.get("Idempotency-Key"), serializer.validated_data,
        ))


notification_urlpatterns = [
    path("admin/commissions/notification-settings/", NotificationSettingsView.as_view(role=User.Role.ADMIN),
         name="admin-commission-notification-settings"),
    path("provider/commissions/notification-preferences/", NotificationSettingsView.as_view(role=User.Role.PROVIDER),
         name="provider-commission-notification-preferences"),
    path("collaborator/commissions/notification-preferences/", NotificationSettingsView.as_view(role=User.Role.COLLABORATOR),
         name="collaborator-commission-notification-preferences"),
]


@transaction.atomic
def _claim_delivery():
    _lock_mail()
    now = timezone.now()
    due = CommissionMailDelivery.objects.filter(
        Q(state=State.PENDING, available_at__lte=now)
        | Q(state__in=(State.CLAIMED, State.SENDING), lease_until__lte=now),
    )
    _cancel_deliveries(due.filter(retry_canceled=True))
    due.filter(attempts__gte=MAX_ATTEMPTS).update(state=State.FAILED, lease_until=None, claim_token=None)
    delivery = due.filter(attempts__lt=MAX_ATTEMPTS).order_by("available_at", "pk").first()
    if delivery is not None:
        delivery.state = State.CLAIMED
        delivery.attempts += 1
        delivery.lease_until = now + timedelta(seconds=30)
        delivery.claim_token = uuid.uuid4()
        delivery.save(update_fields=["state", "attempts", "lease_until", "claim_token"])
    return delivery


def _current_claim(delivery, state):
    return CommissionMailDelivery.objects.filter(pk=delivery.pk, state=state, claim_token=delivery.claim_token)


@sensitive_variables("recipient_email")
@transaction.atomic
def _delivery_address(delivery):
    _lock_mail()
    claim = _current_claim(delivery, State.CLAIMED).filter(lease_until__gt=timezone.now())
    if not claim.exists():
        return None
    # No message body is loaded for delivery, and the email itself is not stored in the outbox.
    from .models import Commission

    commission = Commission.objects.select_related("consumption__collaborator").get(messages__pk=delivery.message_id)
    recipient_email = None
    if _enabled(_global_settings()):
        recipient_email = _recipients(commission).filter(pk=delivery.recipient_id, role=delivery.recipient_role).values_list(
            "email", flat=True,
        ).first()
    if recipient_email is None:
        _cancel_deliveries(claim)
        return None
    # The committed transition admits this attempt. A concurrent opt-out can prevent a retry,
    # but the SMTP operation admitted here may already have started outside the transaction.
    claim.update(state=State.SENDING, lease_until=timezone.now() + timedelta(seconds=max(120, settings.EMAIL_TIMEOUT * 6 + 15)))
    return recipient_email, commission.pk


@transaction.atomic
def _finish_delivery(delivery, *, sent):
    _lock_mail()
    claim = _current_claim(delivery, State.SENDING)
    current = claim.first()
    if current is None:
        return
    finished = {"state": State.SENT if sent else State.FAILED, "lease_until": None, "claim_token": None, "retry_canceled": False}
    if not sent and current.retry_canceled:
        finished["state"] = State.CANCELED
    elif not sent and current.attempts < MAX_ATTEMPTS:
        finished.update(
            state=State.PENDING,
            available_at=timezone.now() + timedelta(minutes=RETRY_MINUTES[current.attempts - 1]),
        )
    claim.update(**finished)


@sensitive_variables("address", "email", "message")
def _send_delivery(delivery):
    address = _delivery_address(delivery)
    if address is None:
        return
    email, commission_id = address
    url = f"{settings.PUBLIC_APP_URL}{WORKSPACE_PATHS[delivery.recipient_role]}/{commission_id}/mensajes"
    sender = settings.DEFAULT_FROM_EMAIL
    domain = parseaddr(sender)[1].rpartition("@")[2] or "llaveextra.local"
    message = EmailMessage(
        "Nuevo mensaje de comisión en Llave Extra",
        f"Tenés un nuevo mensaje en una comisión. Entrá a Llave Extra para leerlo:\n\n{url}",
        sender, [email], headers={"Message-ID": f"<commission-{delivery.pk}@{domain}>"},
    )
    try:
        sent = message.send() == 1
    except (SMTPException, OSError):
        sent = False
    _finish_delivery(delivery, sent=sent)


def process_commission_mail(*, limit=50):
    if connection.in_atomic_block:
        raise RuntimeError("El envío de correo requiere ejecución fuera de una transacción externa.")
    processed = 0
    for _ in range(limit):
        delivery = _claim_delivery()
        if delivery is None:
            break
        _send_delivery(delivery)
        processed += 1
    return processed
