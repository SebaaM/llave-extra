# Contactos y fichas comerciales — T2

## Migración y corte

Se agrega el modelo de ficha comercial, interacción, evento y comando. `0002_guard_and_backfill` ejecuta una copia de referidos en lotes de 1000 dentro de la migración PostgreSQL e instala previamente un trigger de inserción. El lock DDL bloquea a los escritores de E4 hasta el commit y protege la ventana de backfill. El servicio E4 asegura la ficha en la misma transacción antes de registrar la comisión anterior y verifica su identidad cuando ya existe. La ficha LEGACY enlaza la acreditación original, mantiene UUID/fecha/beneficio y consulta su estado actual sin duplicar anulación. La migración no modifica las comisiones, movimientos ni sus replays.

Antes del corte, comparar los referidos con las fichas LEGACY y verificar correspondencia de los identificadores y snapshots. En T3 ampliar la guarda SQL de ficha a los campos mutables nuevos y mantener los campos históricos protegidos. El ensayo de MigrationExecutor T2 usa las hojas vigentes; al agregar la dependencia de Comisión hacia consumptions, fijar su target a la etapa histórica explícita. En T4, retirar el trigger temporal de autogeneración al implementar acreditaciones nuevas enlazadas a CONTACT y mantener el dual-write explícito de v1/v2 en LEGACY hasta el corte.

## Contacto

Orden de locks Cliente → perfil → negocio → beneficio → política comercial → ficha abierta. La interacción usa el contexto del clic. La ficha conserva atribución ganadora, UUID, tasa y origen de tasa. Los clics DEMO se registran identificados sin nueva ficha. La entrada real queda cerrada en LEGACY en la configuración base y se habilita únicamente mediante ajuste explícito en pruebas T2. La UI Red Llave Extra prepara un enlace de WhatsApp/correo tras la respuesta confirmada del servidor y conserva claves de reintento incierto en memoria de sesión.

La referencia de interacción se conserva con el enlace opcional a ficha. La búsqueda y las lecturas del Prestador se incorporan al detalle junto con la comisión en las entregas siguientes, con la titularidad vigente de su único negocio.

## Verificación

Proyecto Docker aislado `llaveextra-comisiones-20261217` con PostgreSQL y Redis. Prefijo de comandos desde el checkout:

```text
docker compose -p llaveextra-comisiones-20261217 -f compose.yaml -f ../compose.lab.yaml run --rm --no-deps
```

| Comando tras el prefijo | Resultado |
| --- | --- |
| `backend uv run --locked ruff check .` | Aprobado |
| `backend uv run --locked python manage.py makemigrations --check --dry-run` | Sin cambios pendientes |
| `backend uv run --locked python manage.py spectacular --file /tmp/llave-t2-api.yaml --validate --fail-on-warn` | Aprobado sin advertencias |
| `frontend pnpm lint` | Aprobado |
| `frontend pnpm exec tsc -b --pretty false`, `frontend pnpm build` | Aprobados; aviso existente de tamaño de chunk Vite |
| `frontend pnpm exec vitest run src/product/BenefitContact.test.tsx src/product/NetworkCanvas.test.tsx src/product/QrFlow.test.tsx --maxWorkers=1 --testTimeout=20000` | 84 aprobadas (más tiempo por arranque frío del contenedor) |
| `frontend pnpm exec vitest run src/product/BenefitContact.test.tsx --maxWorkers=1` | 5 aprobadas tras el ajuste final |
| Scripts `test:proxy` y `test:audit` | 1 y 26 aprobadas |
| `backend uv run --locked pytest -q --tb=short consumptions/tests credits/tests/test_credits.py providers/tests referrals/tests commissions/tests/test_commissions.py` | 232 aprobadas en 136.36 s |
| `backend uv run --locked pytest -q --tb=short consumptions/tests` después de rechazo explícito de extras | 13 aprobadas en 30.23 s; Ruff y OpenAPI repetidos y aprobados |

Sin cambios de dependencias ni lockfiles desde la auditoría T1 aprobada. No se accedió a cuentas reales, canales externos ni servicios de pago.

## Revisión independiente, corrección del 18/12/2026

El Cliente que cierra el detalle antes del 201 conserva la operación en memoria durante la sesión aunque la respuesta llegue antes de reabrirlo. El reintento recupera el mismo cuerpo y clave y sólo navega tras confirmar nuevamente la respuesta en la instancia vigente. Se comprueban los dos órdenes de reapertura, antes y después del 201. El detalle autorizado y sus respuestas de rechazo usan `Cache-Control: private, no-store`, conservando los encabezados de las demás rutas y los permisos de carpeta.

- PostgreSQL: `backend uv run --locked pytest -q --tb=short providers/tests/test_providers.py consumptions/tests` — 28 aprobadas (49.49 s), Ruff y OpenAPI con `--validate --fail-on-warn` aprobados.
- Frontend: `pnpm lint`, `pnpm typecheck`, `pnpm build` aprobados (aviso preexistente de tamaño de chunk); `pnpm exec vitest run src/product/BenefitContact.test.tsx src/product/NetworkCanvas.test.tsx src/product/QrFlow.test.tsx --maxWorkers=1 --testTimeout=20000` — 85 aprobadas en 27.96 s.
