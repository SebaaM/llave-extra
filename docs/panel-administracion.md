# Panel de administración

El espacio habitual del Administrador está en `/gestion`. Ingresar con una cuenta administrativa existente desde `/ingresar` lleva al panel. El servidor exige que la cuenta esté activa, tenga rol Administrador y conserve los permisos administrativos requeridos. El registro público crea solamente cuentas de Cliente.

## Inicio y gestión

**Pendiente ahora** propone las próximas acciones según las bandejas con trabajo. Cada acción abre el listado filtrado. **Ver las 9 bandejas** despliega todos los accesos y **Actualizar** vuelve a consultar el estado operativo. Debajo figuran los indicadores de Red activa, los accesos a Configuración y los últimos cambios.

**Visitas atribuidas** muestra la evolución diaria y hasta cinco comercios ordenados por visitas válidas atribuidas en el período de 7 o 30 días. Cuando el período tiene cero visitas, la línea se mantiene visible en cero y el ranking indica que no hay registros. El día actual se identifica como parcial. El control del gráfico permite recorrer las fechas con las flechas del teclado y **Ver datos en tabla** muestra las cantidades exactas. **Ver informe completo** abre Analítica de visitas con el mismo período.

**Inicio, Pedidos, Productos y Beneficios** tienen acceso directo. El resto del menú se organiza en cuatro grupos desplegables:

- **Red y usuarios** reúne usuarios, prestadores, colaboradores e incorporación de clientes.
- **Tienda** reúne categorías de tienda, movimientos de stock, cancelaciones y operaciones de pago.
- **Créditos y visitas** reúne consumos, billeteras, ajustes, reglas de créditos, **Analítica de visitas** y **Actividad financiera**.
- **Administración** reúne actividad y configuración.

El menú abre automáticamente el grupo de la sección actual al entrar a una lista o ficha. **Mi cuenta** queda en la cabecera, junto a **Salir**. Las listas admiten búsqueda, filtros disponibles por recurso y paginación. La ficha permite editar los campos habilitados y ejecutar las acciones compatibles con su estado actual.

Los selectores de relaciones permiten buscar por nombre o email. Seleccionar un beneficio para un colaborador agrega únicamente esa oferta concreta a su carpeta. Asignar un usuario Prestador requiere respetar su único negocio; la reasignación debe ser explícita.

Los QR se consultan y descargan desde la ficha correspondiente. Renovarlos invalida las referencias anteriores. El PIN se ingresa en su formulario protegido; nunca se muestra su valor guardado. No compartir capturas de QR, PIN ni datos de cuentas reales.

## Pedidos, cancelaciones y operaciones de pago

En **Pedidos**, usá el email del cliente y las vistas **Por preparar**, **Por entregar**, **Pagos en revisión** o **Reintegros pendientes**. Cambiar de vista conserva la búsqueda y los filtros aplicados, y vuelve a la primera página. **Más filtros** reúne el medio, el identificador del cliente y las fechas. En **Cancelaciones** se puede buscar por email y filtrar por estado. **Operaciones de pago** usa estado, tipo y fecha.

Desde el listado, el enlace de cada registro abre su ficha y la acción de la fila lleva directamente a la sección donde se ejecuta. La ficha muestra el estado, los datos clave y las relaciones con el pedido. Los artículos y el historial se consultan por separado. Las decisiones de cancelación tienen su propio bloque y los reintegros se abren aparte. Las operaciones que requieren motivo y confirmación conservan esos pasos.

**Volver al listado** restaura los filtros, la búsqueda y la página. El foco vuelve al registro si sigue visible. Si el nuevo estado lo dejó fuera del filtro, el foco pasa al título del listado.

## Productos, categorías e inventario

En **Productos**, buscá por nombre o descripción y consultá las vistas **Stock bajo**, **Agotados** y **Con stock**. Cambiar de vista conserva la búsqueda y los otros filtros aplicados. **Más filtros y orden** reúne categoría, modalidad de precio y orden. Cada fila muestra la publicación, las unidades disponibles y los precios. En móvil, esos datos y **Ajustar stock** aparecen en la misma ficha de fila.

