from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from consumptions.views import VisitAnnulView
from credits.views import ConsumptionOptionsView, ReferredConsumptionView

from .contact import ContactView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/health/", include("config.health_urls")),
    path("api/v1/admin/visit-verifications/<uuid:verification_id>/annul/", VisitAnnulView.as_view()),
    path("api/v1/contact/", ContactView.as_view(), name="contact"),
    path("api/v1/auth/", include("accounts.urls")),
    path("api/v1/", include("referrals.urls")),
    path("api/v1/", include("providers.urls")),
    path("api/v1/", include("memberships.urls")),
    path("api/v1/", include("credits.urls")),
    path("api/v1/shop/", include("shop.urls")),
    path("api/v1/", include("administration.urls")),
    path("api/v1/", include("commissions.urls")),
    path("api/v1/", include("commissions.collaborator")),
    path("api/v2/consumptions/", ReferredConsumptionView.as_view()),
    path("api/v2/consumptions/options/", ConsumptionOptionsView.as_view()),
    path("api/v3/consumptions/", include("consumptions.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
]
