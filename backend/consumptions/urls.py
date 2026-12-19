from django.urls import path

from .views import ContactView, VisitOptionsView, VisitVerifyView

urlpatterns = [
    path("contacts/", ContactView.as_view(), name="commercial-contact"),
    path("verify/", VisitVerifyView.as_view(), name="visit-verify"),
    path("options/", VisitOptionsView.as_view(), name="visit-options"),
]
