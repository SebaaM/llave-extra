# Verificación del rediseño de Administración

El cierre del pulido de todas las secciones y la guía de revisión se registran en [Qué mirar y probar en Administración](22-recorrido-pulido-administracion.md).

**Fecha** 4 de diciembre de 2026. [Plan](../superpowers/plans/2026-12-04-rediseno-dashboard-administrador.md) · [Guía de uso](../panel-administracion.md)

## Frontend

- `pnpm install --frozen-lockfile`, `pnpm run lint`, `pnpm run typecheck` y `pnpm run build` finalizaron correctamente. Vite notificó que el archivo principal minificado pesa 517,54 kB.
- `pnpm exec vitest run --configLoader runner --pool=vmThreads src/product/admin src/product/ProductApp.test.tsx` aprobó 92 pruebas. Cubre bandejas, período más reciente, ranking, ayuda y confirmación o reintento para ambos destinos del alta.
- `pnpm run test:proxy` aprobó 1 prueba y `pnpm run test:audit` aprobó 24 pruebas de la política de auditoría. La suite general de Vitest con `--pool=vmThreads` aprobó 437 de 442. Los cinco fallos ocurrieron en `QrFlow.test.tsx`. La reejecución aislada mediante `pnpm exec vitest run src/product/QrFlow.test.tsx --configLoader runner --maxWorkers=1` aprobó sus 38 pruebas.
- El detector de Impeccable devolvió una lista vacía para los componentes nuevos del inicio, visualizaciones, incorporación y ayuda.

## Navegador

Vista previa con respuestas sintéticas. En escritorio se verificó que «Revisar pagos» abre `/gestion/pedidos?state=PAYMENT_REVIEW`, que 7 días conserva las fechas al enlazar el informe y que las flechas cambian la fecha leída en el gráfico. A 320 px se comprobó el orden pendiente → visitas → red y la ausencia de desbordamiento horizontal. Desde el submenú móvil se llegó a la confirmación de Prestador con la cuenta y el negocio elegidos. La ayuda de Catálogo se abrió con el teclado y se cerró con Escape.

Quedan pendientes la prueba de uso con una persona administradora y la revisión con lector de pantalla.

## Backend

La verificación usó PostgreSQL 18 aislado en un puerto local propio y las dependencias de `uv.lock` bajo Python 3.13.12. La versión 3.13.16 indicada por el proyecto no estaba disponible en el entorno. `python -m ruff check .`, `python manage.py makemigrations --check --dry-run` y `python manage.py spectacular --validate --fail-on-warn` terminaron correctamente.

La instalación local de Redis quedó bloqueada por un tiempo de espera de WSL. En las pruebas de PostgreSQL se sustituyó únicamente la limpieza de Redis del fixture común. Las pruebas de este alcance usan PostgreSQL real para consultas, bloqueo de filas y transacciones.

La pasada focal aprobó 28 pruebas en `analytics/tests/test_admin_visits.py`, `administration/tests/test_onboarding.py` y `administration/tests/test_security_matrix.py`. Comprueba ambos destinos, acceso con la sesión nueva, conservación del historial, revocación de sesiones, competencia entre dos administradores, recuperación idempotente y guardado técnico con una ficha obsoleta.

La pasada ampliada sobre `analytics/tests/test_admin_visits.py administration/tests -k "not invite"` aprobó 94 pruebas. Dos pruebas de consumo devolvieron 429 al intentar aplicar el límite de intentos sin Redis. La prueba de envío de invitaciones quedó excluida por la misma dependencia.

## Validación pendiente

Recorrer el inicio con una persona administradora antes del piloto. Quedan pendientes una comprobación con lector de pantalla y la comprobación de los flujos dependientes de Redis en el entorno completo.

## Revisión del Inicio y reinicio local

El worktree se adelantó hasta `origin/develop` en `58805c6` y conservó las ediciones del panel y de Mi viaje. El Inicio usa papel cálido, tipografía oscura y acentos naranjas de los paneles operativos de Colaborador y Prestador. La serie diaria sigue visible al confirmar cero visitas. El ranking muestra un estado vacío cuando el período carece de comercios con visitas.

