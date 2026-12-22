import binascii
import uuid
import zlib
from contextlib import contextmanager

from django.conf import settings
from django.core import signing
from django.db import transaction
from django.db.models import F
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.models import User

from .models import CollaboratorProfile, FolderAccess

QR_SALT = "llave-extra.collaborator-referral.v1"
QR_V2_SALT = "llave-extra.collaborator-referral.v2"
QR_V2_PREFIX = "r2."


def sign_qr(profile: CollaboratorProfile) -> str:
    signer = signing.Signer(key=settings.QR_SIGNING_KEY, salt=QR_V2_SALT)
    return QR_V2_PREFIX + signer.sign_object({"id": str(profile.pk), "v": profile.qr_version}, compress=False)


def parse_qr(token: str) -> tuple[str, int]:
    try:
        if not isinstance(token, str):
            raise ValueError
        if token.startswith(QR_V2_PREFIX):
            data = signing.Signer(key=settings.QR_SIGNING_KEY, salt=QR_V2_SALT).unsign_object(token[len(QR_V2_PREFIX):])
        else:
            data = signing.loads(token, key=settings.QR_SIGNING_KEY, salt=QR_SALT)
        if (not isinstance(data, dict) or set(data) != {"id", "v"}
                or type(data["v"]) is not int or data["v"] < 1 or not isinstance(data["id"], str)):
            raise ValueError
        profile_id = str(uuid.UUID(data["id"]))
        if profile_id != data["id"]:
            raise ValueError
        return profile_id, data["v"]
    except (signing.BadSignature, ValueError, TypeError, KeyError, binascii.Error, zlib.error):
        raise ValidationError({"token": "Referencia inválida"}) from None


def active_folder_access(user: User, profile: CollaboratorProfile) -> bool:
    """E3 visibility gate: evaluate current roles, enabled state and version in the database."""
    if not user.is_authenticated or not user.pk:
        return False
    return FolderAccess.objects.filter(
        tourist_id=user.pk, tourist__is_active=True, tourist__role=User.Role.TOURIST,
        collaborator_id=profile.pk, collaborator__enabled=True,
        collaborator__user__is_active=True, collaborator__user__role=User.Role.COLLABORATOR,
        qr_version=F("collaborator__qr_version"),
    ).exists()


@contextmanager
def locked_folder_access(user: User, profile_id):
    """E4 gate: keep profile row locked through the caller's transaction."""
    if not user.is_authenticated or not user.pk:
        raise PermissionDenied("Acceso a carpeta no autorizado")
    with transaction.atomic():
        User.objects.select_for_update().get(pk=user.pk)
        profile = CollaboratorProfile.objects.select_for_update(of=("self",)).select_related("user").filter(pk=profile_id).first()
        if profile is None or not active_folder_access(user, profile):
            raise PermissionDenied("Acceso a carpeta no autorizado")
        yield profile


def redeem_qr(user: User, raw: str, event_key=None) -> FolderAccess:
    if not user.is_authenticated or not user.pk:
        raise PermissionDenied("Solo turistas activos pueden acceder")
    profile_id, version = parse_qr(raw)
    with transaction.atomic():
        locked_user = User.objects.select_for_update().get(pk=user.pk)
        if not locked_user.is_active or locked_user.role != User.Role.TOURIST:
            raise PermissionDenied("Solo turistas activos pueden acceder")
        profile = CollaboratorProfile.objects.select_for_update(of=("self",)).select_related("user").filter(pk=profile_id).first()
        if (profile is None or not profile.enabled or not profile.user.is_active
                or profile.user.role != User.Role.COLLABORATOR or profile.qr_version != version):
            raise ValidationError({"token": "Referencia inválida"})
        grant, _ = FolderAccess.objects.get_or_create(tourist=locked_user, collaborator=profile, qr_version=version)
        if event_key is not None:
            from consumptions.activity import store_event
            from consumptions.models import BenefitInteraction
            store_event(locked_user, event_key, BenefitInteraction.Kind.COLLABORATOR_QR_OPEN, collaborator=profile)
        return grant
