from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import migrations, models
from django.db.models import Q


class Migration(migrations.Migration):
    dependencies = [("providers", "0008_limit_featured_benefits")]

    operations = [
        migrations.AddField(
            model_name="provider",
            name="latitude",
            field=models.DecimalField("Latitud", max_digits=8, decimal_places=5, null=True, blank=True,
                                      validators=[MinValueValidator(-90), MaxValueValidator(90)]),
        ),
        migrations.AddField(
            model_name="provider",
            name="longitude",
            field=models.DecimalField("Longitud", max_digits=8, decimal_places=5, null=True, blank=True,
                                      validators=[MinValueValidator(-180), MaxValueValidator(180)]),
        ),
        migrations.AddConstraint(
            model_name="provider",
            constraint=models.CheckConstraint(
                condition=(Q(latitude__isnull=True, longitude__isnull=True)
                           | Q(latitude__isnull=False, longitude__isnull=False,
                               latitude__gte=-90, latitude__lte=90, longitude__gte=-180, longitude__lte=180)),
                name="provider_coordinates_pair_in_range",
                violation_error_message="Indicá latitud y longitud válidas juntas.",
            ),
        ),
    ]
