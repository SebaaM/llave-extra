# Portada editorial: verificación local

Implementación en `feature/home-editorial`, sobre `143e159` (referencia local de `origin/develop`). El [plan](../../superpowers/plans/2026-11-26-home-editorial.md) documenta el alcance y la referencia visual. La portada conserva el logo, Montserrat/Poppins, la fotografía acreditada de Ushuaia, la paleta y los textos administrados. La composición incluye el hero panorámico, un carrusel manual más compacto, categorías reales, hasta tres ofertas públicas y el pasaporte con sello de 54° S.

## Comprobaciones

| Comprobación | Resultado |
| --- | --- |
| `pnpm install --frozen-lockfile --offline` | Salida 0 con pnpm 11.22.0. Sin cambios de dependencias ni lockfile. |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | Salida 0. Vite advierte que el chunk principal supera 500 kB minificados. |
| `pnpm run test:proxy`; `pnpm run test:audit` | 1/1 y 24/24. La segunda orden valida la política local, no consulta el registro de npm. |
| `pnpm exec vitest run --configLoader runner --maxWorkers=4 --fileParallelism` | 465/465 pruebas, 45 archivos. Runner de Vite para el entorno Windows; los avisos JSDOM de navegación fuera del documento no produjeron fallos. |
| Revisión independiente | Verificó uso de fuentes públicas, destinos y composición por tarea. Detectó dos defectos de contraste y una desalineación; se corrigieron y se verificó en Edge el color activo del carrusel y la alineación. |
| Edge headless, 1487 × 1058, 390 × 844 y 320 × 740 | Sin desborde horizontal, incluso con titular largo a 320 px. Montserrat/Poppins y cuatro imágenes cargadas. Comparación visual con la maqueta; el diseño usa los datos y la identidad del producto, sin afirmar equivalencia exacta. |
| Interacción | Anterior por teclado y siguiente por puntero; hover del número activo mantiene petróleo. «Gastronomía» abre el catálogo con el filtro exacto. Sin animación del destacado con movimiento reducido. Con cero destacados se conservan las ofertas normales; el catálogo deshabilitado retira la muestra. La sesión simulada conserva el resumen y la barra móvil con escáner. |

Las capturas y el registro `visual-evidence.json` se guardan en `.superpowers/sdd/2026-11-26-home-editorial/captures/` en el worktree de implementación (carpeta ignorada). Se renderizó la aplicación, con un servidor de respuestas locales sintéticas y una cuenta ficticia; se omitió la carga remota del mapa en el ensayo. Se verificaron el contenedor y la atribución del mapa, no el servicio externo. No se probó autenticación real, cámara física ni backend PostgreSQL en esta entrega de frontend. No se consultó npm audit en red ni se cambió su política.

## Límites

El carrusel se alimenta exclusivamente de destacados vigentes seleccionados por el Administrador. La lista usa la primera página del catálogo público y mantiene su propia fuente. No se modificaron OpenAPI, autorización, contratos QR, reglas de crédito, compra ni canje. Este informe registra las verificaciones locales; no acredita la integración en `develop`.

## Bonificaciones y vista rápida — 27/11

- El carrusel y la muestra del inicio reutilizan `HomeBenefitCard`. El botón cubre la tarjeta, con apertura por teclado, modal nativo, cierre y devolución de foco. La ficha pública completa conserva su enlace. No se añadieron solicitudes de detalle ni se cambió el catálogo general.
- El resaltado se deriva solo de frases explícitas de descuento o bonificación publicadas en el beneficio. Conserva «Hasta» y las condiciones completas. Porcentajes de seña o comisión y frases con valores incompatibles no se presentan como descuento.
- La verificación funcional se hace en Edge con datos sintéticos: clic sobre una foto del carrusel y sobre el título de una tarjeta de la muestra, Escape, cierre visible, movimiento reducido y destino de la ficha. Las capturas quedan en `.superpowers/sdd/2026-11-26-home-editorial/captures-benefits/`.
- Resultado: Edge aprobó a 1487 y 390 px, incluido el regreso del foco y la reapertura con Espacio. El inicio a 320 px no desborda. Se corrigió una transformación al pulsar que cambiaba el área clicable antes de soltar el puntero.
- `pnpm exec vitest run src/product/HomeBenefitCard.test.tsx src/product/HomePage.test.tsx src/product/HomeFeatured.test.tsx src/product/HomeBenefitPreview.test.tsx src/product/FeaturedBenefits.test.tsx src/product/CatalogPages.test.tsx --configLoader runner --maxWorkers=3 --fileParallelism`: 49/49. `pnpm lint` y `pnpm build --configLoader runner` (incluye tipos): salida 0.
- Preparación del PR, 27/11: suite completa con `pnpm exec vitest run --configLoader runner --maxWorkers=4 --fileParallelism`: 472/472 en 46 archivos. `pnpm run test:proxy`: 1/1; `pnpm run test:audit`: 24/24. Lint, tipos y build aprobados nuevamente.

