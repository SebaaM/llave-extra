# T3 — Comisiones sobre fichas comerciales

Pruebas en el laboratorio PostgreSQL, Redis y Docker Compose, con el circuito comercial en LEGACY por defecto. Los casos CONTACT utilizan ACTIVE mediante override de settings.

- `uv run --locked pytest -q --tb=short commissions/tests consumptions/tests analytics/tests/test_provider_metrics.py credits/tests/test_credits.py`: 84 aprobadas en 61,99 s antes de ampliar cobertura. Repetición con nuevas pruebas: 87 aprobadas y una aserción de DTO antiguo que se actualizó para incluir el nuevo campo de origen.
- `uv run --locked pytest -q --tb=short consumptions/tests/test_migrations.py consumptions/tests/test_contacts.py commissions/tests/test_collaborator_commissions.py`: 19 aprobadas en 41,43 s, incluida la cadena pagada histórica y mensaje, cursor, seguimiento y aviso PENDING.
- `uv run --locked ruff check .`, `uv run --locked python manage.py makemigrations --check --dry-run` y `uv run --locked python manage.py spectacular --file /tmp/llave-t3-api.yaml --validate --fail-on-warn`: aprobados.
- Frontend `pnpm lint`, `pnpm exec tsc -b --pretty false`, `pnpm build`: aprobados, con aviso preexistente de tamaño del chunk.
- `pnpm exec vitest run src/product/admin/Commissions.test.tsx src/product/workspace/CollaboratorCommissions.test.tsx --maxWorkers=1 --testTimeout=20000`: 15 aprobadas en 11,42 s.

La migración conserva la PK y columna física consumption_id y reemplaza la FK directamente; exige detener los escritores durante el corte coordinado. No revertir a la FK de acreditaciones cuando existan comisiones CONTACT. El estado de visita histórica se lee desde legacy_consumption, y T4 incorporará las verificaciones independientes. Contacto y declaración usan locks de dominio. El Cliente conserva el orden Usuario → perfil → Prestador → beneficio → regla → ficha → comisión. El equipo usa actor → Prestador/perfil si corresponde → ficha → comisión. La anulación legacy usa Usuario → billetera → acreditación → ficha → comisión. Los comandos y sus recibos históricos mantienen su identificación. Las referencias opacas se devuelven solo en detalle del Prestador y el filtro de listado verifica el ámbito del negocio.

No se realizó integración externa ni activación del circuito nuevo.

Última prueba focal de migración y venta remota luego de reforzar trigger de tasa comercial: 2 aprobadas en 17,78 s; Ruff, deriva y OpenAPI aprobados.

Regresión de elegibilidad de pagos: 2 pruebas focales aprobadas (worklist y venta remota); 1 prueba aprobada de acreditación histórica anulada con comisión pendiente inconsistente. Ruff aprobado.

## Corrección R1, 18/12/2026

- La suite completa del orquestador previa a esta corrección obtuvo 676 aprobadas y 1 fallo en 455,74 s. El único fallo confirmado fue el fixture de analytics de Colaborador que aún creaba Commission(consumption=...). La creación usa ahora case_id; se comprobó que las demás relaciones consumption__ pertenecen a ajuste de créditos o hitos.
- Pruebas focales PostgreSQL: `uv run --locked pytest -q --tb=short consumptions/tests analytics/tests/test_collaborator_metrics.py commissions/tests` — 63 aprobadas en 64,54 s. Incluye el fallo anterior, corrección de ficha cerrada con segunda compra abierta, dos aprobaciones concurrentes con la misma versión, rechazo por trigger de declaración vigente en contacto abierto, lookup propio sin ficha y replay de conciliación anterior a la migración con fingerprint real. Estado, importe, referencia de pago, eventos y recibo permanecen iguales.
- Ruff, makemigrations --check --dry-run y spectacular --file /tmp/llave-t3-r1-api.yaml --validate --fail-on-warn aprobados. La prueba de migración fija corte explícito en commissions 0007 y consumptions 0002. Guarda incluida en migración inédita 0007.