**Ajustar stock** lleva al formulario de inventario del producto. Ingresá una entrada o salida con su cantidad y motivo, y revisá las existencias resultantes antes de confirmar. **Ver historial de movimientos** abre el historial filtrado para ese producto. Desde cada movimiento se pueden consultar la variación, las unidades resultantes, el motivo y la cuenta que lo registró. Al volver al listado se recuperan la búsqueda, los filtros, la página y el foco.

En **Categorías de tienda**, las vistas **Activas** e **Inactivas** ayudan a identificar cuáles están visibles. **Ver productos** abre el listado filtrado por esa categoría. Al editar, **Visibilidad en la tienda** agrupa el cambio de estado y, antes de desactivar, la confirmación indica cuántos productos publicados quedarán ocultos.

## Red y usuarios

En **Usuarios**, buscá por nombre, apellido o email, y elegí una vista por rol. **Más filtros** reúne el estado de la cuenta y la verificación de email. Cada fila muestra estos datos y ofrece iniciar la incorporación para un Cliente activo. La ficha separa la edición de los datos personales del control de acceso a la cuenta.

En **Prestadores**, filtrá por publicación y usá **Gestionar acceso** para consultar los usuarios asignados y vincular a otro. En **Colaboradores**, **Ver carpeta** consulta la selección de beneficios y abre las acciones de gestión. La ficha mantiene accesos al QR vigente y al informe de visitas del colaborador. Quitar acceso, actualizar el PIN, quitar un beneficio y renovar un QR se presentan aparte de las acciones habituales.

**Volver al listado** recupera los filtros, la búsqueda, la página y el foco. Si un cambio deja el registro fuera del resultado, el foco pasa al encabezado del listado.

## Incorporar cliente a la red

Entrá desde **Red y usuarios → Incorporar cliente a la red** o desde la ficha del Cliente activo. Elegí la persona por nombre, apellido o email. Para **Prestador**, elegí un único negocio. Para **Colaborador**, se habilita una carpeta vacía para que la persona elija beneficios de su catálogo privado. El formulario permite revisar la asignación antes de confirmarla.

El nuevo rol reemplaza el de Cliente en la misma cuenta y la persona vuelve a iniciar sesión. Las visitas, los pedidos y el saldo previo se conservan. Administración puede seguir gestionando los pedidos existentes. **Volver a usuarios** recupera el contexto de búsqueda, incluso cuando se intercaló el alta de un negocio. Si aparece un conflicto, consultá la ficha actual. Si la respuesta quedó pendiente de confirmación, usá **Reintentar incorporación** para recuperar el resultado del mismo intento.

En la administración técnica de Django, el rol y el permiso de superusuario de una cuenta vinculada se muestran como datos de solo lectura. Las demás ediciones de la ficha siguen disponibles.

## Beneficios y portada

En **Beneficios**, buscá por beneficio o prestador y usá las vistas **Vigentes del catálogo**, **Borradores** y **Elegidos para el carrusel**. La ficha muestra por separado publicación, fechas de vigencia y selección para el carrusel. **Editar beneficio** abre el formulario desde la fila. Al volver, se recuperan los filtros, la página y el foco del listado de origen.

### Beneficios destacados

Cada fila permite **Destacar** o **Quitar**. Quitar sigue disponible aunque los cinco cupos estén ocupados. El resumen reúne la selección y los cupos. Al abrir una ficha desde los destacados, **Volver a destacados** conserva la búsqueda y la página.

Entrá en **Beneficios destacados** para buscar por beneficio o prestador y ver todos los registros, incluidos borradores e inactivos. La selección actual y el contador aparecen encima del listado. Usá **Destacar** para sumar un beneficio y **Quitar** para liberar uno de los cinco cupos. Cada acción se guarda en el momento.

Un beneficio seleccionado ocupa un cupo aunque todavía no aparezca en el inicio. El carrusel muestra solo los beneficios publicados y vigentes de prestadores publicados cuando el catálogo público está habilitado.

### Propuestas del inicio

En **Propuestas del inicio** (`/gestion/propuestas-inicio`), buscá por beneficio o comercio, agregá hasta tres, ordenalos con **Subir** o **Bajar** y seleccioná **Guardar selección**. El contador indica cuándo hay cambios sin guardar. Quitar todas las propuestas deja la sección en modo automático. El carrusel conserva su propia selección.

