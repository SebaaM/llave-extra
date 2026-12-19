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
