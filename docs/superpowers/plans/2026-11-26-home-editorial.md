# Plan de implementación: portada editorial de Llave Extra

> **Para agentes:** ejecutar por tareas con `superpowers:subagent-driven-development` o `superpowers:executing-plans`. Las casillas corresponden a una ejecución posterior; este documento no autoriza cambios en producto, publicación ni merge.

**Objetivo:** aplicar al inicio real (`/`) la composición editorial del prototipo del 07/11, con la identidad y el comportamiento de Llave Extra.

**Arquitectura:** mantener `ProductApp`, `ProductShell` y el contrato de `HomePage`; adaptar el marcado y los estilos del inicio, y componer los componentes públicos existentes. Una vista previa independiente dentro del inicio utiliza la primera página del catálogo público; el carrusel sigue teniendo su propia fuente editorial administrada.

**Stack:** React, TypeScript, CSS/Tailwind, Vite y Vitest del repositorio. Node 24.19.0 y pnpm 11.22.0; sin dependencias nuevas.

**Especificación:** [alcance y criterios visuales](#alcance-y-criterios-visuales) de este documento. Contexto vigente: [F2](../../plans/00-roadmap.md#task-9-f2---experiencia-principal-del-cliente), [destacados](../specs/2026-11-01-destacados-hero.md) y [selección por QR](../specs/2026-10-30-seleccion-qr-contextual.md).

## Alcance y criterios visuales

La referencia es la portada navegable que se revisó en la conversación del 07/11. Usar su captura como guía de composición y, si está disponible localmente, la maqueta original de 1487 × 1058 px como apoyo. Los archivos del prototipo no forman parte de las ramas inspeccionadas: recrear el diseño sobre el producto. Mantener el logo de `frontend/public/logo-llave-extra.png`, la fotografía acreditada `frontend/public/images/ushuaia-harbor.jpg`, Montserrat para títulos, Poppins para texto y los tokens `--client-orange`, `--client-petrol`, `--client-sand`, `--client-ink` y `--client-border`. Usar el naranja como acento principal. El contraste manda sobre el color del texto de muestra.

| Bloque | Adaptación al inicio real |
| --- | --- |
| Cabecera y pie | Conservar `ProductShell`, logo y navegación por sesión/rol. Ajustar densidad o alineación solo en `/` si la comparación lo requiere. La barra móvil autenticada mantiene Beneficios, escáner QR y Mi viaje; el pie mantiene contactos y créditos de imágenes. |
| Hero | Foto panorámica con contraste bajo el texto. Titular y descripción configurables con peso más ligero y sin saltos forzados. Acción principal «Explorar beneficios» a `/beneficios`; secundaria «Tengo un QR» a `/referencia`. Destacado compacto abajo a la derecha en escritorio; apilado en móvil. |
| Categorías y propuestas | Franja de categorías reales seguida de una vista previa de hasta tres beneficios públicos, en el orden del catálogo y con enlace a `/beneficios`. Cada ficha lleva a su detalle real. En móvil, una columna. |
| Recorrido y cierre | «Cómo funciona» en dos columnas cuando haya espacio, con `#como-funciona` y sus pasos existentes. Pasaporte con la gráfica del prototipo y `TripSummary` real. Enlace a `/tienda` con el estado actual de disponibilidad de canje. Red pública y mapa pasan a un tramo secundario después del pasaporte; se conservan su comportamiento y atribución. |

**Enfoque elegido:** un rediseño de presentación sobre el inicio existente. Importar la entrada de la demo acercaría la primera captura más rápido, pero duplicaría navegación, estados y datos con los que ya trabaja el producto. Tampoco se sustituye el diseño por una copia literal de la maqueta: su logo, tipografía y ofertas no representan la identidad ni la información oficiales.

**Interacción y acabado:** mantener movimiento breve ligado a acciones: cambio de destacado, respuesta al pulsar, foco visible y un cambio sutil de escala en las fotos al pasar el puntero. El pasaporte incorpora un sello gráfico de Ushuaia. No usar reproducción automática, efectos al desplazar la página ni transiciones para ocultar estados. Con movimiento reducido, los cambios de estado siguen siendo legibles e inmediatos.

**Ajuste del 27/11:** la acción de detalle en las tarjetas del inicio abre un modal con información pública y acceso a la ficha completa. Toda la tarjeta activa el mismo botón; los controles del carrusel no cambian. Resaltar el porcentaje solo cuando pueda identificarse sin inventar valor, tipo ni calificador. Esta decisión reemplaza el enlace directo desde la tarjeta previsto en T1/T2; no cambia las tarjetas de la página del catálogo.

## Restricciones de ejecución

- Trabajar en una rama `feature/home-editorial` desde `develop` actualizado y en un árbol limpio. Al redactar, el `develop` local (`d1f181d`) estaba ocho commits detrás de la referencia local `origin/develop` (`143e159`), sin commits propios. No se consultó el remoto. Revalidar la base al ejecutar, sin arrastrar los cambios sin commit de Mi viaje en el worktree actual. PR hacia `develop` solo cuando se autorice; no fusionar.
- Preservar `settings.home_title`, `settings.home_description`, `settings.site_name` y sus valores alternativos vigentes; la frase de la maqueta no reemplaza el texto administrado. Sin segundo encabezado principal, bandera de prototipo, diálogos simulados ni contenido ficticio.
- No tocar API, OpenAPI, Django, PostgreSQL, configuración administrativa, contratos QR ni `ProductApp` para obtener más datos. Preservar `id="contenido"`, `#como-funciona`, la ruta antigua `/recomendaciones` y la navegación existente. No mostrar selecciones privadas en `/`.
- Hero: únicamente la oferta pública devuelta con `featured=true`, seleccionada en backoffice; respetar el límite vigente de cinco, los estados de carga/error/vacío/apagado y la navegación manual existente. La vista previa pública nunca rellena el carrusel.
- Conservar la política de auditoría de CI. Si la excepción temporal de picomatch ya venció y una alerta bloquea el flujo, registrar el resultado y tratarlo como bloqueo separado; no ajustar la excepción, los locks ni dependencias para entregar la portada.

## Focos de revisión

| Caso | Comprobación prevista |
| --- | --- |
| Catálogo activo sin destacados | El hero muestra estado vacío; las categorías y la vista previa siguen disponibles; una oferta normal jamás ocupa el destacado (T1/T2). |
| El catálogo se apaga mientras una lectura está pendiente | Se ocultan las tarjetas; una respuesta tardía no repuebla ninguna vista; la recuperación vuelve a consultar la política vigente (T1/T2). |
| Etiquetas largas, caracteres acentuados o espacios en una categoría | El chip navega con el valor exacto, sin recorte; no hay desborde a 320 px con título personalizado largo (T2/T4). |
| Beneficio sin foto o medio retirado | Se mantiene el reemplazo de `PublicPhoto`, sin renderizar medios privados ni imágenes de la maqueta (T1/T2). |
| Cliente sin resumen, sesión cambiada o visitante anónimo | El pasaporte ofrece el acceso correcto y no muestra números de otra cuenta ni solicita datos de Mi viaje por su cuenta (T3/T4). |

### T1. Hero panorámico con destacados reales

**Archivos:** modificar `frontend/src/product/HomePage.tsx` y `frontend/src/product/FeaturedBenefits.tsx`; crear `frontend/src/product/ui/home.css`; verificar `frontend/src/product/HomePage.test.tsx`, `HomeFeatured.test.tsx`, `FeaturedBenefits.test.tsx` y `PublicPhoto.test.tsx` en sus ubicaciones actuales.

**Interfaces:** `HomePage({ settings?, trip? })` y props de `FeaturedBenefits({ benefit?, index, count, onSelect, children? })` se conservan. `useFeaturedCatalog()` sigue siendo la única fuente del carrusel; el detalle usa `/beneficios/:id`.

- [ ] Agregar una comprobación a `HomeFeatured.test.tsx` de que el destacado compacto sigue enlazando el ID del beneficio vigente y conserva un control con nombre accesible para anterior/siguiente. Conservar los casos existentes de carga, error, reintento, páginas tardías y cero destacados; ajustar solo los selectores que dependían de la composición anterior. Si no hay expectativa funcional nueva, no fabricar una prueba roja para CSS.
- [ ] Rehacer el hero con la foto acreditada, copy de `settings`, acciones existentes y la tarjeta compacta. Mantener contador/estado anunciado, control por teclado y vista sin imagen con `PublicPhoto` o la `BenefitCard` existente estilizada bajo el hero. Un detalle accesible por enlace, sin modales de ejemplo.
- [ ] Limitar los estilos a `.product-home` y evitar reglas nuevas de alcance global. Revisar los selectores del hero y el carrusel en `src/styles.css` y `ui/client.css`; retirar solo reglas obsoletas exclusivas del inicio que se hayan trasladado, conservando estilos compartidos.
- [ ] Desde `frontend/`, ejecutar `pnpm exec vitest run src/product/HomePage.test.tsx src/product/HomeFeatured.test.tsx src/product/FeaturedBenefits.test.tsx src/product/PublicPhoto.test.tsx`. Esperar salida 0; en navegador, verificar hero con cero, uno y cinco destacados y captura del caso con foto.

### T2. Franja de categorías y vista previa pública

**Archivos:** modificar `frontend/src/product/HomePage.tsx`, `frontend/src/product/ui/home.css` y `frontend/src/product/HomePage.test.tsx`; crear `frontend/src/product/HomeBenefitPreview.tsx` y `HomeBenefitPreview.test.tsx` en el mismo directorio.

**Interfaces:** `HomeBenefitPreview()` se monta cuando `enabled === true` en `HomePage`. Consume `usePublicCatalog(1, '', '', { pageSize: 3 })`, `BenefitCard({ benefit })` y `CatalogState`. La franja conserva `useCatalogCategories(enabled)`, `CategoryChips` y `catalogHref({ category, search: '', page: 1 })`.

- [ ] Escribir casos verificables: se consulta `page=1&page_size=3` sin `featured` y se muestran como máximo tres tarjetas en el orden recibido; el enlace de cada tarjeta usa su UUID; la vista previa no monta con catálogo apagado y no conserva tarjetas en error o recarga. Mantener la prueba de navegación con categoría exacta, incluida una cadena con acentos y espacios. Ejecutar los casos nuevos y verificar el fallo por comportamiento ausente.
- [ ] Montar la vista previa bajo la franja de categorías y reutilizar las tarjetas con su etiqueta de ejemplo cuando `demo` sea verdadero. La única lectura nueva de ofertas del inicio es la primera página de tres resultados; se reutiliza la comprobación de configuración del hook. No enumerar páginas, clonar el catálogo ni inferir categorías desde esas tarjetas. Si el hook detecta que el catálogo no está disponible, ocultar esta lista y dejar el resto de la portada utilizable; si falla, exponer reintento; si vuelve vacío, mostrar estado sin ofertas y no inventar tarjetas.
- [ ] Mantener «Ver todos los beneficios» como enlace real. Las categorías abren el catálogo filtrado, no filtran una muestra incompleta de tres tarjetas. Probar también «Todas las categorías» a `/beneficios` y un medio ausente con reemplazo.
- [ ] Ejecutar `pnpm exec vitest run src/product/HomePage.test.tsx src/product/HomeBenefitPreview.test.tsx src/product/HomeFeatured.test.tsx src/product/CatalogPages.test.tsx src/product/useCatalogCategories.test.tsx`; esperar salida 0.

### T3. Recorrido, pasaporte y navegación existentes

**Archivos:** modificar `frontend/src/product/HomePage.tsx`, `frontend/src/product/ui/home.css` y `frontend/src/product/HomePage.test.tsx`. `Layout.tsx` y `navigation/ClientNavigation.tsx` se usan como referencia; preferir no modificarlos. Si se requiere un ajuste exclusivo de cabecera, delimitarlo a `/` y añadir la regresión a `Layout.test.tsx` antes de editar el layout compartido.

**Interfaces:** `HowItWorks({ variant: 'home' | 'catalog' })`, `TripSummary({ wallet, progress })` y `NetworkCanvas()` sin carpeta. `/tienda`, `/mi-viaje`, `/referencia` y `/#como-funciona` conservan sus destinos.

- [ ] Cambiar el contrato de orden de `HomePage.test.tsx` para afirmar: hero, categorías, vista previa, recorrido, pasaporte, red y mapa. Cubrir visitante sin saldo y Cliente con resumen; no insertar lecturas de saldo, progreso o historial en la portada.
- [ ] Reordenar y estilizar el recorrido y pasaporte. Conservar los mecanismos y textos de `HowItWorks` sobre primera visita válida, QR/PIN, créditos y canje aún no habilitado; mantener intacta su variante de catálogo. Conservar `TripSummary` y los créditos OpenStreetMap, además de la red pública y su presentación adaptable. Para acciones de tienda, preferir el enlace existente en `HowItWorks` frente a duplicarlo con un diálogo o una ficha ficticia.
- [ ] Ejecutar `pnpm exec vitest run src/product/HomePage.test.tsx src/product/HowItWorks.test.tsx src/product/Layout.test.tsx src/product/ProductApp.test.tsx`; esperar salida 0. Comprobar que el inicio no añade navegación permanente a Recomendaciones ni duplica el escáner.

### T4. Verificación de integración y entrega

**Archivos:** actualizar `CONTEXT.md` y `ToDo.md` al implementar; registrar resultados en `docs/verification/home-editorial/README.md`. No cambiar OpenAPI si no cambia el contrato.

- [ ] Ejecutar desde `frontend/`: `pnpm install --frozen-lockfile` si falta el entorno, `pnpm lint`, `pnpm typecheck`, `pnpm run test` y `pnpm build`. Registrar comando, salida y bloqueos; no dar la suite por verde si fallan casos. PostgreSQL no es requisito para los cambios exclusivamente visuales; para la prueba HTTP con datos reales de desarrollo usar Docker Compose en un proyecto de prueba aislado, sin alterar datos existentes ni usar SQLite.
- [ ] Comparar la captura de `/` con la referencia a 1487 × 1058 y revisar 390 × 844 y 320 × 740, con fuentes e imágenes cargadas. Probar título largo, foco visible, teclado, controles de al menos 44 px, contraste, ausencia de desborde, estados vacíos/error y enlaces reales. Guardar capturas de escritorio y móvil junto con `visual-evidence.json` (tamaños, estados y hashes) según ui-taste. Justificar diferencias por marca, copy configurable o comportamiento real.
- [ ] En navegador comprobar visitante y Cliente autenticado: beneficio, categoría, `/#como-funciona`, QR, Mi viaje, tienda y mapa. Verificar que no hay datos privados ni duplicación de navegación, y que cambiar de sesión no muestra un resumen anterior. Distinguir respuestas simuladas de una comprobación sobre backend local.
- [ ] Revisar el diff completo frente a la base, documentar la evidencia y separar los cambios por comportamiento si se autoriza commit. Mensajes sugeridos: `feat(inicio): adapta el hero a la portada editorial`, `feat(inicio): presenta una muestra del catálogo público` y `feat(inicio): reorganiza el recorrido y el pasaporte`. Evitar incluir los archivos de demo, los assets comerciales de sus fixtures o trabajo ajeno.