Un beneficio guardado que todavía no está publicado o ya no está vigente no aparece en Inicio. Los espacios libres se completan con ofertas públicas vigentes, dando prioridad a comercios distintos y evitando repetir las del carrusel cuando hay alternativas. Si el catálogo está deshabilitado, la selección no se muestra.

## Consumos, billeteras y ajustes de créditos

- En **Consumos** buscá por Cliente o comercio y filtrá por estado. La ficha muestra la procedencia, los créditos otorgados y el acceso a la billetera. La anulación tiene su propia sección.
- En **Billeteras** revisá el saldo y la disponibilidad de canjes. Los movimientos enlazan a su registro de origen cuando se puede identificar.
- En **Ajustes de créditos** abrí **Pendientes** y revisá el consumo de origen o el saldo antes de resolver. Al volver se recupera el contexto del listado.
- En **Reglas de créditos** buscá un prestador, consultá el valor aplicable y elegí **Editar regla**. La ficha enlaza a la recompensa general y separa la eliminación de la regla por prestador.

## Configuración del sitio

Los botones **Ayuda sobre…** explican el efecto de los campos de configuración y carga. Se pueden abrir con teclado, puntero o toque. Los requisitos y errores se muestran junto a sus campos.

Cada pestaña agrupa los campos por tarea y se guarda de manera independiente. Al lado de **Guardar este grupo** podés ver si hay cambios pendientes, si se están guardando o si ya se guardaron.

- **General:** nombre, título y descripción de portada, texto del pie y contactos públicos. El logo gráfico conserva la identidad actual.
- **Catálogo y red:** visibilidad del catálogo público y presentación de la red, con vista previa local. Cerrar el catálogo no revoca las carpetas privadas ni los consumos elegibles.
- En **Créditos** se editan la recompensa base, la meta de visitas y los hitos con créditos extra. Las excepciones por negocio se administran en **Reglas de créditos**.
- **Tienda y retiro:** nombre, dirección, horarios y habilitación del punto de retiro para pedidos nuevos. Los pedidos anteriores conservan su información. El proveedor de pagos se consulta y no se cambia desde este panel.

### Publicar hitos de créditos

1. En **Gestión → Configuración → Créditos**, agregá un hito con la cantidad de visitas válidas y el importe extra. Los umbrales tienen que ser distintos y quedar dentro de la meta.
2. Elegí **Revisar publicación**. La vista previa muestra las marcas del pasaporte y estima cuántos clientes ya califican y cuántos créditos les corresponden.
3. Elegí **Publicar configuración**. El servicio `credit-worker` procesa a los clientes anteriores por lotes. La sección **Acreditación de bonos** muestra el avance. Si falla, elegí **Reanudar acreditación** dentro de la ficha vigente. En instalaciones sin Compose, ejecutar `python manage.py process_milestones --watch` bajo el supervisor de procesos local.

Los bonos ya acreditados guardan su importe. Si una anulación reduce el total por debajo de un hito, el sistema revierte el bono. Si el saldo resulta insuficiente, **Ajustes de créditos** muestra por separado el importe de la visita, el bono por revertir y el nuevo bono a conciliar cuando el cliente recupera el hito. Los canjes quedan en revisión mientras haya un ajuste pendiente.

### Ubicar prestadores en el mapa

En **Gestión → Prestadores**, el filtro **Ubicación pendiente** ayuda a completar la carga inicial. Abrí la ficha de un comercio, marcá el punto en el mapa o ingresá latitud y longitud, verificá la dirección y guardá el formulario. Un cambio de dirección sin un punto actualizado devuelve el comercio a **Ubicación pendiente**. Revisá el campo **Contacto** antes de publicar. El mapa del inicio muestra la ubicación y los datos comerciales cuando el prestador publicado tiene al menos un beneficio público vigente y el catálogo está habilitado.

## Comisiones por consumos referidos

