# Rediseño del inicio de Administración

**Plan de diseño · 4 de diciembre de 2026**

[Verificación de la implementación](../../verification/21-dashboard-administrador.md)

Quien administra Llave Extra eligió como prioridad detectar pendientes y actuar, con las visitas a la vista. El objetivo de `/gestion` es que pueda reconocer qué requiere atención, abrir la bandeja correcta en un clic y entender qué comercios están recibiendo visitas referidas. El rediseño abarca el inicio, las ayudas en configuración, altas y edición, y la incorporación de Clientes existentes como Prestadores o Colaboradores.

## Qué tomar de Colaborador y Prestador

El inicio administrativo actual muestra cuatro contadores de red y nueve bandejas con un peso visual parecido. Ya tiene enlaces con el filtro correcto, actualización manual, configuración vigente y actividad reciente. El problema de diseño es elegir por dónde empezar.

Revisé también los paneles conectados del entorno local `feature/prototipo-paneles-operativos`. El Prestador distingue visitas directas y referidas y tiene accesos a su trabajo pendiente. El Colaborador distingue clientes vinculados y visitas atribuidas y compara comercios con barras horizontales. Ambos ofrecen selector de período, cifras exactas y tabla accesible. Sus referencias son `OperationalDashboard.tsx`, `OperationalCharts.tsx` y `operational-dashboard.css` en `frontend/src/product/workspace/` de ese entorno. Al implementar, comprobar qué piezas están ya en la rama de integración. Se pueden reutilizar la presentación y los controles con datos administrativos y autorización propios.

## La pantalla propuesta

| Zona | En escritorio | Qué permite hacer |
|---|---|---|
| Cabecera | «Inicio de gestión», hora de la última lectura operativa y «Actualizar» | Saber cuán reciente es el estado del trabajo. |
| Arriba, a la izquierda | **Pendiente ahora**. Una acción principal y hasta dos secundarias, cada una con cantidad y verbo concreto | «Revisar pagos», «Preparar pedidos» o «Revisar beneficios» abre el listado con el filtro ya aplicado. «Ver las 9 bandejas» despliega todas en el mismo lugar. |
| Arriba, a la derecha | **Visitas atribuidas**. Total del período, fechas de Ushuaia y selector de 7 o 30 días. En la primera entrega, barras por comercio. Con la serie disponible, la evolución ocupa este lugar y las barras pasan debajo | Leer el dato sin abandonar la tarea. «Ver informe completo» abre Analítica con las mismas fechas y su desglose paginado. |
| Debajo | **Red activa** en una franja compacta con los cuatro indicadores enlazados. **Configuración vigente** con acceso a la pestaña correspondiente cuando exista. **Últimos cambios** en una cronología breve | Consultar el estado del programa y llegar a la configuración o al historial con un clic. La actividad completa sigue accesible. |

**Regla de prioridad propuesta.** Mostrar primero las bandejas con trabajo en este orden inicial: pagos en revisión, reintegros pendientes, cancelaciones abiertas, ajustes de créditos, pedidos por preparar, pedidos por entregar, productos sin stock, beneficios en borrador y prestadores en borrador. Es un orden editorial para el piloto. La cantidad queda junto a su bandeja, ya que una cancelación y un pedido pueden referirse a la misma operación. Las acciones del inicio abren fichas o listados, y las confirmaciones siguen en su pantalla de trabajo. Con las nueve bandejas en cero, mostrar «Todo al día» y mantener a mano las visitas y las bandejas.

**Identidad y navegación.** Conservar el logo, verde profundo de la barra lateral, fondo crema, títulos Montserrat, texto Poppins y naranja para la acción principal. Del panel operativo tomar los fondos claros, las barras con cifra al final y el tratamiento de las fechas. Mantener los accesos directos, los cuatro submenús actuales, la apertura del grupo correspondiente y el indicador de página activa. En móvil, conservar el botón «Menú» y ordenar el contenido como pendiente principal → visitas → resto de la operación. Los accesos secundarios a bandejas se pueden desplegar sin desplazar el gráfico al final de la página.

## Dos gráficos y la decisión que permite tomar cada uno

| Pregunta | Visualización e interacción | Fuente y alcance |
|---|---|---|
| ¿Qué comercios recibieron más visitas referidas? | Barras horizontales desde cero, nombre y cantidad exacta para los primeros cinco. Mostrar «5 de N comercios» cuando corresponda. «Ver todos» lleva al informe del período. | **Disponible hoy.** `GET /api/v1/admin/analytics/visits/`, página 1. El servidor ya ordena todos los comercios por visitas antes de paginar. Usar el total global de la respuesta. |
| ¿En qué días se concentraron esas visitas? | Línea diaria de visitas válidas atribuidas, con el día en curso marcado como parcial. Al seleccionar un punto se lee fecha y cantidad. Ofrecer «Ver datos en tabla» con idénticos valores. | **Requiere ampliar la API.** Propuesta aditiva: `include_series=true` en el mismo GET, con una serie ordenada de fecha, cantidad y marca de día parcial. El informe existente conserva su respuesta habitual si se omite el parámetro. |

