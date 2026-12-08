# Verificación de pasaporte, hitos y mapa

7 de diciembre de 2026 · Rama local `feature/pasaporte-hitos-mapa`

## Recorrido con datos sintéticos

El laboratorio usó PostgreSQL y Redis propios. Por HTTP se verificó el nombre y apellido de la cuenta, cinco consumos, el progreso de cinco visitas sobre una meta de ocho y cinco ubicaciones comerciales. Una publicación con un nuevo hito de 125 créditos estimó un cliente elegible. Repetir la solicitud con la misma clave devolvió el mismo lote. Después de ejecutar `python manage.py process_milestones`, la API mostró el hito acreditado y un saldo de 725 créditos, frente a los 600 iniciales.

## Comprobaciones previas a la actualización de `develop`

| Comando | Resultado |
| --- | --- |
| `python -m pytest -q --tb=short` en una base nueva | 559 pruebas aprobadas antes de los últimos ajustes de revisión. Una corrida con `--reuse-db` había perdido la configuración de catálogo creada por migración. Los 30 casos de catálogo y red pasaron al probarlos en una base nueva. |
| `python -m pytest -q credits/tests/test_milestones.py administration/tests/test_management.py providers/tests/test_catalog_map.py --reuse-db` | 33 pruebas aprobadas sobre PostgreSQL. Incluye publicación, concurrencia, reversión, reacreditación, protección de la ficha y visibilidad del mapa. |
| `python -m pytest -q providers/tests/test_catalog_map.py providers/tests/test_providers.py administration/tests/test_management.py --tb=short` | 39 pruebas aprobadas de la revisión final. Incluye el cambio de dirección desde Gestión y el Prestador. |
| `ruff check .` | Aprobado. |
| `python manage.py makemigrations --check --dry-run` | Los modelos coinciden con las migraciones. |
| `python manage.py spectacular --validate --fail-on-warn --file /tmp/openapi.yaml` | Aprobado sin avisos. |
| `pnpm run test:proxy` y `pnpm run test:audit` | 1 y 24 pruebas aprobadas. |
| `pnpm exec vitest run --configLoader runner --fileParallelism --maxWorkers=3` | 452 pruebas aprobadas. |
| `pnpm exec vitest run src/product/admin/CreditSettings.test.tsx src/product/map/HomePlaces.test.tsx src/product/journey/TripProgress.test.tsx --configLoader runner --maxWorkers=1` | 9 pruebas aprobadas de la revisión final. Incluye el retiro explícito de umbrales, el cambio de versión y la interacción con hitos. |
| `pnpm run lint` y `pnpm run build` | Aprobados. El build ejecutó `tsc -b` y Vite informó un bloque principal mayor de 500 kB. |
| `docker compose config --no-env-resolution --services` para los dos archivos Compose | Ambos reconocen `credit-worker`. |
| Detector de Impeccable sobre pasaporte, barra, editor y mapa | Sin hallazgos mecánicos. |

La auditoría `pnpm audit --audit-level moderate` devolvió los mismos cinco avisos en la base y en el lockfile con Leaflet. Tres corresponden a `cross-spawn` y dos a `minimatch`. La comprobación de CI sigue activa.

En esta primera pasada la herramienta de navegador agotó su tiempo de respuesta. Las pruebas de interfaz cubrieron interacción, carga diferida, foco y recuperación ante un fallo de la cartografía. Las ubicaciones del recorrido HTTP son de muestra.

## Integración con el rediseño de Gestión

La rama incorporó `origin/develop` en `2667c0b`. El editor de créditos usa las secciones y las ayudas del nuevo panel. Prestadores muestra el estado de ubicación en la lista y las coordenadas en la ficha. Los ajustes muestran el desglose de visita y bonos, y conservan el control de versión al resolver. El informe financiero reconoce los bonos verificables. La portada editorial mantiene su navegación y suma el mapa.

El recorrido en escritorio y móvil confirmó la ayuda de meta y la vista previa de publicación, los cinco sellos del titular en tres páginas, el progreso de cinco sobre ocho visitas y seis marcadores de prueba en el mapa público. Un marcador abrió su ficha con dirección y enlace «Cómo llegar» mediante clic y teclado. Se comprobaron la carga del fondo en escritorio y la selección desde la lista en móvil.

| Comando | Resultado sobre la rama actualizada |
| --- | --- |
| `python -m pytest` con PostgreSQL y Redis aislados | 646 pruebas aprobadas. |
| `pnpm install --frozen-lockfile` | Instalación aprobada con el lockfile integrado. |
| `node node_modules/vitest/vitest.mjs run --configLoader runner --pool=vmThreads --maxWorkers=4` | 554 pruebas aprobadas. Se ajustó el escenario de perfil para reproducir la interacción de la persona y se agregó la prueba de teclado del mapa. |
| `pnpm run lint` y `pnpm run build` | Aprobados. Vite informó un bloque principal mayor de 500 kB. |
| `pnpm run test:proxy` y `pnpm run test:audit` | 1 y 26 pruebas aprobadas. |
| `pnpm audit --audit-level moderate --json` y `node scripts/check-audit-report.mjs` | La política de CI se cumplió sin excepciones. El registro informó un aviso de severidad baja. |
| `ruff check .`, `python manage.py check`, `python manage.py makemigrations --check --dry-run` y `python manage.py spectacular --validate --fail-on-warn --file /tmp/sync-openapi.yaml` | Aprobados. |