En **Comisiones** (`/gestion/comisiones`) podés abrir **Por atender**, **En espera del Prestador**, **Seguimiento** o **Todas**. Buscá por folio, comercio o beneficio y filtrá por estado, Prestador o Colaborador. La ficha propia lleva a la acción disponible y muestra la declaración, la base aprobada, el porcentaje y quién intervino en cada paso. El enlace de regreso conserva los filtros y la página de la bandeja.

El gráfico compara montos aprobados **sin transferencia informada** y **con transferencia informada por verificar**. Las cifras incluyen todas las páginas para el Prestador y Colaborador seleccionados. Cada barra abre su bandeja. Las incidencias abiertas se presentan aparte y la ficha muestra ambos importes si el informado difiere del aprobado.

1. El Cliente confirma el beneficio con el QR y el PIN del negocio. El referido queda **Falta verificación del Prestador**.
2. En **Consumos referidos**, el Prestador declara el resultado y el monto. Cuando declara un importe positivo, la ficha pasa a **A pagar comisión**.
3. El Administrador confirma la base y aprueba. El Prestador transfiere directamente al Colaborador por fuera de Llave Extra e informa el pago. El Administrador coteja el comprobante, confirma la recepción y marca **Completado**.
4. En los casos sin comisión, el Administrador puede pedir corrección o registrar el cierre. Si surge una discrepancia tras informar un pago, queda una incidencia en la ficha.

En **Reglas de comisión**, el Administrador configura el porcentaje global. El Prestador elige en **Mis beneficios** si cada beneficio usa esa tasa o una opción de 3 %, 7 % o 10 %. El respaldo global es 5 %. La tasa se guarda al validar el consumo con QR y PIN. Las excepciones por Prestador permanecen disponibles para los casos anteriores sin tasa registrada. Los datos bancarios se consultan por una acción explícita y auditada cuando el estado lo permite. Los referidos históricos sin beneficio siguen visibles como «Beneficio no registrado».

**Mensajes** reúne la conversación del Prestador, el Colaborador y Administración con fecha y hora de Ushuaia. Prestador y Colaborador la abren desde **Consumos referidos** o **Mis comisiones**. **Seguimiento interno** guarda notas privadas y una próxima revisión opcional para la bandeja de Administración.

En **Comisiones → Avisos por email**, el Administrador controla el envío global. Prestador y Colaborador eligen si desean recibirlos desde **Mi cuenta**. El indicador de mensajes sin leer funciona en el panel con cualquiera de las preferencias. Si se reactiva el correo, solo se generan avisos para mensajes nuevos.

## Analítica de visitas

En **Analítica de visitas** (`/gestion/analitica/visitas`), el Administrador consulta Clientes vinculados, visitas válidas atribuidas y el detalle paginado de comercios para un período. Las fechas y el Colaborador elegido se aplican desde la URL; al cambiar filtros, el informe vuelve a la primera página. La búsqueda de colaboradores usa el listado administrativo y permite recorrer sus páginas. El informe no identifica Clientes. Si la procedencia de un indicador no puede confirmarse, muestra «No disponible para este período» en lugar de presentarlo como cero; un período sin registros sí muestra cero y un estado vacío.

Usá **Últimos 7 días**, **Últimos 30 días** o un período personalizado. Cada barra muestra la proporción de un comercio sobre las visitas de todo el período y cada fila conserva su total exacto. El enlace a Actividad financiera lleva las fechas seleccionadas. El filtro de Colaborador y el listado de comercios tienen sus propias páginas.

## Actividad financiera

En **Créditos y visitas → Actividad financiera** (`/gestion/analitica/actividad`), elegí un atajo de fechas o indicá Desde y Hasta para consultar visitas válidas, movimientos de créditos y actividad de la tienda. El enlace a Analítica de visitas conserva las fechas. Para operar sobre un registro, abrí **Comisiones**, **Pedidos** o la sección correspondiente.

- **Visitas:** se cuentan consumos que siguen válidos por su fecha; directas y referidas se muestran por separado.
- **Créditos:** el importe conserva su signo y sigue la fecha del movimiento en la billetera. Canjear créditos y contar cuántos pedidos los usaron son indicadores distintos.
- **Tienda:** los canjes se fechan por creación del pedido; los cobros y reintegros en ARS, por el primer evento verificable de cada tipo. Las confirmaciones sin fecha se cuentan aparte para todo el historial.

