# T7 — Adhesión de Prestadores

Base funcional: T4, `9260ef3`. Se desarrolló en checkout y proyecto Compose aislados `llaveextra-adhesion-20261217`, con PostgreSQL y Redis. Se emplearon únicamente datos sintéticos.

## Entrega

- Planes de 1, 3, 6 y 12 meses, precio ARS positivo, historial de revisiones y archivado. La creación y edición requieren rol administrativo, precondición vigente para ediciones y clave idempotente.
- Cobro manual con precio, nombre y duración contratados, fecha de pago, referencia única por Prestador y autor. El intervalo es [inicio, fin), en días de Ushuaia. La duración suma meses calendario y ajusta el día al último del mes cuando corresponde. Una renovación anticipada se concatena al último fin contratado aún futuro. Una renovación posterior a la expiración puede iniciar en la fecha confirmada, sin solapar una cobertura anterior.
- Exclusión de intervalos PostgreSQL con btree_gist, validación del snapshot y de la fecha final por trigger y protección de historial financiado, revisiones, condiciones publicadas y aceptaciones. El registro técnico no permite alterar períodos pagados. Una corrección financiera de períodos ya registrados queda fuera de este comando; requiere un flujo de rectificación auditado definido con el negocio.
- Condiciones versionadas, creadas por el Administrador con su texto exacto y publicadas expresamente. La publicación exige confirmación del compromiso de pago de las comisiones elegibles. Una revisión vuelve pendiente la aceptación de la versión nueva. La aceptación registra al usuario autorizado al momento, el negocio, la versión y la hora; pertenece al negocio y conserva el actor histórico si se reasigna el usuario. Una aceptación nueva exige titularidad activa y la versión publicada vigente.
- Política central SQL `network_eligible_providers` integrada en `catalog_benefits`, incluida su consulta directa para validación de consumo. El vencimiento no muta publicación, QR ni selecciones históricas. En modo de preparación, las adhesiones se registran sin limitar comercios existentes. Activar la exigencia requiere condiciones, cobertura vigente en algún comercio publicado y confirmación de la revisión de exclusiones; publicar una revisión mientras está exigida requiere confirmación del impacto.
- Las operaciones nuevas de carpeta, contacto y visita usan la política vigente bajo el lock del Prestador. Las consultas propias, declaraciones de ventas y obligaciones previas conservan sus permisos y los replays exactos permanecen operativos.
- Panel administrativo `/gestion/planes-de-adhesion`, ficha por negocio, historial de períodos y cobro manual; panel propio del Prestador `/prestador/adhesion` con plan, vigencia y aceptación explícita. Los comandos inciertos de administración conservan cuerpo y clave en memoria de sesión, incluso al reabrir la ficha.

## Comprobaciones

Todos los comandos de backend que requieren dominio se ejecutaron con Docker Compose del laboratorio, por ejemplo:

```powershell
docker compose -p llaveextra-adhesion-20261217 -f compose.yaml -f ../compose.adhesion.lab.yaml run --rm --no-deps backend uv run --locked pytest --create-db -q memberships/tests
```

