# Verificación de Red Llave Extra · 16/12/2026

Rama `feature/red-llave-extra` sobre `develop` en `6c2b670`. El proyecto Docker local de pruebas usa volúmenes propios. La revisión independiente cubrió selección por QR, retorno de una visita válida y aislamiento de los centros.

## Backend

- `docker compose -p lxred run --rm --no-deps -e DJANGO_SETTINGS_MODULE=config.settings.test backend pytest providers/tests -q --create-db --tb=short` pasó 115 pruebas con PostgreSQL y Redis. La primera corrida con `--reuse-db` falló en siete casos por falta del registro inicial de CatalogConfig. La corrida limpia recreó solo la base de pytest. No se alteró la base de desarrollo existente.
- `ruff check providers`, `python manage.py makemigrations --check --dry-run` y `python manage.py spectacular --validate --fail-on-warn --file /tmp/lx-red-schema.yml` finalizaron con éxito dentro del contenedor. Django aplicó `providers.0010_folder_network_center` en la base de demostración aislada.
- Se verificaron el límite y la unicidad en PostgreSQL, elegibilidad, aislamiento por colaborador, revocación de acceso, eliminación individual y administrativa de centros sin beneficios y paginación de la periferia.

## Frontend

Desde `frontend`, instalación con `pnpm install --frozen-lockfile`. Se ejecutó el siguiente conjunto focalizado.

```sh
pnpm exec vitest run --configLoader runner src/product/NetworkCanvas.test.tsx src/product/CatalogPages.test.tsx src/product/ProductApp.test.tsx src/product/QrFlow.test.tsx src/product/ConsumptionPage.test.tsx src/product/navigation/ClientNavigation.test.tsx src/product/CatalogOnly.test.tsx src/product/HomePage.test.tsx src/product/workspace --testTimeout 12000
```

Pasaron las 281 pruebas de los 12 archivos. Se verificaron el reemplazo del QR y respuestas tardías, la caída de la última página, la revalidación de una selección vacía, el regreso a la red con comprobante y los centros durante la carga. `pnpm run lint`, `pnpm run typecheck` y `pnpm run build` finalizaron correctamente. Vite advirtió sobre el tamaño del paquete principal.

## Recorrido de prueba

- En navegador se revisó el componente con datos sintéticos en escritorio y a 360 px, con dos centros, cambio de lista a red y hasta 15 comercios en la vista general.
- En la instancia aislada se ejecutaron `seed_demo` y `seed_demo_media`. Se configuraron los centros por la API de Colaborador. Con una sesión de Cliente de prueba se verificaron por HTTP dos enlaces de QR en el mismo orden. La primera red devolvió seis comercios y la segunda cuatro, cada una con dos centros distintos. La red pública continuó con seis negocios y sin el campo privado de centros.
- La visita y el regreso automático se verificaron con respuestas simuladas en Vitest. No se registraron consumos manuales adicionales. Los enlaces de QR, claves y accesos de demostración quedan fuera de Git.

## Fichas completas de beneficios

```sh
pnpm exec vitest run --configLoader runner src/product/HomeBenefitCard.test.tsx src/product/HomeFeatured.test.tsx src/product/HomeBenefitPreview.test.tsx src/product/CatalogPages.test.tsx src/product/NetworkCanvas.test.tsx src/product/QrFlow.test.tsx --testTimeout 15000
pnpm run typecheck
pnpm run lint
pnpm run build
```

Pasaron las 119 pruebas en seis archivos y los tres controles de frontend. Vite mantiene el aviso de tamaño del paquete principal. Se cubren los enlaces de las tarjetas y del título en lista móvil, el botón principal y otras ofertas del mismo negocio, el cierre de la ficha, las respuestas 403 y 404 y el cambio de QR con una solicitud pendiente.

En el navegador local se comprobó la ficha pública de Kuar desde «Ver beneficio completo» y la de Alakush al pulsar las iniciales de la tarjeta. Con la cuenta demo de Cliente y el QR de Bahía Ushuaia, las seis consultas HTTP de detalle privado coincidieron por identificador y título con la red y pertenecían a la selección del perfil. La interacción del diálogo privado se verificó con Vitest. El contrato OpenAPI sigue vigente.

La auditoría de la ejecución anterior del PR detectó avisos de semver y Vite. Esta modificación conserva las dependencias y los controles de auditoría.