«No disponible» indica falta de procedencia verificable, no ausencia de actividad. No se incluyen datos DEMO, simulaciones ni reservas en las cifras de ventas. Este informe no confirma ni corrige pagos.

## Actividad de auditoría y cuenta

En **Administración → Actividad**, buscá por email, acción o motivo. Acción y Recurso ofrecen códigos frecuentes para acotar la búsqueda. En cada fila se lee qué cambió, quién lo hizo y cuándo. **Ver detalle** despliega el motivo, los campos registrados y el identificador del registro en esa misma fila.

En **Mi cuenta**, consultá el email de la sesión y su verificación o usá **Cerrar sesión**. El acceso técnico a Django aparece en un bloque separado.

## Guardados, acciones y conflictos

Un formulario con cambios avisa antes de navegar o cerrar la página. Si otra persona actualiza el registro, el servidor rechaza el guardado desactualizado y el formulario conserva el texto para compararlo. Cargar la versión actual descarta los cambios locales después del aviso correspondiente.

Las acciones sensibles piden confirmación y, cuando corresponde, un motivo. El stock se modifica mediante una variación positiva o negativa, conservando el historial. Los movimientos financieros y los datos históricos no se editan libremente.

Si una acción queda sin respuesta confirmada, **Reintentar operación anterior** conserva los datos y la identidad de ese intento para evitar efectos duplicados. Antes de iniciar una operación nueva, consultar la ficha actual. Las invitaciones distinguen envío confirmado, pendiente y fallido; un reintento del mismo envío no significa enviar otro correo.

Un rechazo de autenticación o permisos cierra el panel privado. **Mi cuenta** permite consultar los datos de sesión y cerrarla. **Administración avanzada** abre Django Admin, que tiene su propia sesión y se conserva para operaciones técnicas.

## Alcance y evidencia

Esta etapa incorpora únicamente el informe de visitas atribuidas; las demás analíticas, la experiencia de compra del Cliente y el despliegue productivo quedan fuera de este alcance. Mercado Pago todavía requiere validación de sandbox externo. Ver el [checklist de entrega](verification/09-panel-admin-checklist.md) y la [evidencia de verificación](verification/09-panel-admin.md), que distinguen comprobaciones realizadas y limitaciones de QA.

## Contactos y política de comisión comercial

En la ficha de un Prestador, editá WhatsApp y correo electrónico de contacto por separado. El WhatsApp requiere el código internacional y el signo `+`. Dejar un campo vacío indica que ese canal no está disponible. También el Prestador puede actualizar los contactos de su propio negocio. Si otra cuenta modifica los destinos mientras una ficha está abierta, se solicita recargar su versión actual antes de guardar un contacto desactualizado. El texto libre de contacto anterior sigue disponible como presentación.

En **Beneficios**, abrí la ficha y elegí **Configurar comisión comercial**. Marcá «Beneficio comisionable» cuando corresponda y seleccioná 3 %, 7 %, 10 % o la tasa global. Guardá la política. Esta configuración prepara el circuito comercial futuro y comienza desactivada para todos los beneficios. Durante la preparación, las tasas existentes editadas desde el espacio del Prestador conservan su función en la acreditación referida anterior. La configuración nueva está reservada al Administrador.

T2 prepara las fichas LEGACY para los consumos existentes, incluidos los registros anulados, DEMO y sin beneficio histórico. En la Red Llave Extra privada, el botón de contacto se habilitará al completar el circuito. La atribución de una ficha iniciada por contacto y su tasa quedan fijadas al primer contacto elegible. La política comercial sigue configurable y la operación vigente del panel continúa utilizando las comisiones por acreditación referida anterior.


Las fichas comerciales CONTACT muestran fecha de contacto y tasa fijada. El Prestador declara venta o cierre sin venta, sin necesidad de QR para la comisión. La aprobación y conciliación conservan controles bancarios existentes. El Prestador puede buscar una referencia de contacto de su negocio. El circuito permanece en LEGACY hasta integración.

### Verificaciones presenciales