- PostgreSQL, prueba focal de adhesión: **11 aprobadas**, comprobado nuevamente por el orquestador sobre el estado final. Incluye cuatro duraciones, fin de mes, transición de comercios existentes, cobro/edición y snapshot, fin exclusivo, aceptación de condiciones, concurrencia de renovación, revisión/reasignación de titular, integridad de inserciones y vencimiento en catálogo/medios/carpeta/contacto/visita con acceso operativo histórico, renovación y despublicación.
- Rerun adicional PostgreSQL con BD recreada: **7 aprobadas en 138,67 s**. Incluye dos migraciones de destacados, migración de recomendaciones, migración de consumos y tres casos focales de adhesión (cobro/términos/vencimiento, revisión de términos y reasignación, autorización de recursos y operaciones tras vencimiento).
- Ruff focal: aprobado. `python manage.py makemigrations --check --dry-run` sin cambios. `python manage.py spectacular --file /tmp/adhesion-openapi.yaml --validate` exit 0.
- Frontend: `pnpm exec vitest run src/product/admin/ProviderMembership.test.tsx src/product/QrFlow.test.tsx --testTimeout=20000 --maxWorkers=1`: **48 aprobadas** (2 adhesión y 46 QR), comprobado por el orquestador sobre el estado final. La UI focal comprueba la aceptación explícita y el reintento de cobro con la misma clave y cuerpo al reabrir la ficha.
- `pnpm lint`, `pnpm typecheck` y `pnpm build`: código 0, confirmado por el orquestador. Vite conserva el aviso de tamaño de chunks.
- El primer barrido amplio de backend se ejecutó durante una modificación de migraciones: el test de migración de destacados reaplicó una nueva tabla de la app después de iniciar el intérprete; su limpieza posterior intentó truncar la tabla referenciada sin NetworkPlanRevision. Resultó en 273 pasos aprobados, 12 fallos y 213 errores de preparación/limpieza. Es evidencia inválida de suite completa. Se recreó la BD de pruebas y se verificó el conjunto focal final.
- En la primera ejecución UI amplia y una repetición QR concurrente con otros trabajos fallaron cuatro casos de selección contextual. Se reprodujeron dos timeouts y dos aserciones de red. La repetición final aislada del orquestador aprobó los 46 casos QR, incluida esa selección, sin cambiar los tests.
- Las comprobaciones finales no incluyeron una integración externa de pagos. El cobro de adhesión sigue siendo manual.

## Corte pendiente

No se introdujeron planes, precios, términos ni aceptaciones reales. El titular debe redactar y aprobar el texto definitivo y el Administrador revisar el grupo de comercios afectados antes de activar la exigencia en cualquier ambiente real. El estado inicial de una base existente es preparación.

## Correcciones de revisión independiente

- La política y el documento objetivo, la lista de publicados y la aceptación/cobertura de cada negocio se materializan en una única sentencia PostgreSQL, con una fecha de Ushuaia por simulación. La versión firma exactamente las listas mostradas y la versión objetivo. POST recalcula la misma simulación bajo bloqueos, y rechaza si el corte o el objetivo cambió.
- Se separan publicación/cambio de documento y exigencia. La consulta de simulación por `terms_id` es obligatoria al publicar o volver a una versión anterior, e incluye excluidos del documento objetivo, aun si el documento ya había sido publicado. La interfaz permite revisar ese conjunto antes de confirmar.
- La aceptación del Prestador conserva cuerpo y clave de la operación incierta en memoria de sesión, también al volver a abrir la ficha. Un 409 elimina ese comando y recarga el documento; se requiere nuevo consentimiento explícito. El estado de preparación se informa como exención transitoria.
- Migración incremental 0005. La inserción técnica de períodos exige actor ADMIN activo, staff y superuser y fecha de pago no futura en Ushuaia; las nuevas versiones de condiciones y revisiones de plan requieren el mismo actor autorizado. Los comandos administrativos bloquean primero el usuario y luego el dominio.

Verificación de correcciones: PostgreSQL 16/16 en 254,58 s (12 membresías, cuatro migraciones históricas), Ruff y drift aprobados, OpenAPI validado con `--fail-on-warn`, UI adhesión 4/4, lint/tipos/build exit 0. El aviso Vite de tamaño de chunks persiste. La matriz ampliada de red/mapa/categorías y la fecha efectiva explícita de renovación en la ficha administrativa se mantienen para validación/pulido integrado; la operación y visualización de vencimientos previa permanecen disponibles.

## Pulido de visualización y matriz de baja

