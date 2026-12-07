import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone


class CommissionMailSettings(models.Model):
    singleton = models.PositiveSmallIntegerField("Configuración global", primary_key=True, default=1, editable=False)
    enabled = models.BooleanField("Avisos habilitados", default=True)
    version = models.UUIDField("Versión", default=uuid.uuid4, editable=False)

    class Meta:
        verbose_name = "Configuración de avisos de comisiones"
        verbose_name_plural = "Configuración de avisos de comisiones"
        constraints = [models.CheckConstraint(condition=Q(singleton=1), name="commission_mail_singleton")]


class CommissionMailPreference(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, verbose_name="Usuario", on_delete=models.CASCADE, primary_key=True,
        related_name="commission_mail_preference",
    )
    enabled = models.BooleanField("Recibir avisos", default=True)
    version = models.UUIDField("Versión", default=uuid.uuid4, editable=False)

    class Meta:
        verbose_name = "Preferencia de avisos de comisiones"
        verbose_name_plural = "Preferencias de avisos de comisiones"


class CommissionMailDelivery(models.Model):
    class State(models.TextChoices):
        PENDING = "PENDING", "Pendiente"
        CLAIMED = "CLAIMED", "Reservado"
        SENDING = "SENDING", "En curso"
        SENT = "SENT", "Enviado"
        FAILED = "FAILED", "Fallido"
        CANCELED = "CANCELED", "Cancelado"

    id = models.UUIDField("Identificador", primary_key=True, default=uuid.uuid4, editable=False)
    message = models.ForeignKey(
        "commissions.CommissionMessage", verbose_name="Mensaje", on_delete=models.CASCADE, related_name="mail_deliveries",
    )
    # A FK check would take a User key-share lock after Commission while the recipient may
    # already hold their User FOR UPDATE and wait for the same Commission. The worker checks
    # the live recipient and their authorized relation before every send.
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL, verbose_name="Destinatario", on_delete=models.CASCADE, db_constraint=False,
    )
    recipient_role = models.CharField("Rol destinatario", max_length=16)
    state = models.CharField("Estado", max_length=8, choices=State.choices, default=State.PENDING)
    attempts = models.PositiveSmallIntegerField("Intentos", default=0)
    available_at = models.DateTimeField("Próximo intento", default=timezone.now)
    lease_until = models.DateTimeField("En curso hasta", null=True)
    claim_token = models.UUIDField("Identificador de intento", null=True, editable=False)
    retry_canceled = models.BooleanField("Reintento cancelado", default=False)

    class Meta:
        verbose_name = "Aviso de mensaje de comisión"
        verbose_name_plural = "Avisos de mensajes de comisiones"
        indexes = [
            models.Index(fields=["state", "available_at"], name="commission_mail_ready_idx"),
            models.Index(fields=["recipient", "state"], name="commission_mail_recipient_idx"),
        ]
        constraints = [
            models.UniqueConstraint(fields=["message", "recipient"], name="commission_mail_unique_recipient"),
            models.CheckConstraint(
                condition=Q(recipient_role__in=("PROVIDER", "COLLABORATOR")), name="commission_mail_recipient_role",
            ),
            models.CheckConstraint(
                condition=(
                    Q(state__in=("CLAIMED", "SENDING"), lease_until__isnull=False, claim_token__isnull=False)
                    | (~Q(state__in=("CLAIMED", "SENDING")) & Q(lease_until__isnull=True, claim_token__isnull=True))
                ),
                name="commission_mail_lease_consistent",
            ),
            models.CheckConstraint(
                condition=Q(retry_canceled=False) | Q(state="SENDING"), name="commission_mail_retry_cancel_state",
            ),
        ]
