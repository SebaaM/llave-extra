import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q


class CommissionState(models.TextChoices):
    AWAITING_PROVIDER = "AWAITING_PROVIDER", "Falta verificación del Prestador"
    TO_PAY = "TO_PAY", "A pagar comisión"
    COMPLETED = "COMPLETED", "Completado"
    NO_COMMISSION = "NO_COMMISSION", "Sin comisión"
    ANNULLED = "ANNULLED", "Anulado"
    HISTORICAL = "HISTORICAL", "Histórico"
    DEMO = "DEMO", "Demostración"


class CommissionRule(models.Model):
    provider = models.OneToOneField(
        "providers.Provider", verbose_name="Prestador", null=True, blank=True, on_delete=models.CASCADE,
    )
    rate = models.DecimalField("Porcentaje", max_digits=5, decimal_places=2)
    version = models.UUIDField("Versión", default=uuid.uuid4, editable=False)

    class Meta:
        verbose_name = "Regla de comisión"
        verbose_name_plural = "Reglas de comisión"
        constraints = [
            models.UniqueConstraint(
                fields=["provider"], nulls_distinct=False, name="commission_rule_unique_scope",
            ),
            models.CheckConstraint(
                condition=Q(rate__gte=0, rate__lte=100), name="commission_rule_rate_range",
            ),
        ]


class BenefitCommissionRule(models.Model):
    benefit = models.OneToOneField(
        "providers.Benefit", verbose_name="Beneficio", primary_key=True, on_delete=models.CASCADE,
    )
    rate = models.PositiveSmallIntegerField("Porcentaje", null=True)
    commissionable = models.BooleanField("Comisionable", default=False)
    commercial_rate = models.PositiveSmallIntegerField("Porcentaje comercial", null=True)
    commercial_version = models.UUIDField("Versión comercial", null=True, editable=False)
    version = models.UUIDField("Versión", default=uuid.uuid4, null=True, editable=False)

    class Meta:
        verbose_name = "Regla de comisión del beneficio"
        verbose_name_plural = "Reglas de comisión de beneficios"
        constraints = [
            models.CheckConstraint(
                condition=Q(rate__isnull=True) | Q(rate__in=(3, 7, 10)), name="benefit_commission_rate_valid",
            ),
            models.CheckConstraint(
                condition=Q(commercial_rate__isnull=True) | Q(commercial_rate__in=(3, 7, 10)),
                name="benefit_commercial_rate_valid",
            ),
        ]


class PaymentDeadline(models.TextChoices):
    AFTER_48H = "AFTER_48H", "48 horas"
    AFTER_7D = "AFTER_7D", "7 días"
    MAXIMUM = "MAXIMUM", "Plazo máximo"


class CommissionPaymentPolicy(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    due_days = models.PositiveSmallIntegerField("Máximo de días", default=30)
    version = models.UUIDField("Versión", default=uuid.uuid4, editable=False)

    class Meta:
        verbose_name = "Política de plazo de comisión"
        verbose_name_plural = "Políticas de plazo de comisión"
        constraints = [
            models.CheckConstraint(condition=Q(id=1, due_days__gt=0), name="commission_payment_policy_singleton"),
        ]


class Commission(models.Model):
    case = models.OneToOneField(
        "consumptions.ConsumptionCase", verbose_name="Consumo", on_delete=models.PROTECT,
        primary_key=True, related_name="commission", db_column="consumption_id",
    )
    state = models.CharField(
        "Estado", max_length=24, choices=CommissionState.choices, default=CommissionState.AWAITING_PROVIDER,
    )
    incident = models.BooleanField("Incidencia abierta", default=False)
    verified_rate = models.DecimalField("Porcentaje al validar", max_digits=5, decimal_places=2, null=True, editable=False)
    verified_source = models.CharField("Origen al validar", max_length=8, blank=True, editable=False)
    declaration = models.ForeignKey(
        "CommissionEvent", verbose_name="Declaración vigente", null=True, on_delete=models.PROTECT, related_name="+",
    )
    approval = models.ForeignKey(
        "CommissionEvent", verbose_name="Aprobación vigente", null=True, on_delete=models.PROTECT, related_name="+",
    )
    payment = models.ForeignKey(
        "CommissionEvent", verbose_name="Informe vigente", null=True, on_delete=models.PROTECT, related_name="+",
    )
    last_event = models.ForeignKey(
        "CommissionEvent", verbose_name="Último evento", null=True, on_delete=models.PROTECT, related_name="+",
    )

    class Meta:
        verbose_name = "Comisión"
        verbose_name_plural = "Comisiones"
        indexes = [models.Index(fields=["state"], name="commission_state_idx")]
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(verified_rate__isnull=True, verified_source="")
                    | Q(verified_rate__isnull=False, verified_rate__gte=0, verified_rate__lte=100,
                        verified_source__in=("GLOBAL", "BENEFIT"))
                ),
                name="commission_verified_rate_valid",
            ),
            models.CheckConstraint(
                condition=(
                    Q(state="AWAITING_PROVIDER", declaration__isnull=True, approval__isnull=True, payment__isnull=True)
                    | Q(state="NO_COMMISSION", declaration__isnull=False, payment__isnull=True)
                    | Q(state="TO_PAY", declaration__isnull=False)
                    | Q(state="COMPLETED", declaration__isnull=False)
                    | Q(state="ANNULLED")
                ),
                name="commission_state_consistent",
            ),
            models.CheckConstraint(
                condition=Q(payment__isnull=True) | Q(approval__isnull=False) | Q(state="ANNULLED"),
                name="commission_payment_requires_approval",
            ),
        ]