## Login de develop — 03/12

- Base de integración: `b0cb7c7`. Se reutiliza el estilo de acceso de develop; el diseño compacto queda en registro y recuperación. En móvil, no se superponen los flotantes al formulario de ingreso: «Crear mi cuenta» sigue visible y «Contacto» se conserva en el pie.
- Edge con respuestas sintéticas a 1280, 390 y 320 px: carga de foto, sin desborde horizontal, botón principal descubierto, email inválido asociado a su campo y control mostrar/ocultar contraseña. Registro y recuperación mantienen el diseño compacto.
- Las pruebas de recorrido verifican los accesos desde la cabecera: QR del negocio → login → PIN, y QR de recomendaciones → login o registro → selección, sin recargar ni copiar tokens fuera de la memoria.
- `pnpm lint`, `pnpm build --configLoader runner` (incluye tipos), proxy y política local de auditoría: salida 0. Ruff y validación OpenAPI: salida 0. No se pudo repetir la integración de Django/PostgreSQL en este corte porque el motor local de Docker no arrancó; el plan del 01/12 registra las pruebas de propuestas de esa fecha.
- La auditoría de red bloqueó por tres alertas en el lockfile preexistente. No se cambiaron el lockfile ni la política; revisar el resultado de CI antes de integrar.

## Contraste y acceso del hero — 04/12

- La edición turística aplicaba tinta oscura al título aunque el fondo era una foto oscurecida. El hero declara su propio marfil y refuerza el degradado detrás del texto sin cambiar el resto de la edición.
- El acceso de validación se reemplaza por un párrafo debajo de los accesos. Continúan el enlace al catálogo, el QR de recomendaciones y la ruta de validación desde un QR del negocio.
- Edge con el entorno Compose, a 1440, 1024, 390 y 320 px: sin desborde; el título y el texto nuevo superan 4.5:1 incluso al calcular el degradado sobre blanco. Verificados los enlaces y la posición del párrafo.
- Vitest (`HomePage`, `HomeFeatured`, `ProductApp` y `QrFlow`): 75/75. `pnpm lint`, `pnpm build --configLoader runner` e Impeccable focal: salida 0.

## Pie de página y Contacto — 04/12

- En Edge, a 1440, 390 y 320 px, el pie ocupa todo el ancho sin desborde ni superponer los flotantes a sus enlaces. Contraste medido: 9.09:1 en enlaces y texto secundario, 7.27:1 en el botón «Contacto».
- Al hacer clic desde el pie se abre `/contacto`, la vista queda en la parte superior y recibe foco el título. Desde la misma página, Enter sobre «Contacto» vuelve arriba sin duplicar el historial.
- Pasaron 47 pruebas de Layout, ContactPage, PublicPages y ProductApp; lint, tipos, build e Impeccable focal. Se conservaron los datos configurados y no se enviaron mensajes.
- Preparación del PR: Vitest en HomePage, HomeFeatured, Layout, ContactPage, ProductApp, QrFlow y PublicPages con `--configLoader runner --testTimeout 15000`: 100/100. Lint y build con tipos: salida 0.
- El primer CI del ajuste detectó tres consultas ambiguas del menú después de sumar el encabezado «Hablemos». Las pruebas ahora identifican el encabezado principal dentro de `main`, sin cambiar la navegación. Vitest en ClientNavigation y Layout: 49/49; lint y tipos aprobados.