Abrir con los últimos 30 días, igual que el informe actual. El selector solo afecta las visitas. Compartir los filtros de vigencia, atribución y exclusión de demostraciones del informe en PostgreSQL. La suma diaria debe coincidir con el total del período, incluidos los días completos con cero visitas. Mostrar «Sin visitas atribuidas en este período» cuando el cero está confirmado. Ante un fallo, ofrecer «Reintentar» en el módulo afectado. Si se revoca la sesión, retirar todos los datos privados. Mantener «Clientes vinculados» como indicador independiente en el informe completo, incluido su estado «No disponible».

## Ayuda en configuración y formularios de carga

Incorporar un botón «Ayuda sobre [campo]» junto a las etiquetas que implican una decisión. Abrir el tooltip al enfocar, pasar el puntero o tocar. Permitir cerrarlo con Escape y en móvil con otro toque o al tocar fuera. Mantener visibles los requisitos de carga, las unidades y los errores junto al campo. Ayuda y error pueden coexistir en la descripción accesible. El botón de ayuda nunca envía el formulario.

| Lugar | Ayuda propuesta |
|---|---|
| Configuración → Catálogo y red | **Catálogo público:** «Al cerrarlo, los beneficios dejan de verse en el catálogo público. Las carpetas con QR y las visitas elegibles siguen funcionando». |
| Configuración → Créditos y Tienda y retiro | **Créditos por primera visita:** «Se aplican a las nuevas visitas elegibles. Las ya registradas conservan su acreditación». **Punto de retiro:** explicar que los pedidos nuevos toman los datos guardados y los anteriores conservan los suyos. |
| Alta o edición de un beneficio | Agrupar prestador, publicación y vigencia. Al lado de «Destacado», explicar los cinco cupos y las condiciones para aparecer en portada. |
| Carga de prestadores, beneficios y productos | En imagen, dejar visibles los formatos admitidos por el control actual (JPG, PNG y WebP). Usar la ayuda para explicar la vista previa y cuándo se guarda el reemplazo. En productos, distinguir precio en pesos, precio en créditos y ajuste de stock por cantidad. |
| General, asignaciones y reglas de comisión | Indicar qué textos y contactos serán públicos, qué implica reasignar un negocio y cuándo se aplica la tasa global. Mantener al lado del botón las consecuencias que la persona necesita leer antes de confirmar. |

## Incorporar un cliente a la red

Agregar **Incorporar cliente a la red** dentro del submenú **Red y usuarios**. En la ficha de un Cliente activo, mostrar el mismo botón con la persona ya seleccionada. Ambos accesos abren el mismo formulario. Así se puede empezar por la tarea o por la cuenta, y el inicio sigue dando prioridad a los pendientes.

Hoy el panel permite elegir el rol al crear una cuenta. En una cuenta existente solo permite editar nombre, apellido y estado activo. La nueva acción incorpora a la persona con su mismo email e historial. El registro público sigue creando Clientes.

1. **Elegir a la persona.** Buscar por nombre, apellido o email entre Clientes activos. Mostrar nombre y email juntos para distinguir homónimos. Si se llegó desde su ficha, pasar directamente a elegir qué hará en la red.
2. **Elegir su trabajo.** Mostrar dos opciones con sus consecuencias a la vista. **Prestador · Administrar un negocio** pide seleccionar exactamente un negocio existente. Si todavía falta cargarlo, enlazar al alta de Prestador y permitir retomar la incorporación. **Colaborador · Recomendar beneficios** habilita su perfil y una carpeta propia inicialmente vacía. La persona podrá seleccionar beneficios concretos y compartir su QR.
3. **Revisar y confirmar.** Mostrar la persona, el cambio de Cliente al rol elegido y el negocio o carpeta que recibirá. Explicar que la cuenta conserva sus visitas, pedidos y créditos registrados, y que el nuevo rol reemplaza al de Cliente. Las operaciones exclusivas de Cliente, como acreditar visitas y canjear créditos, dejarán de estar disponibles con esa cuenta. Dar la opción de volver antes de confirmar. Tras el éxito, ofrecer «Ver negocio» o «Ver colaborador».