`pnpm run lint` y `pnpm run typecheck` finalizaron correctamente. Pasaron las 89 pruebas administrativas, incluida la regresión de la gráfica en cero. En la corrida conjunta hubo seis fallos de navegación de Cliente. La reejecución aislada de `ProductApp.test.tsx` pasó sus 23 pruebas. Ruff y la validación de OpenAPI finalizaron correctamente.

Docker Compose reconstruyó y reinició el frontend y el backend con los volúmenes existentes. El panel respondió HTTP 200 en `http://localhost:8080/gestion` con los nuevos estilos. El informe autenticado devolvió 30 días y cero visitas. Propuestas del inicio y Actividad financiera respondieron HTTP 200.

## Primera tanda de pulido operativo

Se revisó la estructura de las rutas de Administración para delimitar la primera entrega. Inicio reúne pendientes y visitas. Usuarios, Prestadores, Colaboradores e Incorporación comparten el trabajo sobre la red. Beneficios, Destacados y Propuestas usan criterios de publicación distintos. Productos, Categorías y Movimientos de stock comparten inventario. Consumos, Billeteras, Ajustes y Reglas de créditos muestran la acreditación y su historial. Comisiones y sus reglas tienen su propio recorrido. Analítica de visitas, Actividad financiera y Actividad de auditoría tienen filtros acordes a cada informe. Configuración y Mi cuenta reúnen preferencias del sitio y datos de sesión, respectivamente.

La implementación de esta tanda se limita a Pedidos, Cancelaciones y Operaciones de pago. El patrón es mostrar la identidad y el estado junto a la acción disponible, pasar los filtros por la URL, presentar un resumen al abrir la ficha y preservar un destino de foco al regresar. El botón de cada fila lleva a la sección de acción. Reintegros y decisiones sobre cancelaciones tienen su ubicación propia. Los permisos, los comandos y el contrato API se preservan.

- Navegador a 1280 y 390 px con datos sintéticos. Se buscó por email, se alternaron estados, se abrió la ficha y se confirmaron la preparación y entrega simuladas con teclado. Al volver, se conservaron la búsqueda y el filtro. El foco volvió a la fila en Cancelaciones y al título de Pedidos cuando el cambio de estado sacó la fila del filtro. Se verificaron el ingreso a la decisión de cancelación y al formulario de reintento de pago.
- `pnpm exec vitest run --configLoader runner --pool=vmThreads src/product/admin` aprobó 90 pruebas en la última ejecución. Una pasada anterior tuvo un fallo intermitente en Propuestas del inicio al comprobar el guardado. La regresión de esta tanda cubre búsqueda, estado, medio y página en los enlaces de ida y vuelta, y la separación del reintegro.
- `pnpm run lint`, `pnpm run build --configLoader runner` y `git diff --check` finalizaron correctamente. El detector de Impeccable devolvió `[]`. Se reconstruyó el frontend de Docker y las tres rutas respondieron HTTP 200 en el entorno local. Las tres consultas autenticadas también respondieron correctamente y devolvieron cero registros en la base local.

La ejecución de acciones en navegador usó una API simulada. El entorno Docker sirvió la interfaz para revisión con sesión administrativa existente.

## Segunda tanda de pulido operativo

Productos, Categorías de tienda y Movimientos de stock usan el patrón de la primera tanda. La publicación, la disponibilidad y el ajuste están juntos en Productos. Las categorías muestran su estado y enlazan al conjunto de productos correspondiente. El historial muestra la variación y el stock resultante y mantiene el vínculo con la ficha del producto. Los filtros, el orden y la página se conservan al volver. La edición de categorías separa el control de visibilidad y conserva la confirmación original.