T4 prepara una operación administrativa versionada y auditada para anular una verificación física. Cuando otorgó créditos, aplica la reversión E4 y el eventual ajuste con hitos. Tras una visita adicional, solo se anula esa visita. Si una venta CONTACT se declaró remotamente, la anulación de su presencia no revierte la obligación ni el pago comercial; el historial de la comisión registra la anulación física. Las analíticas y la interfaz administrativa para seleccionar una verificación se integrarán con T6. El programa mantiene LEGACY durante la preparación.

## Seguimiento de comisiones comerciales (T5)

En los nuevos consumos CONTACT con venta positiva, el Prestador indica la finalización (real o prevista) de la actividad y elige 48 horas, 7 días o el máximo administrativo vigente. Las opciones que superan el máximo quedan excluidas. La declaración conserva elección, días y versión de política. La aprobación positiva fija vencimiento según ese snapshot (48 horas transcurridas o días calendario en America/Argentina/Ushuaia). Una aprobación sin obligación no tiene vencimiento; los registros históricos conservan sus datos originales. La transferencia informa fecha/hora real y referencia externa. Un importe coincidente se presenta como Pagada · pendiente de confirmación; el Colaborador atribuido puede confirmar el informe vigente una sola vez, mediante versión e idempotencia. Administración conserva la conciliación externa. La conversación compartida intercala eventos automáticos y mensajes, usa cursor estable y omite consultas bancarias; las notas privadas y revelación administrativa conservan su ámbito. No se incorporaron archivos de comprobantes.

El progreso de pago cuenta con filtro propio y permanece visible junto al estado comercial, incluidas fichas anuladas. Los avisos pendientes se descuentan al leer las páginas de conversación que contienen sus mensajes, incluso si hay mensajes anteriores sin consultar.

## Actividad y corte comercial

En Inicio, el período de 7 o 30 días incluye la alerta Visitas adicionales sin créditos con acceso al informe de visitas. El desglose de actividad muestra las visitas directas y atribuidas, además de vistas de detalle, contactos, aperturas QR, escaneos y ventas declaradas. Se puede acotar período, Colaborador, Prestador o beneficio. Las visitas adicionales son una medida de frecuencia de uso; el sistema no estima residencia. Las vistas y los escaneos representan actividad observada: la telemetría de mejor esfuerzo puede omitir eventos por fallos de conexión o control de intentos.

La activación del circuito es una operación de despliegue. Tras migrar el servidor y servir el frontend compatible, comprobar en el laboratorio los flujos viejo y nuevo. Con sesión API de Administrador, consultar GET /api/v1/admin/commercial-mode/ y enviar POST a la misma ruta con modo ACTIVE, la versión retornada, motivo del corte y una nueva clave idempotente. Un reintento incierto debe conservar versión, cuerpo y clave. Verificar GET auth/me y un recorrido nuevo. Para suspender nuevas fichas, repetir la operación con PAUSED y versión vigente. Para reanudar, pasar a ACTIVE; los flujos previos se mantienen consultables. No revertir a LEGACY ni ejecutar un rollback de migraciones después de activar.

## Adhesión de Prestadores

En `/gestion/planes-de-adhesion` se gestionan planes de 1, 3, 6 y 12 meses, versiones de condiciones y la transición de exigencia. Desde la ficha del negocio se abre su adhesión y se registra el cobro externo manual con referencia y versiones vigentes. El panel del Prestador muestra sus condiciones y permite aceptarlas expresamente. La política empieza en preparación, sin alterar la publicación de los comercios existentes; antes del corte, revisar el conjunto de exclusiones y contar con el texto aprobado por el titular. No hay integración de cobro automático.

Antes de publicar o reactivar una versión de condiciones, elegirla y revisar su simulación. El conjunto de exclusiones y el documento objetivo quedan vinculados a la confirmación. La publicación/cambio de versión se registra por separado de habilitar o deshabilitar la exigencia. Si se publica otra versión mientras el Prestador completa la aceptación, deberá leer y aceptar expresamente el nuevo documento.

La ficha administrativa muestra el próximo vencimiento y el inicio efectivo de una renovación anticipada, fijado por la última cobertura contratada. En modo preparación se aclara que aún no se exige adhesión, incluso si falta cobertura o aceptación.
