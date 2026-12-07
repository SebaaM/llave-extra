from time import sleep

from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections

from commissions.notifications import process_commission_mail


class Command(BaseCommand):
    help = "Procesa un lote de avisos de comisiones y muestra únicamente la cantidad de intentos."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=50)
        parser.add_argument("--watch", action="store_true", help="Procesa nuevos avisos cada 15 segundos.")

    def handle(self, *args, **options):
        limit = options["limit"]
        if not 1 <= limit <= 1000:
            raise CommandError("limit debe estar entre 1 y 1000")
        while True:
            processed = process_commission_mail(limit=limit)
            if not options["watch"]:
                self.stdout.write(f"Avisos procesados: {processed}")
                return
            if processed:
                self.stdout.write(f"Avisos procesados: {processed}")
            close_old_connections()
            sleep(15)
