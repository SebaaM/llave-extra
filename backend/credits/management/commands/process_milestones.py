import logging
from time import sleep

from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections

from credits.jobs import process_batch

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Procesa un lote de hitos pendientes o espera nuevas publicaciones con --watch."

    def add_arguments(self, parser):
        parser.add_argument("--watch", action="store_true")
        parser.add_argument("--batch-size", type=int, default=100)

    def handle(self, *args, **options):
        batch_size = options["batch_size"]
        if batch_size < 1:
            raise CommandError("El tamaño de lote debe ser positivo.")
        while True:
            if options["watch"]:
                close_old_connections()
            try:
                more = process_batch(batch_size)
            except Exception:
                if not options["watch"]:
                    raise
                logger.error("Error al procesar hitos. Revisá los lotes pendientes en Gestión.")
                more = False
            if not options["watch"]:
                return
            if not more:
                sleep(5)
