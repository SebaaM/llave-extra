from django.urls import path

from .views import (
    BenefitViewEventView,
    ContactView,
    ProviderScanEventView,
    VisitOptionsView,
    VisitVerifyView,
)

urlpatterns = [
    path("activity/view/", BenefitViewEventView.as_view(), name="benefit-view-event"),
    path("activity/scan/", ProviderScanEventView.as_view(), name="provider-scan-event"),
    path("contacts/", ContactView.as_view(), name="commercial-contact"),
    path("verify/", VisitVerifyView.as_view(), name="visit-verify"),
    path("options/", VisitOptionsView.as_view(), name="visit-options"),
]