class EventKind(models.TextChoices):
    VERIFIED = "VERIFIED", "Consumo verificado"
    DECLARED = "DECLARED", "Declaración del Prestador"
    CORRECTION_REQUESTED = "CORRECTION_REQUESTED", "Corrección solicitada"
    APPROVED = "APPROVED", "Comisión aprobada"
    CLOSED_NO_COMMISSION = "CLOSED_NO_COMMISSION", "Cerrado sin comisión"
    PAYMENT_REPORTED = "PAYMENT_REPORTED", "Pago informado"
    LATE_PAYMENT_REPORTED = "LATE_PAYMENT_REPORTED", "Pago tardío informado"
    RECEIPT_CONFIRMED = "RECEIPT_CONFIRMED", "Recepción confirmada por el Colaborador"
    PAYMENT_RECONCILED = "PAYMENT_RECONCILED", "Pago verificado"
    REOPENED = "REOPENED", "Devuelto a revisión"
    REPORT_REJECTED = "REPORT_REJECTED", "Informe rechazado"
    INCIDENT_OPENED = "INCIDENT_OPENED", "Incidencia abierta"
    INCIDENT_CLOSED = "INCIDENT_CLOSED", "Incidencia cerrada"
    ANNULLED = "ANNULLED", "Consumo anulado"
    BANK_REVEALED = "BANK_REVEALED", "Datos bancarios consultados"
    VISIT_ANNULLED = "VISIT_ANNULLED", "Verificación presencial anulada"


class Outcome(models.TextChoices):
    CONSUMED = "CONSUMED", "Se concretó"
    NOT_CONSUMED = "NOT_CONSUMED", "No consumió"
    NOT_RECEIVED = "NOT_RECEIVED", "No fue recibido"
    NO_RESPONSE = "NO_RESPONSE", "Sin respuesta"


class RuleSource(models.TextChoices):
    GLOBAL = "GLOBAL", "Regla global"
    PROVIDER = "PROVIDER", "Excepción del Prestador"
    BENEFIT = "BENEFIT", "Regla del beneficio"


