import uuid

from django.conf import settings
from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateRangeField, RangeOperators
from django.db import models
from django.db.models import F, Q, Value


class NetworkPlan(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField("Nombre", max_length=160)
    months = models.PositiveSmallIntegerField("Meses", choices=[(n, str(n)) for n in (1, 3, 6, 12)])
    price = models.DecimalField("Precio ARS", max_digits=12, decimal_places=2)
    active = models.BooleanField("Activo", default=True)
    revision = models.PositiveIntegerField("Revisión", default=1)

    class Meta:
        verbose_name = "Plan de adhesión"
        verbose_name_plural = "Planes de adhesión"
        constraints = [
            models.CheckConstraint(condition=Q(months__in=(1, 3, 6, 12)), name="network_plan_months"),
            models.CheckConstraint(condition=Q(price__gt=0), name="network_plan_positive_price"),
        ]


class NetworkPlanRevision(models.Model):
    plan = models.ForeignKey(NetworkPlan, on_delete=models.PROTECT, verbose_name="Plan")
    revision = models.PositiveIntegerField("Revisión")
    name = models.CharField("Nombre", max_length=160)
    months = models.PositiveSmallIntegerField("Meses")
    price = models.DecimalField("Precio ARS", max_digits=12, decimal_places=2)
    active = models.BooleanField("Activo")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, verbose_name="Administrador")
    created_at = models.DateTimeField("Registro", auto_now_add=True)

    class Meta:
        verbose_name = "Revisión de plan"
        verbose_name_plural = "Revisiones de planes"
        constraints = [models.UniqueConstraint(fields=["plan", "revision"], name="network_plan_revision_once")]


class NetworkEnrollmentPeriod(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    provider = models.ForeignKey("providers.Provider", on_delete=models.PROTECT, verbose_name="Prestador")
    plan = models.ForeignKey(NetworkPlan, on_delete=models.PROTECT, verbose_name="Plan")
    plan_name = models.CharField("Nombre contratado", max_length=160)
    months = models.PositiveSmallIntegerField("Meses contratados")
    price = models.DecimalField("Precio contratado ARS", max_digits=12, decimal_places=2)
    starts_on = models.DateField("Inicio inclusive")
    ends_on = models.DateField("Fin exclusivo")
    paid_on = models.DateField("Fecha de cobro")
    reference = models.CharField("Referencia de cobro", max_length=160)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, verbose_name="Administrador")
    created_at = models.DateTimeField("Registro", auto_now_add=True)

    class Meta:
        verbose_name = "Período de adhesión"
        verbose_name_plural = "Períodos de adhesión"
        ordering = ["starts_on", "id"]
        constraints = [
            models.CheckConstraint(condition=Q(ends_on__gt=F("starts_on")), name="network_period_dates"),
            models.CheckConstraint(condition=Q(months__in=(1, 3, 6, 12), price__gt=0), name="network_period_snapshot"),
            models.UniqueConstraint(fields=["provider", "reference"], name="network_payment_reference"),
            models.CheckConstraint(condition=~Q(reference=""), name="network_period_reference_required"),
            ExclusionConstraint(name="network_period_no_overlap", expressions=[
                ("provider", RangeOperators.EQUAL),
                (models.Func(F("starts_on"), F("ends_on"), Value("[)"), function="DATERANGE",
                             output_field=DateRangeField()), RangeOperators.OVERLAPS),
            ]),
        ]


class NetworkTerms(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    version = models.CharField("Versión", max_length=80, unique=True)
    text = models.TextField("Condiciones")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, verbose_name="Administrador")
    created_at = models.DateTimeField("Registro", auto_now_add=True)
    published_at = models.DateTimeField("Publicación", null=True)

    class Meta:
        verbose_name = "Condiciones de adhesión"
        verbose_name_plural = "Versiones de condiciones"


class NetworkTermsAcceptance(models.Model):
    provider = models.ForeignKey("providers.Provider", on_delete=models.PROTECT, verbose_name="Prestador")
    terms = models.ForeignKey(NetworkTerms, on_delete=models.PROTECT, verbose_name="Condiciones")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, verbose_name="Titular")
    accepted_at = models.DateTimeField("Fecha de aceptación", auto_now_add=True)

    class Meta:
        verbose_name = "Aceptación de condiciones"
        verbose_name_plural = "Aceptaciones de condiciones"
        constraints = [models.UniqueConstraint(fields=["provider", "terms"], name="network_terms_once")]


class NetworkPolicy(models.Model):
    singleton = models.PositiveSmallIntegerField(primary_key=True, default=1)
    enforced = models.BooleanField("Exigir adhesión", default=False)
    revision = models.PositiveIntegerField("Revisión", default=1)
    terms = models.ForeignKey(NetworkTerms, null=True, on_delete=models.PROTECT, verbose_name="Condiciones exigidas")

    class Meta:
        verbose_name = "Política de adhesión"
        constraints = [
            models.CheckConstraint(condition=Q(singleton=1), name="network_policy_singleton"),
            models.CheckConstraint(condition=Q(enforced=False) | Q(terms__isnull=False), name="network_policy_terms"),
        ]


class TermsAcceptanceCommand(models.Model):
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, verbose_name="Titular")
    key = models.CharField("Clave de envío", max_length=128)
    acceptance = models.ForeignKey(NetworkTermsAcceptance, on_delete=models.PROTECT, verbose_name="Aceptación")

    class Meta:
        verbose_name = "Envío de aceptación"
        constraints = [models.UniqueConstraint(fields=["actor", "key"], name="network_acceptance_command_once")]
