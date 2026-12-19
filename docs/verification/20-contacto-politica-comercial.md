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

## Revisión independiente — correcciones de T1

- Primera política Admin: se reprodujo en PostgreSQL el cambio indirecto de `version` legacy inexistente (`null` antes de configurar, UUID después). La migración `commissions/0006` permite `version` nula, conserva las versiones anteriores y la creación de una regla exclusivamente comercial asigna `None`. La respuesta legacy sigue idéntica, incluso ante un guardado sin cambio de tasa; la primera tasa efectiva del Prestador ya obtiene una versión propia. Pruebas cubren el PUT con la versión previa y que el Admin conserve su política sin cambios.
- Edición concurrente de canales: el formulario del titular compara cada contacto con la ficha abierta, omite los destinos intactos y agrega `contact_version` al modificar alguno. El servidor recalcula esa firma con el Prestador bloqueado y rechaza el PATCH completo si falta o difiere. El formulario ofrece recargar la ficha ante 409. El Admin conserva la versión completa de recurso. Se probó normalización, validación separada de ambos canales, rechazo del contacto desactualizado tras edición Admin y guardado de descripción sin sobrescribir destinos; la versión de contacto no cambia por una edición ajena a esos campos.

Corrida backend correctiva en el mismo laboratorio: `uv run --locked pytest -q providers/tests/test_contact_channels.py providers/tests/test_providers.py commissions/tests/test_benefit_commission_policy.py credits/tests/test_credits.py::test_provider_benefit_rate_applies_only_to_new_validations` — 19 aprobadas (28,71 s). Ruff, migraciones sin cambios pendientes y OpenAPI sin warnings aprobados.
Frontend correctivo: `pnpm run lint`, `pnpm run typecheck` y `pnpm run build` aprobados (mismo aviso de tamaño de chunk). `pnpm exec vitest run src/product/workspace/Workspace.test.tsx src/product/admin/Commissions.test.tsx src/product/admin/AdminFinalFixes.test.tsx` — 79 aprobadas (27,45 s).