- El DTO de adhesión calcula `next_expires_on` y `renewal_starts_on`. La ficha Admin muestra el próximo fin exclusivo, diferencia el modo preparación y muestra/remite la fecha efectiva anticipada. Las renovaciones concurrentes comprueban ambas fechas antes y después de encadenar el nuevo período.
- La matriz de baja y renovación cubre red pública y privada con centro persistido, categoría, mapa, propuesta administrada, destacados, catálogo, detalle y medios, contacto y visita. Como el recibo de contacto autoriza navegación externa, se mantiene el contrato T2: el vencimiento rechaza el replay del contacto sin nueva interacción, y la renovación con selección y canal vigentes permite recuperar exactamente el recibo previo. Los replays exactos de visitas recuperan su recibo incluso cuando vence la adhesión.
- Primera pasada de comprobación: Ruff, drift y OpenAPI estricto aprobados. PostgreSQL detuvo la suite después de 11 casos aprobados por una expectativa incompatible con el contrato T2; se corrigió la prueba manteniendo su guarda de acceso. La UI de adhesión aprobó 5/5. En paralelo con PostgreSQL, QR aprobó 43/46; dos casos agotaron timeout de 20 s y el siguiente encontró DOM de pruebas previas (tres encabezados duplicados). Se revalidará QR fuera de esa concurrencia.

La repetición final PostgreSQL (`pytest --create-db -q -x --tb=short memberships providers/tests/test_featured_migration.py providers/tests/test_recommendations.py::test_migration_snapshots_only_current_offers_and_rejects_multi_business consumptions/tests/test_migrations.py consumptions/tests/test_contacts.py::test_revoked_qr_and_removed_benefit_rejected`) aprobó 17/17 en 647,38 s. Ruff focal, drift y OpenAPI `--validate --fail-on-warn`, `pnpm lint`, `pnpm typecheck` y `pnpm build` finalizaron con código 0. Vite conserva el aviso sobre chunks mayores de 500 kB.
La repetición de interfaz sin las otras comprobaciones del laboratorio, `pnpm exec vitest run src/product/QrFlow.test.tsx src/product/admin/ProviderMembership.test.tsx --testTimeout=60000 --maxWorkers=1`, aprobó 51/51 en 49,50 s. El primer caso QR demoró 23,99 s. El timeout ampliado se aplicó solo al comando de verificación.

## Integración con seguimiento y actividad

Base T6 `bf64d00`; los commits T7 se reaplicaron conservando los textos de T5/T6 y T7, las guardas `private, no-store` de ambos circuitos, el modo comercial persistido, los endpoints de actividad y las migraciones vigentes. El escenario de renovación usa los fixtures de modo persistido y el contrato T5 al declarar una venta tras el vencimiento. También verifica que las vistas de beneficios públicos y privados y los escaneos de QR queden bloqueados durante la baja y que las métricas acumuladas y la obligación previa se conserven.

- PostgreSQL `pytest --create-db -q -x --tb=short memberships consumptions/tests/test_contacts.py consumptions/tests/test_visit_verification.py consumptions/tests/test_activity.py consumptions/tests/test_migrations.py analytics/tests/test_admin_visits.py analytics/tests/test_security_boundary.py administration/tests/test_security_matrix.py providers/tests/test_network.py providers/tests/test_catalog_map.py providers/tests/test_home_proposals.py providers/tests/test_featured_migration.py providers/tests/test_recommendations.py::test_migration_snapshots_only_current_offers_and_rejects_multi_business`: 112/112 en 192,91 s. Ruff completo, drift y OpenAPI estricto aprobados.
- Interfaz `pnpm exec vitest run src/product/QrFlow.test.tsx src/product/admin/ProviderMembership.test.tsx src/product/workspace/Workspace.test.tsx src/product/workspace/WorkspaceQRRenewal.test.tsx src/product/admin/AdminWorkspace.test.tsx src/product/admin/VisitAnalyticsPage.test.tsx src/product/admin/FinanceAnalyticsPage.test.tsx --testTimeout=60000 --maxWorkers=1`: 144/144 en 46,36 s.
- `pnpm lint`, `pnpm typecheck` y `pnpm build`: exit 0. Aviso de tamaño de chunks de Vite conservado.

### QA manual de adhesión sobre la integración (`a151b43`)

