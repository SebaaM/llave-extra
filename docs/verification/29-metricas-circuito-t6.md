# T6 — Actividad y corte persistido

Laboratorio sintético PostgreSQL 17, Redis y frontend de Docker Compose aislado con proyecto `llaveextra-metricas-20261217`. Corte real pendiente de revisión/despliegue; no se modificó la base operativa ni se enviaron comunicaciones externas.

## Evidencia previa a integrar el ajuste de T5

- `uv run --locked pytest consumptions/tests/test_contacts.py consumptions/tests/test_visit_verification.py analytics/tests/test_admin_visits.py analytics/tests/test_admin_finance.py administration/tests/test_collaborator_summary.py -q`: 68 aprobadas.
- `uv run --locked pytest -x -q consumptions/tests/test_activity.py consumptions/tests/test_migrations.py accounts/tests/test_activity_demo.py::test_demo_populates_backoffice_and_financial_states_without_external_http accounts/tests/test_activity_demo.py::test_extends_activity_after_cut_without_duplicate_credits`: 12 aprobadas en 96 s, incluida la migración consolidada, el replay histórico y la extensión del seed con ACTIVE sin duplicar créditos.
- Suite focal de analítica/admin: 78 pruebas aprobadas antes de un defecto en el nombre de un checkpoint de seed. Se corrigió y ensayó de nuevo la extensión en las dos pruebas anteriores.
- `uv run --locked python manage.py makemigrations --check --dry-run`: sin cambios. OpenAPI `spectacular --validate --fail-on-warn`: sin advertencias. Ruff sin errores tras ordenar imports.
- `pnpm test`: proxy y política de auditoría aprobados (1 + 26), 594 de 600 UI inicialmente. Los dos tests de texto/orden de llamadas fueron adecuados al detalle instrumentado; los timeouts del QR se aislaron. `pnpm exec vitest run` focal de 6 archivos: los 5 archivos ajenos a QR aprobaron (96 pruebas); `pnpm exec vitest run src/product/QrFlow.test.tsx --testTimeout=120000`: 46/46, sin cambiar las aserciones. El import en frío en el laboratorio podía superar el timeout ordinario, dejando un montaje tardío tras cleanup.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`: aprobadas; Vite conserva aviso de tamaño de bundle.

## Alcance probado

La API distingue contacto de comisión, escaneo de visita, apertura de QR de vínculo y visitas adicionales de acreditaciones. Prueba contactos repetidos idempotentes, declaración remota, verificación vinculada, exclusión y anulación, filtros de ámbito, autorización y modo LEGACY → ACTIVE → PAUSED → ACTIVE. Se conserva el replay histórico y el saldo/ledger, y PostgreSQL rechaza la vuelta a LEGACY. Los detalles visibles se miden por apertura; se conserva un UUID de evento durante el intento. El frontend ofrece la alerta de período seleccionado y desglose en analítica.

Pendientes identificados antes de la integración: rebase con correcciones T5, regresión de ese corte, revisión independiente, QA de navegador escritorio/móvil y navegación externa con destinos sintéticos. WhatsApp, correo y liquidación real siguen fuera del laboratorio.

## Regresión integrada sobre T5 R1 (`bd945951`)

- `uv run --locked pytest -x -q consumptions/tests/test_activity.py consumptions/tests/test_migrations.py consumptions/tests/test_contacts.py consumptions/tests/test_visit_verification.py commissions/tests analytics/tests/test_admin_visits.py analytics/tests/test_admin_finance.py administration/tests/test_collaborator_summary.py accounts/tests/test_activity_demo.py::test_extends_activity_after_cut_without_duplicate_credits`: 113 aprobadas en 727,76 s. La migración se ensayó hasta todas las hojas, incluidas `commissions.0010` y `consumptions.0005`.
- Ruff, `manage.py makemigrations --check --dry-run` y `manage.py spectacular --validate --fail-on-warn` aprobados.
- Vitest con `--maxWorkers=1 --testTimeout=120000` en QRFlow, CatalogPages, ConsumptionPage y Dashboard: 102/103. La primera prueba QR falló al vencer el `findByRole` durante el arranque en frío y volvió a fallar aislada. Se amplió la espera de esa consulta a 15 segundos, sin cambiar sus aserciones ni el código de producción. Su reintento focal con `-t "consulta la ficha privada desde la tarjeta"` y los mismos parámetros aprobó 1/1 (76,95 s). Los 103 casos quedaron aprobados entre ambas ejecuciones; no se declara una ejecución continua de 103/103.

- `pnpm lint`, `pnpm typecheck` y `pnpm build`: aprobados tras la integración. Vite emitió el aviso de bundle mayor a 500 kB; el build terminó correctamente.

## Laboratorio manual en navegador (ROOT)

Verificado sobre `46abd99` en `llaveextra-metricas-qa-20261217`, proyecto Docker independiente de las pruebas, con PostgreSQL, Redis, servidor Django, nginx y React. Se activó ACTIVE mediante comando administrativo autorizado en la base sintética.

- Cliente abrió QR de Colaborador, inició sesión y recibió la red privada con dos beneficios. Dos clics de correo de excursión produjeron un folio y dos eventos. Un clic de cafetería registró su actividad sin comisión. El QR/PIN de la excursión vinculó el folio y acreditó 1000 créditos; la visita repetida dio cero, conservando saldo y mostrando aviso. En móvil (390×844), cafetería otorgó otros 1000 créditos con saldo final 2000.
- Prestador vio dos visitas referidas y una ficha de excursión; la conversación mostró contactos y visita. Declaró ARS 100000 y plazo de 48 horas. En el inicio Admin se comprobaron tres visitas válidas y una adicional. El desglose presentó dos vistas, tres clics de correo, una apertura de QR del Colaborador, tres escaneos, tres visitas, una adicional y una venta. La excursión concentró una vista, dos contactos, dos escaneos, dos visitas, una adicional y una venta; cafetería una vista, un contacto, un escaneo, una visita, cero adicionales y cero ventas.
- Admin en escritorio (1280×900) aprobó ARS 7000 y verificó vencimiento exacto a las 14:00 del 24/12 a partir de las 14:00 del 22/12. Prestador informó la transferencia de prueba; Colaborador confirmó recepción y escribió un mensaje; Admin leyó el hilo y concilió. Resultado visible Completado / Pago conciliado.
- Se abrió el destino de correo desde el botón; la entrega externa no se ensayó. WhatsApp se verificó por pruebas automatizadas sin acceder al destino real. No hubo envíos, transferencias ni datos reales. Se cerraron la sesión y pestaña de QA y restauró el viewport.

Pendientes: revisión independiente de T6 y publicación/despliegue compatible posteriores. No se activó el circuito operativo.

## Ajuste tras revisión independiente (R1)

Base `bf64d00`. Se corrigieron los dos hallazgos importantes y los menores de presentación/documentación.

- v1/v2 y v3 incluyen `commercial_mode` en el 409 exclusivo de modo incompatible, junto al `detail` existente. Los demás conflictos de clave, consumo duplicado o folio conservan sus contratos y los replays recuperan la respuesta original antes de comprobar el modo.
- La pantalla de validación consulta `auth/me` al entrar, recuperar foco/visibilidad y tras un rechazo definitivo por modo, con barreras de sesión y orden de solicitudes. Impide nuevos comandos hasta confirmar la consulta y permite reintentar una lectura fallida. Un 409 específico sin incertidumbre libera el intento anterior; habilita nuevas selecciones, consulta las opciones vigentes y crea una clave nueva al confirmar. Un intento de resultado incierto conserva endpoint, cuerpo y clave, inclusive ante un nuevo 409 de modo o lectura de modo fallida. Se conserva la navegación v3 durante PAUSED.
- El resumen compatible del Colaborador documenta `valid_attributed_consumptions` como verificaciones válidas, incluidas las repetidas, sin DEMO ni anuladas, y separa vínculos históricos de E6.1. OpenAPI contiene ambas explicaciones. Las fichas CONTACT muestran «Falta declaración del Prestador» y el panel del Prestador «Consumos por declarar». La documentación aclara telemetría de mejor esfuerzo y alcance de la entrega externa de prueba.

### Verificación R1

- En Docker/PostgreSQL de métricas: `uv run --locked pytest -x -q consumptions/tests/test_visit_verification.py consumptions/tests/test_activity.py administration/tests/test_collaborator_summary.py referrals/tests/test_contextual_schema.py`: **30/30** en 104,01 s. Incluye 409 de modo LEGACY/ACTIVE/PAUSED, recuperación exacta del replay v2 y v3, resumen de colaborador y OpenAPI. `uv run --locked ruff check .`, `uv run --locked python manage.py makemigrations --check --dry-run` y `uv run --locked python manage.py spectacular --validate --fail-on-warn` aprobados.
- `pnpm exec vitest run src/product/ConsumptionPage.test.tsx src/product/ProductApp.test.tsx src/product/QrFlow.test.tsx src/product/admin/Commissions.test.tsx --maxWorkers=1 --testTimeout=120000`: **125/125** en 119,91 s (33 validación, 31 SPA, 46 QR y 15 comisiones). Incluye transición al entrar en validación desde SPA LEGACY, recuperación de foco fallida, 409 específico definitivo con nueva clave, replay LEGACY incierto tras ACTIVE con respuesta 409 intermedia, flujo PAUSED v3 y etiquetas CONTACT/LEGACY. Una ejecución previa 124/125 detectó únicamente comparación de URL relativa en la prueba nueva; se corrigió la aserción. La regresión final incluye el arranque mediante microtarea cancelable que conserva el bloqueo inicial y resuelve la observación de lint sobre setState síncrono.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`: exit 0, build 13,18 s. Vite conserva advertencia de tamaño de bundle. `git diff --check` sin errores.