**Operación administrativa propuesta.** Crear un comando dedicado a estos dos destinos. El servidor exigirá Administrador activo con `is_staff` e `is_superuser` y verificará que la cuenta elegida siga siendo Cliente activo. Comprobar la versión de la cuenta y las relaciones pertinentes bajo bloqueo. Guardar el rol, la asignación a un único negocio o la habilitación del perfil, la revocación de sesiones anteriores y la auditoría en una sola transacción. Conservar credenciales y verificación de email. Ante relaciones previas incompatibles, mostrar el conflicto y abrir la ficha para revisarlo. La repetición del mismo comando recuperará su resultado original.

**Criterios para aceptar el flujo**

- Desde el submenú se puede encontrar a la persona por email. Desde su ficha se evita repetir la búsqueda. Ambas entradas funcionan con teclado y en móvil.
- Un alta de Prestador requiere negocio y al volver a ingresar la persona accede al negocio seleccionado. Un alta de Colaborador permite entrar a su carpeta habilitada y elegir el primer beneficio.
- PostgreSQL confirma que una doble confirmación produce una sola asignación y una sola entrada de auditoría. Si dos administradores eligen roles distintos al mismo tiempo, uno recibe el conflicto y puede consultar el resultado vigente. Un fallo al crear el vínculo revierte el cambio completo.
- Cubrir el intento de asignar `ADMIN`, la llamada desde otra clase de cuenta y la cuenta desactivada entre selección y confirmación. Verificar que los registros previos, el saldo y los pedidos se conserven y que la sesión anterior no adquiera privilegios nuevos.

## Orden de entrega y aceptación

1. **Inicio operativo con datos actuales.** Trabajar en `frontend/src/product/admin/Dashboard.tsx`, `api.ts`, `admin.css` y la lectura compartida de visitas. Conservar la navegación de `AdminWorkspace.tsx`. En una prueba con más de cinco comercios y más de una página, el ranking debe coincidir con los cinco primeros del informe. Probar nueve bandejas vacías, varias ocupadas y error analítico con bandejas utilizables. Las nueve acciones deben abrir su filtro actual.
2. **Ayudas y formularios.** Añadir ayuda opcional a los metadatos de `types.ts` y `data.ts`. Reutilizarla en `Settings.tsx`, `RecordForm.tsx` y en los campos específicos de `Actions.tsx` y `Commissions.tsx`. Integrar descripciones en `validation.ts`. Verificar con teclado y toque que la ayuda conserve el valor escrito, que se lea el error del campo y que los conflictos de versión y las confirmaciones sigan funcionando.
3. **Evolución diaria.** Ampliar `backend/analytics/referrals.py` y el esquema DRF de `backend/administration/analytics.py`. Reutilizar la presentación de las series de los otros paneles donde esté disponible. Verificar en PostgreSQL el cambio de día en Ushuaia, ceros, anulaciones, DEMO, exclusión de visitas directas, suma frente al total y denegación a cuentas sin permisos administrativos. En React, comprobar que al alternar períodos rápidamente se conserve el último resultado solicitado.
4. **Validación del recorrido.** Probar con una persona administradora tres tareas: abrir un pago en revisión desde Inicio, identificar el comercio con más visitas de la semana y explicar qué ocurrirá al cerrar el catálogo antes de guardarlo. Registrar dónde duda. Revisar escritorio, 320 px, zoom al 200 %, foco, lector de pantalla y retorno desde el informe. Verificar que ninguna gráfica dependa del color o del puntero para leer sus cifras.
5. **Incorporación a la red.** Entregar el comando administrativo, el formulario compartido y sus dos entradas como una funcionalidad independiente. Tomar como base los controles en `backend/administration/operations.py`, la edición de cuentas en `resources.py` y el submenú de `frontend/src/product/admin/AdminWorkspace.tsx`. Actualizar OpenAPI y la guía de Administración. Probar ambos destinos de extremo a extremo con cuentas sintéticas y los criterios de concurrencia sobre PostgreSQL.

En cada entrega, ejecutar las pruebas focales existentes de Administración, `pnpm run lint`, `pnpm run typecheck` y `pnpm run build` desde `frontend/`. Para la serie, ejecutar `python -m pytest -q analytics/tests/test_admin_visits.py administration/tests` en el backend de pruebas con PostgreSQL, validar el esquema OpenAPI y documentar el contrato en `docs/api.md`. Actualizar la guía del panel, el contexto y el seguimiento al entregar funcionalidad comprobada.

**Referencias del proyecto.** [Guía de Administración](../../panel-administracion.md) · [Plan de analítica E6](../../plans/06-analitica-salida.md) · [Implementación actual del inicio](../../../frontend/src/product/admin/Dashboard.tsx) · [Consulta administrativa de visitas](../../../backend/analytics/referrals.py).
