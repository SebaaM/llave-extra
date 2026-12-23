import uuid

from django.db import connection
from rest_framework.exceptions import PermissionDenied

from accounts.models import User
from administration.commands import CommandResult, record_audit, run_command
from administration.concurrency import require_version, resource_version
from credits.services import Conflict

from .models import CommercialMode


def mode_state():
    return CommercialMode.objects.filter(pk=1).first() or CommercialMode(revision=uuid.UUID(int=0))


def effective_mode(*, locked=False):
    if locked:
        if not connection.in_atomic_block:
            raise RuntimeError("Se requiere una transacción de consumo.")
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock_shared(710620261217)")
    return mode_state().mode


def mode_data():
    state = mode_state()
    return {"mode": state.mode, "version": resource_version(state)}


def transition_mode(actor, mode, version, key, reason):
    def apply():
        current = User.objects.select_for_update(no_key=True).filter(
            pk=actor.pk, is_active=True, role=User.Role.ADMIN, is_staff=True, is_superuser=True,
        ).first()
        if current is None:
            raise PermissionDenied("Solo administración")
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(710620261217)")
        state = mode_state()
        require_version(state, version)
        if (state.mode, mode) not in {("LEGACY", "ACTIVE"), ("ACTIVE", "PAUSED"), ("PAUSED", "ACTIVE")}:
            raise Conflict("Transición comercial no permitida.")
        state.mode = mode
        state.revision = uuid.uuid4()
        state.save()
        record_audit(current, "commercial-mode.transition", "commercial-mode", 1, ("mode",), reason)
        return CommandResult({"mode": state.mode, "version": resource_version(state)})
    return run_command(actor, "commercial-mode.transition", key,
                       {"mode": mode, "version": version, "reason": reason}, apply)
