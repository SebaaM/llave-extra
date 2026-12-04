import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("administration", "0002_invitationdelivery"),
        ("providers", "0008_limit_featured_benefits"),
    ]

    operations = [
        migrations.CreateModel(
            name="HomeProposalConfig",
            fields=[
                ("singleton", models.PositiveSmallIntegerField(
                    default=1, editable=False, primary_key=True, serialize=False, verbose_name="Identificador",
                )),
                ("revision", models.PositiveBigIntegerField(default=0, editable=False, verbose_name="Revisión")),
                ("benefit_1", models.ForeignKey(
                    blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+",
                    to="providers.benefit", verbose_name="Primera propuesta",
                )),
                ("benefit_2", models.ForeignKey(
                    blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+",
                    to="providers.benefit", verbose_name="Segunda propuesta",
                )),
                ("benefit_3", models.ForeignKey(
                    blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+",
                    to="providers.benefit", verbose_name="Tercera propuesta",
                )),
            ],
            options={
                "verbose_name": "Selección de propuestas del inicio",
                "verbose_name_plural": "Selecciones de propuestas del inicio",
                "constraints": [
                    models.CheckConstraint(condition=models.Q(singleton=1), name="home_proposal_config_singleton"),
                    *[
                        models.CheckConstraint(
                            condition=models.Q(**{f"benefit_{a}__isnull": True})
                            | models.Q(**{f"benefit_{b}__isnull": True})
                            | ~models.Q(**{f"benefit_{a}": models.F(f"benefit_{b}")}),
                            name=f"home_proposal_slots_{a}_{b}_distinct",
                        )
                        for a, b in ((1, 2), (1, 3), (2, 3))
                    ],
                ],
            },
        ),
    ]
