import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone


class ContactChannel(models.TextChoices):
    WHATSAPP = "WHATSAPP", "WhatsApp"
    EMAIL = "EMAIL", "Correo electrónico"


class ConsumptionCase(models.Model):
    class Origin(models.TextChoices):
        CONTACT = "CONTACT", "Contacto"
        LEGACY = "LEGACY", "Consumo anterior"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    origin = models.CharField("Origen", max_length=7, choices=Origin.choices)
    tourist = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="Cliente", on_delete=models.PROTECT)
    provider = models.ForeignKey("providers.Provider", verbose_name="Prestador", on_delete=models.PROTECT)
    collaborator = models.ForeignKey("referrals.CollaboratorProfile", verbose_name="Colaborador", on_delete=models.PROTECT)
    benefit_id = models.UUIDField("Identificador histórico del beneficio", null=True)
    benefit_title = models.CharField("Título histórico", max_length=200, blank=True)
    benefit_demo = models.BooleanField("Demostración", default=False)
    created_at = models.DateTimeField("Fecha de creación", default=timezone.now)
    first_contact_at = models.DateTimeField("Primer contacto", null=True)
    contact_open = models.BooleanField("Contacto abierto", default=False)
    commercial_rate = models.DecimalField("Tasa comercial fijada", max_digits=5, decimal_places=2, null=True)
    commercial_source = models.CharField("Origen de tasa comercial", max_length=8, blank=True)
    legacy_consumption = models.OneToOneField(
        "credits.Consumption", verbose_name="Acreditación histórica", null=True, on_delete=models.PROTECT,
        related_name="commercial_case",
    )

    class Meta:
        verbose_name = "Ficha comercial"
        verbose_name_plural = "Fichas comerciales"
        constraints = [
            models.UniqueConstraint(fields=["tourist", "provider", "benefit_id"], condition=Q(contact_open=True),
                                    name="commercial_one_open_intent"),
            models.CheckConstraint(condition=(
                Q(origin="LEGACY", first_contact_at__isnull=True, contact_open=False,
                  commercial_rate__isnull=True, commercial_source="",
                  legacy_consumption__isnull=False, legacy_consumption_id=models.F("id"))
                | (Q(origin="CONTACT", first_contact_at__isnull=False, benefit_id__isnull=False,
                     commercial_rate__isnull=False, commercial_rate__gte=0, commercial_rate__lte=100,
                     commercial_source__in=("GLOBAL", "BENEFIT"), legacy_consumption__isnull=True)
                   & ~Q(benefit_title=""))
            ), name="commercial_case_origin_complete"),
        ]

    @property
    def legacy_state(self):
        return self.legacy_consumption.state if self.legacy_consumption_id else None


class ContactInteraction(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tourist = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="Cliente", on_delete=models.PROTECT)
    provider = models.ForeignKey("providers.Provider", verbose_name="Prestador", on_delete=models.PROTECT)
    collaborator = models.ForeignKey("referrals.CollaboratorProfile", verbose_name="Colaborador", on_delete=models.PROTECT)
    benefit_id = models.UUIDField("Identificador histórico del beneficio")
    benefit_demo = models.BooleanField("Demostración", default=False)
    channel = models.CharField("Canal", max_length=8, choices=ContactChannel.choices)
    created_at = models.DateTimeField("Fecha", default=timezone.now)
    case = models.ForeignKey(ConsumptionCase, verbose_name="Ficha", null=True, on_delete=models.PROTECT,
                             related_name="interactions")

    class Meta:
        verbose_name = "Interacción de contacto"
        verbose_name_plural = "Interacciones de contacto"
        constraints = [
            models.CheckConstraint(condition=Q(channel__in=ContactChannel.values), name="commercial_contact_channel"),
        ]


class CaseEvent(models.Model):
    class Kind(models.TextChoices):
        CONTACT_STARTED = "CONTACT_STARTED", "Primer contacto"
        CONTACT_REPEATED = "CONTACT_REPEATED", "Contacto repetido"

    case = models.ForeignKey(ConsumptionCase, verbose_name="Ficha", on_delete=models.PROTECT, related_name="events")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="Autor", on_delete=models.PROTECT)
    actor_role = models.CharField("Rol", max_length=20)
    kind = models.CharField("Tipo", max_length=32, choices=Kind.choices)
    created_at = models.DateTimeField("Fecha", default=timezone.now)
    channel = models.CharField("Canal", max_length=8, choices=ContactChannel.choices)
    interaction = models.OneToOneField(ContactInteraction, verbose_name="Interacción", on_delete=models.PROTECT)

    class Meta:
        verbose_name = "Evento de ficha comercial"
        verbose_name_plural = "Eventos de ficha comercial"
        constraints = [
            models.UniqueConstraint(fields=["case"], condition=Q(kind="CONTACT_STARTED"),
                                    name="commercial_case_first_contact"),
        ]