class CommissionEvent(models.Model):
    commission = models.ForeignKey(
        Commission, verbose_name="Comisión", on_delete=models.PROTECT, related_name="events",
    )
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="Autor", on_delete=models.PROTECT)
    actor_name = models.CharField("Nombre registrado del autor", max_length=301)
    kind = models.CharField("Tipo", max_length=32, choices=EventKind.choices)
    created_at = models.DateTimeField("Fecha")
    reason = models.TextField("Motivo", blank=True)
    basis = models.ForeignKey(
        "self", verbose_name="Evento de origen", null=True, on_delete=models.PROTECT, related_name="+",
    )
    outcome = models.CharField("Resultado declarado", max_length=16, choices=Outcome.choices, blank=True)
    currency = models.CharField("Moneda", max_length=3, default="ARS")
    amount = models.DecimalField("Importe en ARS", max_digits=14, decimal_places=2, null=True)
    base_amount = models.DecimalField("Base aprobada en ARS", max_digits=14, decimal_places=2, null=True)
    rate = models.DecimalField("Porcentaje aplicado", max_digits=5, decimal_places=2, null=True)
    rule_source = models.CharField("Origen de la regla", max_length=8, choices=RuleSource.choices, blank=True)
    bank_version = models.UUIDField("Versión del dato bancario", null=True)
    date = models.DateField("Fecha informada del pago", null=True)
    reference = models.CharField("Referencia de la operación", max_length=120, blank=True)
    deadline_choice = models.CharField("Plazo elegido", max_length=12, choices=PaymentDeadline.choices, blank=True)
    deadline_days = models.PositiveSmallIntegerField("Días fijados", null=True)
    deadline_policy_version = models.UUIDField("Versión de política de plazo", null=True)
    service_end_at = models.DateTimeField("Finalización de actividad", null=True)
    due_at = models.DateTimeField("Vencimiento de pago", null=True)
    transferred_at = models.DateTimeField("Fecha y hora de transferencia", null=True)
    receipt_checked = models.BooleanField("Comprobante cotejado", default=False)
    receipt_confirmed = models.BooleanField("Recepción confirmada", default=False)

    class Meta:
        verbose_name = "Evento de comisión"
        verbose_name_plural = "Eventos de comisión"
        indexes = [models.Index(fields=["commission", "id"], name="commission_event_order_idx")]
        constraints = [
            models.UniqueConstraint(fields=["basis"], condition=Q(kind="RECEIPT_CONFIRMED"),
                                    name="commission_one_receipt_per_payment"),
            models.CheckConstraint(condition=~Q(kind="RECEIPT_CONFIRMED") | Q(basis__isnull=False),
                                   name="commission_receipt_requires_payment"),
            models.CheckConstraint(
                condition=Q(deadline_choice="", deadline_days__isnull=True, deadline_policy_version__isnull=True, service_end_at__isnull=True, due_at__isnull=True)
                | (Q(deadline_choice__in=PaymentDeadline.values, deadline_days__gt=0, deadline_days__isnull=False,
                     deadline_policy_version__isnull=False, service_end_at__isnull=False)
                   & (Q(kind="DECLARED", due_at__isnull=True) | Q(kind="APPROVED", due_at__isnull=False))),
                name="commission_deadline_complete",
            ),
            models.CheckConstraint(condition=Q(kind__in=EventKind.values), name="commission_event_kind_valid"),
            models.CheckConstraint(condition=Q(currency="ARS"), name="commission_event_uses_ars"),
            models.CheckConstraint(
                condition=Q(amount__isnull=True) | Q(amount__gte=0),
                name="commission_event_amount_nonnegative",
            ),
            models.CheckConstraint(
                condition=~Q(kind="DECLARED")
                | Q(outcome="CONSUMED", amount__isnull=False)
                | Q(outcome__in=("NOT_CONSUMED", "NOT_RECEIVED", "NO_RESPONSE"), amount__isnull=True),
                name="commission_declaration_complete",
            ),
            models.CheckConstraint(
                condition=~Q(kind="APPROVED") | (
                    Q(basis__isnull=False, amount__isnull=False, base_amount__gte=0, base_amount__isnull=False,
                      rate__gte=0, rate__lte=100, rate__isnull=False, rule_source__in=RuleSource.values)
                    & (Q(amount=0) | Q(bank_version__isnull=False))
                ),
                name="commission_approval_complete",
            ),
            models.CheckConstraint(
                condition=~Q(kind__in=["PAYMENT_REPORTED", "LATE_PAYMENT_REPORTED"]) | (
                    Q(basis__isnull=False, date__isnull=False, amount__gt=0, amount__isnull=False) & ~Q(reference="")
                ),
                name="commission_payment_report_complete",
            ),
            models.CheckConstraint(
                condition=~Q(kind="PAYMENT_RECONCILED")
                | Q(basis__isnull=False, receipt_checked=True, receipt_confirmed=True),
                name="commission_reconciliation_complete",
            ),
        ]