Prueba realizada por el orquestador en base ficticia aislada. Se migró el conjunto sintético anterior con tres visitas y una comisión conciliada; el Administrador creó un plan de un mes por ARS 1000 y registró cobertura del 22/12/2026 al 22/01/2027 (fin exclusivo). La ficha mostró 22/01/2027 como inicio efectivo de la renovación anticipada. El Administrador creó, simuló y publicó una versión ficticia de condiciones con compromiso explícito de pagar comisiones elegibles. El Prestador vio el texto exacto, su plan y el consentimiento expreso mediante checkbox; confirmó su aceptación. La simulación de exclusión pasó de dos comercios a uno (cafetería). El Administrador activó la exigencia únicamente en esta base ficticia. El catálogo conservó un beneficio (excursión), retiró la cafetería y el panel Admin informó un beneficio vigente. El panel conservó las tres visitas, incluida una adicional, y las métricas históricas. Se verificó un circuito sin precios, pagos ni condiciones reales. El corte operativo sobre datos reales sigue pendiente.

### Rebase sobre T6 R1

La base `a6df851` incorporó la recuperación de cambios del modo comercial en la UI, las precisiones de métricas y la corrección del rechazo versionado. Se resolvieron únicamente conflictos de texto en AGENTS y CONTEXT, conservando las versiones de T6 R1 y la sección T7. Los demás archivos, incluidas las cabeceras privadas y la política de catálogo, mantuvieron la integración anterior.
- PostgreSQL `pytest --create-db -q -x --tb=short memberships consumptions/tests/test_contacts.py consumptions/tests/test_visit_verification.py consumptions/tests/test_activity.py consumptions/tests/test_migrations.py analytics/tests/test_admin_visits.py administration/tests/test_security_matrix.py`: 75/75 en 97,65 s. `ruff check .`, `makemigrations --check --dry-run` y `spectacular --validate --fail-on-warn` aprobados.
- Interfaz `pnpm exec vitest run src/product/ProductApp.test.tsx src/product/ConsumptionPage.test.tsx src/product/admin/ProviderMembership.test.tsx src/product/QrFlow.test.tsx src/product/admin/Commissions.test.tsx src/product/workspace/Workspace.test.tsx --testTimeout=60000 --maxWorkers=1`: 180/180 en 49,11 s. Lint, tipos y build aprobados, con aviso de chunks de Vite.

### Corrección de concurrencia posterior a revisión integrada

`lock_admin` y las guardas SQL de autor de la migración 0005 inédita adquieren `FOR NO KEY UPDATE` del Administrador. Se conserva la serialización de sus cambios de rol/actividad y la validación bajo bloqueo, permitiendo simultáneamente el `KEY SHARE` de las FK de auditoría existentes. Se elimina el ciclo de espera entre User y Provider cuando se edita un negocio al mismo tiempo que se registra su cobertura. La regresión parametrizada usa PostgreSQL con dos conexiones, verifica mediante `pg_blocking_pids` que el registro espera al Provider y completa el PATCH Admin con el mismo actor, incluida la auditoría, antes de liberar el bloqueo. Se verifican dos caminos: registro API y alta técnica directa que ejecuta la guarda SQL. Ambos confirman la edición y un único período, sin deadlock.

`pytest --create-db -q -x --tb=short memberships administration/tests/test_management.py administration/tests/test_security_matrix.py`: 31/31 en 41,19 s, incluidos ambos casos de concurrencia. `ruff check .`, `makemigrations --check --dry-run` y `spectacular --validate --fail-on-warn`: exit 0. La base de pruebas se recreó con la migración 0005 corregida.

### Integración de la corrección de dependencias

Base definitiva `428689d`, que actualiza Parse5 por el aviso de auditoría documentado en T6. Rebase sin conflictos. En Windows nativo aislado, Node 24.19.0 y pnpm 11.22.0, `pnpm install --frozen-lockfile` aprobó y `pnpm why parse5` confirmó una única versión 8.1.1. `pnpm exec vitest run src/product/admin/ProviderMembership.test.tsx src/product/QrFlow.test.tsx src/product/ProductApp.test.tsx src/product/ConsumptionPage.test.tsx --maxWorkers=1 --testTimeout=120000`: 115/115 en 32,50 s. `pnpm lint`, `pnpm typecheck` y `pnpm build`: exit 0, con aviso de chunks preexistente. La auditoría de la misma versión bloqueada está registrada en la evidencia T6.