- En navegador se probó con teclado buscar un producto, filtrar por stock bajo, abrir el ajuste y registrar el paso de 2 a 7 unidades. En escritorio se verificó el movimiento generado, el filtro de producto y la restauración de foco en su fila. A 390 px se verificó el mismo ajuste, la ausencia de desbordamiento horizontal y la vuelta a la búsqueda y vista originales cuando el producto salió del filtro. También se verificó el aviso previo a desactivar una categoría y se canceló la confirmación. Los datos y las escrituras del navegador fueron sintéticos.
- `pnpm exec vitest run --configLoader runner --pool=vmThreads src/product/admin` aprobó 91 pruebas. La regresión cubre la entrada desde la bandeja histórica de agotados, la conservación de búsqueda y orden y los enlaces entre ajuste, listado e historial.
- `pnpm run lint`, `pnpm run build --configLoader runner` y `git diff --check` finalizaron correctamente. El detector de Impeccable devolvió `[]`. El frontend reconstruido en Docker sirvió las tres rutas con HTTP 200. La API con sesión administrativa de prueba devolvió cero registros para esas colecciones en la base local.

## Tercera tanda de pulido operativo

Usuarios, Prestadores, Colaboradores e Incorporar cliente a la red comparten la jerarquía de los paneles operativos. Se mantienen los filtros y la página de origen al volver. La gestión de asignaciones y carpetas tiene acceso desde las filas, y los cambios sensibles de acceso, PIN, QR y selección se agrupan aparte. El QR sigue consultándose por solicitud autorizada. La incorporación conserva las versiones, el comando y la revisión previa del cambio de rol.

- Se probó con teclado la búsqueda y la incorporación a Prestador a 1280 px, y a Colaborador a 390 px. Al volver, se mantuvieron la búsqueda y el filtro de Cliente. Cuando la fila quedó fuera del filtro por el cambio de rol, el foco volvió al encabezado. También se verificaron el retorno a una fila visible, la lectura de una carpeta, el acceso al formulario de asignaciones y la sección activa del menú lateral. La muestra usó datos y escrituras simulados.
- `pnpm exec vitest run --configLoader runner --pool=vmThreads src/product/admin` aprobó 92 pruebas. La regresión comprueba el contexto de Usuarios durante la incorporación y el alta intercalada de un negocio. `pnpm run lint`, `pnpm run build --configLoader runner` y `git diff --check` finalizaron correctamente. El detector de Impeccable devolvió `[]`.
- En el servidor local de Docker se verificaron las cuatro rutas de Administración y las consultas autenticadas de la base de demostración. Respondieron correctamente con 10 usuarios, 12 prestadores y 2 colaboradores, sin cambiar roles en esa base.

## Cuarta tanda de pulido operativo

Beneficios, Beneficios destacados y Propuestas del inicio muestran por separado publicación, fechas de vigencia y selección editorial. Desde cada listado se puede abrir la ficha y conservar la búsqueda, la página y el foco al volver. Las marcas del carrusel se guardan al aplicar la acción. Propuestas conserva la edición ordenada y el guardado explícito con su versión vigente.

- En navegador se comprobó con teclado buscar un beneficio vencido, abrir directamente su edición, guardar y volver al registro filtrado. En el carrusel se verificó la selección inmediata, el estado presionado y la recuperación de foco. A 390 px se verificaron la búsqueda, el retorno a una ficha, el orden y el guardado de propuestas. Se comprobó la presentación sin desbordamiento a 1280 y 390 px. Los cambios de datos se realizaron en una muestra sintética.
- `pnpm exec vitest run --configLoader runner --pool=vmThreads src/product/admin` aprobó 93 pruebas. La regresión verifica la búsqueda y paginación al volver del detalle al carrusel. `pnpm run lint`, `pnpm run build --configLoader runner` y `git diff --check` finalizaron correctamente. El detector de Impeccable devolvió `[]`.
- El frontend de Docker respondió con HTTP 200 en las tres rutas. Las lecturas autenticadas de la base de demostración devolvieron 11 beneficios y las selecciones de destacados y propuestas vacías.