class PaymentReference(models.Model):
    provider = models.ForeignKey("providers.Provider", verbose_name="Prestador", on_delete=models.PROTECT)
    commission = models.ForeignKey(Commission, verbose_name="Comisión", on_delete=models.PROTECT)
    reference = models.CharField("Referencia de la operación", max_length=120)

    class Meta:
        verbose_name = "Referencia de pago de comisión"
        verbose_name_plural = "Referencias de pago de comisión"
        constraints = [
            models.UniqueConstraint(fields=["provider", "reference"], name="commission_reference_unique_provider"),
        ]


class CommissionCommand(models.Model):
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="Usuario", on_delete=models.PROTECT)
    key = models.CharField("Clave idempotente", max_length=128)
    fingerprint = models.CharField("Huella de solicitud", max_length=64)
    response = models.JSONField("Resultado")

    class Meta:
        verbose_name = "Comando de comisiones"
        verbose_name_plural = "Comandos de comisiones"
        constraints = [models.UniqueConstraint(fields=["actor", "key"], name="commission_command_unique_actor_key")]


class CommissionMessage(models.Model):
    commission = models.ForeignKey(
        Commission, verbose_name="Comisión", on_delete=models.PROTECT, related_name="messages",
    )
    author = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="Autor", on_delete=models.PROTECT)
    author_name = models.CharField("Nombre registrado del autor", max_length=301)
    author_role = models.CharField("Rol registrado del autor", max_length=12)
    text = models.TextField("Mensaje")
    created_at = models.DateTimeField("Fecha", auto_now_add=True)

    class Meta:
        verbose_name = "Mensaje de comisión"
        verbose_name_plural = "Mensajes de comisión"
        indexes = [models.Index(fields=["commission", "id"], name="commission_message_order_idx")]
        constraints = [
            models.CheckConstraint(
                condition=Q(author_role__in=("ADMIN", "PROVIDER", "COLLABORATOR")),
                name="commission_message_author_role",
            ),
        ]


class CommissionMessageRead(models.Model):
    commission = models.ForeignKey(Commission, verbose_name="Comisión", on_delete=models.PROTECT)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="Lector", on_delete=models.PROTECT)
    last_message = models.ForeignKey(CommissionMessage, verbose_name="Último mensaje leído", on_delete=models.PROTECT)

    class Meta:
        verbose_name = "Lectura de mensajes de comisión"
        verbose_name_plural = "Lecturas de mensajes de comisión"
        constraints = [
            models.UniqueConstraint(fields=["commission", "user"], name="commission_message_read_user"),
        ]


class CommissionMessageSeen(models.Model):
    message = models.ForeignKey(CommissionMessage, verbose_name="Mensaje", on_delete=models.PROTECT)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="Lector", on_delete=models.PROTECT)

    class Meta:
        verbose_name = "Mensaje de comisión leído"
        verbose_name_plural = "Mensajes de comisión leídos"
        constraints = [
            models.UniqueConstraint(fields=["message", "user"], name="commission_message_seen_user"),
        ]


class CommissionFollowUp(models.Model):
    commission = models.OneToOneField(
        Commission, verbose_name="Comisión", on_delete=models.PROTECT, related_name="follow_up", primary_key=True,
    )
    review_on = models.DateField("Próxima revisión", null=True, db_index=True)
    version = models.UUIDField("Versión", default=uuid.uuid4, editable=False)

    class Meta:
        verbose_name = "Seguimiento interno de comisión"
        verbose_name_plural = "Seguimientos internos de comisión"


class CommissionNote(models.Model):
    follow_up = models.ForeignKey(
        CommissionFollowUp, verbose_name="Seguimiento", on_delete=models.PROTECT, related_name="notes",
    )
    author = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="Autor", on_delete=models.PROTECT)
    author_name = models.CharField("Nombre registrado del autor", max_length=301)
    text = models.TextField("Nota privada")
    created_at = models.DateTimeField("Fecha", auto_now_add=True)

    class Meta:
        verbose_name = "Nota privada de comisión"
        verbose_name_plural = "Notas privadas de comisión"
        indexes = [models.Index(fields=["follow_up", "id"], name="commission_note_order_idx")]


from .notification_models import (  # noqa: E402, F401
    CommissionMailDelivery,
    CommissionMailPreference,
    CommissionMailSettings,
)