Se conserva la QA sintética base documentada. Los casos nuevos de cambio de modo, foco, pausa y replay se verificaron por automatización. Pendiente re-review independiente de R1 y posterior publicación/despliegue compatible; el circuito operativo y las comunicaciones/pagos reales quedan fuera de este laboratorio.

## Corrección de auditoría de dependencias — Parse5

El fallo de auditoría frontend del PR 48 identificó [GHSA-wp8c-jm64-5g84 / CVE-2026-133245](https://github.com/advisories/GHSA-wp8c-jm64-5g84), severidad alta, revisado por GitHub el 21/12/2026. Versiones afectadas `>=7.0.0 <8.1.1`; corregida `8.1.1`. `jsdom@30.1.3` admite `parse5` en `^8.0.1`, de modo que el cambio mínimo queda dentro del rango de la dependencia ascendente, sin override. El lockfile actualiza únicamente `parse5` de `8.0.1` a `8.1.1` y su dependencia obligatoria `entities` de `8.1.0` a `9.0.0`. No se modifican manifiestos, evaluador ni excepciones.

Verificación nativa Windows con Node `24.19.0` y pnpm `11.22.0`, en la copia aislada de métricas:

- `pnpm update parse5 --depth 3 --lockfile-only`: exit 0; diff de lockfile acotado a ambos paquetes (8 inserciones/8 eliminaciones). `pnpm install --frozen-lockfile`: exit 0. `pnpm why parse5`: una única versión `8.1.1`, transitiva por `jsdom@30.1.3` (dev) y `vitest@5.0.5`.
- `pnpm audit --audit-level moderate --json` sobre el lockfile corregido: exit 0, un aviso low, cero moderate/high/critical. `node scripts/check-audit-report.mjs <informe temporal> 0`: exit 0, política aceptada con cero excepciones temporales. El informe JSON queda fuera del repositorio.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`: exit 0. Build 5,85 s con el aviso preexistente del tamaño de bundle.
- `pnpm exec vitest run src/product/ConsumptionPage.test.tsx src/product/ProductApp.test.tsx src/product/QrFlow.test.tsx src/product/admin/Commissions.test.tsx --maxWorkers=1 --testTimeout=120000`: 125/125 pruebas en jsdom, 4 archivos, duración 62,52 s. `git diff --check` limpio. La verificación de CI se realizará tras entregar el commit.
