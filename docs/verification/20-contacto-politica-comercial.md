# T1 — Canales de contacto y política de comisión comercial

Verificación en checkout aislado con Docker Compose, proyecto `llaveextra-comisiones-20261217`, PostgreSQL y Redis. Se usaron datos sintéticos y configuración local ignorada. Dependencias instaladas según lockfile (frontend Vite 7.3.8).

## Implementación

- Los dos campos de contacto tienen valor inicial vacío, validación individual y número internacional normalizado. `contact` conserva la presentación anterior. `Provider.contact_version` es una firma de los dos destinos y el UUID del negocio. Para comenzar una ficha desde una tarjeta, T2 podrá compararla bajo lock del Prestador.
- Regla comercial por beneficio excluida inicialmente. Tasa y versión comerciales independientes del porcentaje anterior. GET y PATCH administrativos usan la guarda completa, idempotencia, versión, orden de locks Prestador → Beneficio y auditoría. El circuito anterior continúa operativo.
- Formularios de Prestador y Admin para los canales, y control de elegibilidad/tasa comercial en el detalle administrativo de beneficio.

## Comandos

Desde el checkout se usó `docker compose -p llaveextra-comisiones-20261217 -f compose.yaml -f ../compose.lab.yaml run --rm --no-deps` seguido del servicio y comando correspondiente.

| Servicio | Comando | Resultado |
| --- | --- | --- |
| backend | `uv run --locked pytest -q providers/tests commissions/tests administration/tests credits/tests/test_credits.py` | 254 aprobadas (208,07 s). |
| backend | `uv run --locked pytest -q providers/tests/test_contact_channels.py commissions/tests/test_benefit_commission_policy.py` | 2 aprobadas (17,98 s), con la aserción final de acceso de carpeta. |
| backend | `uv run --locked ruff check .` | Aprobado. |
| backend | `uv run --locked python manage.py makemigrations --check --dry-run` | Sin cambios pendientes. |
| backend | `uv run --locked python manage.py spectacular --validate --fail-on-warn --file /tmp/schema.yaml` | Aprobado sin advertencias. |
| frontend | `pnpm run lint` y `pnpm run typecheck` | Aprobados. |
| frontend | `pnpm run build` | Aprobado, aviso de Vite por tamaño de chunk superior a 500 kB. |
| frontend | `pnpm exec vitest run src/product/workspace/Workspace.test.tsx src/product/admin/Commissions.test.tsx` | 60 aprobadas. |

La auditoría del frontend ejecutada por el orquestador sobre la misma imagen exacta encontró una alerta baja, ninguna moderada, alta o crítica. Evaluador de la política aprobado con cero excepciones temporales.

Las pruebas cubren normalización, datos inválidos, campos vacíos, control de titularidad y de rol, precondiciones, replay, tasa comercial explícita, respaldo global y separación de tasa anterior. La UI se comprobó mediante tests React. Queda pendiente la comprobación visual manual de los formularios en escritorio y móvil. El circuito de nuevos consumos aún no se activa.