class ContactCommand(models.Model):
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="Autor", on_delete=models.PROTECT)
    key = models.CharField("Clave idempotente", max_length=128)
    fingerprint = models.CharField("Huella de la solicitud", max_length=64)
    interaction = models.OneToOneField(ContactInteraction, verbose_name="Interacción", on_delete=models.PROTECT)

    class Meta:
        verbose_name = "Comando de contacto"
        verbose_name_plural = "Comandos de contacto"
        constraints = [
            models.UniqueConstraint(fields=["actor", "key"], name="commercial_contact_command_key"),
        ]

class VisitVerification(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tourist = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="Cliente", on_delete=models.PROTECT)
    provider = models.ForeignKey("providers.Provider", verbose_name="Prestador", on_delete=models.PROTECT)
    collaborator = models.ForeignKey("referrals.CollaboratorProfile", verbose_name="Colaborador", null=True, on_delete=models.PROTECT)
    benefit_id = models.UUIDField("Identificador histórico del beneficio", null=True)
    benefit_title = models.CharField("Título histórico", max_length=200, blank=True)
    demo = models.BooleanField("Demostración", default=False)
    created_at = models.DateTimeField("Fecha", default=timezone.now)
    case = models.OneToOneField(ConsumptionCase, verbose_name="Ficha", null=True, on_delete=models.PROTECT, related_name="verification")
    credit = models.OneToOneField("credits.Consumption", verbose_name="Acreditación", null=True, on_delete=models.PROTECT, related_name="verification")
    repeat_visit = models.BooleanField("Visita adicional", default=False)
    annulled_at = models.DateTimeField("Fecha de anulación", null=True)
    annulled_by = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="Anulado por", null=True, on_delete=models.PROTECT, related_name="annulled_verifications")
    annul_reason = models.TextField("Motivo", blank=True)

    class Meta:
        verbose_name = "Verificación de visita"
        verbose_name_plural = "Verificaciones de visitas"
        constraints = [
            models.CheckConstraint(condition=Q(repeat_visit=True, credit__isnull=True) | Q(repeat_visit=False, credit__isnull=False), name="visit_credit_complete"),
            models.CheckConstraint(condition=Q(annulled_at__isnull=True, annulled_by__isnull=True, annul_reason="") | (Q(annulled_at__isnull=False, annulled_by__isnull=False) & ~Q(annul_reason="")), name="visit_annul_complete"),
        ]


class CommercialMode(models.Model):
    class Mode(models.TextChoices):
        LEGACY = "LEGACY", "Preparación"
        ACTIVE = "ACTIVE", "Activo"
        PAUSED = "PAUSED", "Pausado"

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    mode = models.CharField("Modo", max_length=6, choices=Mode.choices, default=Mode.LEGACY)
    revision = models.UUIDField("Revisión", default=uuid.uuid4, editable=False)

    class Meta:
        verbose_name = "Modo de consumos comerciales"
        constraints = [
            models.CheckConstraint(condition=Q(id=1, mode__in=("LEGACY", "ACTIVE", "PAUSED")), name="commercial_mode_singleton"),
        ]


class BenefitInteraction(models.Model):
    class Kind(models.TextChoices):
        BENEFIT_VIEW = "BENEFIT_VIEW", "Vista de beneficio"
        COLLABORATOR_QR_OPEN = "COLLABORATOR_QR_OPEN", "Apertura de QR de colaborador"
        PROVIDER_QR_SCAN = "PROVIDER_QR_SCAN", "Escaneo de QR de prestador"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tourist = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="Cliente", null=True, on_delete=models.PROTECT)
    provider = models.ForeignKey("providers.Provider", verbose_name="Prestador", null=True, on_delete=models.PROTECT)
    collaborator = models.ForeignKey("referrals.CollaboratorProfile", verbose_name="Colaborador", null=True, on_delete=models.PROTECT)
    benefit_id = models.UUIDField("Beneficio", null=True)
    kind = models.CharField("Tipo", max_length=20, choices=Kind.choices)
    key = models.UUIDField("Clave de evento")
    demo = models.BooleanField("Demostración", default=False)
    created_at = models.DateTimeField("Fecha", default=timezone.now)

    class Meta:
        verbose_name = "Interacción de beneficio"
        verbose_name_plural = "Interacciones de beneficios"
        constraints = [
            models.UniqueConstraint(fields=["tourist", "key"], nulls_distinct=False, name="activity_event_actor_key"),
            models.CheckConstraint(condition=(
                Q(kind="BENEFIT_VIEW", provider__isnull=False, benefit_id__isnull=False)
                & (Q(collaborator__isnull=True) | Q(tourist__isnull=False))
                | Q(kind="COLLABORATOR_QR_OPEN", tourist__isnull=False, collaborator__isnull=False, provider__isnull=True, benefit_id__isnull=True)
                | Q(kind="PROVIDER_QR_SCAN", tourist__isnull=False, provider__isnull=False, benefit_id__isnull=True)
            ), name="activity_event_scope"),
        ]
        indexes = [models.Index(fields=["kind", "created_at"], name="activity_kind_date_idx")]
