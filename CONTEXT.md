# Contexto y decisiones

## Red Llave Extra · 16/12/2026

Las tarjetas del inicio y del catálogo abren directamente la ficha pública. En la red, el nombre del comercio conserva su vista previa y el título de la oferta o «Ver beneficio completo» abre la ficha. En la selección por QR, el detalle se abre sobre la red con los mismos campos de información y una nueva lectura autorizada de la oferta exacta. Al cerrar se recupera el foco en la red. Se reutilizan los endpoints existentes sin cambios de OpenAPI.

El inicio siempre usa la red pública del catálogo habilitado. El enlace «Red Llave Extra» del menú abre `/red`. Sin QR activo, allí se ve la red general. Tras iniciar sesión y validar el QR de un Colaborador se abre la selección privada de ese perfil. Un nuevo QR válido cambia la selección de esa pestaña sin combinar carpetas. La ruta histórica `/recomendaciones` conserva su destino `/beneficios`.

En Mis recomendaciones el Colaborador habilitado puede fijar hasta dos negocios de su selección como centros. El servidor devuelve solo los que tengan beneficios elegidos vigentes. Los demás comercios forman un perímetro irregular paginado. Al retirar la última selección del negocio se elimina su posición. Sin centros se muestra el logo. En móvil se inicia en lista y puede elegirse la vista de red.

La visita válida vuelve a `/red` con créditos, saldo y folio si corresponde. Se conserva la atribución y la actualización de Mi viaje. [Verificación](docs/verification/2026-12-16-red-llave-extra.md).

Los resúmenes de Prestador y Colaborador muestran tendencias, comparación de días cerrados, desglose y un período seleccionable con fechas de Ushuaia. El Prestador consulta sus pendientes actuales por separado. Las series usan el alcance autenticado y conservan las exclusiones DEMO y la confidencialidad del Cliente.

## Pasaporte, hitos y mapa · 07/12/2026

«Mi viaje» muestra el nombre del perfil y los sellos en hojas de tres. El historial sigue disponible como vista compacta. La barra usa la meta y los estados de cada hito de la API privada.

El Administrador publica umbrales y bonos desde la configuración de créditos. Los clientes que ya califican reciben el bono por un lote durable. Cada ciclo queda en el libro de movimientos, y caer por debajo del hito al anular una visita lo revierte o abre un ajuste. Recuperar el umbral puede acreditar un nuevo ciclo. El mapa del inicio muestra negocios con ubicación confirmada que cumplen la política pública del catálogo. [Plan](docs/superpowers/plans/2026-12-04-pasaporte-hitos-y-mapa.md) · [Guía de gestión](docs/panel-administracion.md) · [Verificación](docs/verification/23-pasaporte-hitos-y-mapa.md).

## Rediseño de Administración — 04/12/2026

Comisiones incorpora una bandeja operativa, ficha con historial y gráfico de importes aprobados pendientes por etapa. La ficha contiene una conversación compartida por Prestador, Colaborador y Administrador, y un seguimiento exclusivo de Administración con notas y próxima revisión. Los avisos dentro del panel funcionan con independencia del correo. El correo requiere la preferencia personal y el interruptor global habilitados, y se procesa desde una cola separada de la operación financiera. [Guía](docs/panel-administracion.md#comisiones-por-consumos-referidos) · [API](docs/api.md#acreditación-referida-y-comisiones).

Inicio de `/gestion` da prioridad a las bandejas con trabajo y muestra visitas válidas atribuidas de 7 o 30 días, con evolución diaria y ranking por comercio, usando el informe E6.1. Conserva el submenú lateral y agrega ayudas en configuración y formularios. **Red y usuarios → Incorporar cliente a la red** y la ficha de Cliente activo comparten el mismo recorrido. El nuevo rol requiere un negocio para Prestador o habilita una carpeta vacía de Colaborador. La operación conserva el historial, los pedidos y el saldo de la cuenta y revoca sus sesiones. [Plan](docs/superpowers/plans/2026-12-04-rediseno-dashboard-administrador.md) · [Guía](docs/panel-administracion.md) · [Verificación](docs/verification/21-dashboard-administrador.md).

La revisión del Inicio adopta la paleta de papel cálido, tinta oscura y naranja de los paneles operativos de Colaborador y Prestador. La evolución diaria sigue visible en períodos con cero visitas. El ranking muestra un estado vacío hasta que haya visitas por comercio. El rediseño local toma como base `origin/develop` en `58805c6`, con Propuestas del inicio y Actividad financiera disponibles en Administración.

La primera tanda de pulido abarca Pedidos, Cancelaciones y Operaciones de pago. Los listados muestran estado y acción de cada registro y restauran búsqueda, filtros, página y foco al volver de la ficha. El resumen de ficha prioriza los datos de la operación y separa los reintegros y las decisiones de cancelación. [Guía de uso](docs/panel-administracion.md#pedidos-cancelaciones-y-operaciones-de-pago).

La segunda tanda abarca Productos, Categorías de tienda y Movimientos de stock. Los productos muestran publicación, existencias y precios junto al ajuste de stock. El historial conserva el vínculo al producto y la ficha de categoría muestra su estado y el alcance de desactivarla. Las listas restauran búsqueda, filtros, orden, página y foco al regresar de una ficha. [Guía de uso](docs/panel-administracion.md#productos-categorías-e-inventario).

La tercera tanda abarca Usuarios, Prestadores, Colaboradores e Incorporar cliente a la red. Las listas priorizan identidad, estado y una acción de fila. La incorporación conserva la búsqueda y los filtros de Usuarios. Las fichas de negocio y colaborador separan cambios de acceso, PIN y QR, y mantienen las consultas autorizadas de selecciones y visitas. [Guía de uso](docs/panel-administracion.md#red-y-usuarios).

La cuarta tanda abarca Beneficios, Beneficios destacados y Propuestas del inicio. Las fichas y los listados distinguen publicación, fechas y selección para la portada. Las listas conservan su contexto al volver de una ficha. Destacados conserva el guardado inmediato y Propuestas conserva su orden y guardado explícito. [Guía de uso](docs/panel-administracion.md#beneficios-y-portada).

El cierre del pulido abarca Consumos, Billeteras, Ajustes, Reglas de créditos, Comisiones y sus reglas, los dos informes, Actividad, Configuración y Mi cuenta. Los registros económicos muestran su estado y enlazan los movimientos y fichas de origen según los datos disponibles. Comisiones conserva la bandeja al consultar y actuar. Los informes comparten atajos de fechas y distinguen cero de procedencia no disponible. La auditoría abre el detalle en la fila y Configuración agrupa campos por tarea con ayudas. [Recorridos de revisión](docs/verification/22-recorrido-pulido-administracion.md).

## Auditoría del PR de portada — 04/12/2026

El CI del [PR #38](https://github.com/SebaaM/llave-extra/pull/38) aprobó el backend, las 512 pruebas de interfaz y el build, pero bloqueó por alertas nuevas en `cross-spawn` y `minimatch`, ya presentes en el lockfile base. El arreglo actualiza únicamente sus resoluciones transitivas: `cross-spawn` 7.1.2 dentro del rango de ESLint y el override existente de `minimatch` a 11.0.8. La auditoría, su umbral y la excepción vencida se mantienen sin cambios. [Evidencia](docs/verification/14-ci-develop.md#auditoría-del-pr-38--0412).

## Login de develop y continuidad QR — 03/12/2026

La integración conserva la presentación de `/ingresar` de `develop` (foto del puerto y panel completo en móvil). El modo compacto queda para registro y recuperación. Los accesos de la cabecera navegan dentro de la aplicación para que los QR pendientes sigan solo en memoria y se retomen al ingresar. La portada editorial conserva el pasaporte ilustrado y enlaza a Mi viaje sin cargar ni mostrar datos privados, de acuerdo con el catálogo público de `develop`.

## Propuestas editoriales de portada — 01/12/2026

«Propuestas para descubrir» se administra de forma independiente en `/gestion/propuestas-inicio`. Se guardan hasta tres referencias ordenadas a beneficios existentes; el catálogo público mantiene la autoridad sobre publicación y vigencia. La portada conserva el orden manual válido y completa los huecos con ofertas vigentes, priorizando negocios distintos y luego ofertas no destacadas. No se cambia el carrusel ni se publican las ofertas seleccionadas. [Plan y evidencia](docs/superpowers/plans/2026-12-01-editorial-home-proposals.md).

## Contacto y acceso QR desde móvil — 28/11/2026

El pie muestra un botón «Contacto» separado del resto de enlaces. El flotante de WhatsApp usa el enlace configurado y sigue visible en Contacto; no se fabrica un destino si la configuración está vacía. En móvil, el flotante QR ofrece registro e ingreso al visitante sin activar cámara. Se omite en registro y para cuentas con sesión; el escáner habitual del Cliente mantiene su comportamiento. [Plan y evidencia](docs/superpowers/plans/2026-11-28-public-contact-qr-actions.md).

**Ajuste del 04/12:** el pie usa fondo petróleo, texto marfil y una acción naranja para «Contacto». Conserva los textos y canales configurados; si un canal falta, no se muestra. Al activar «Contacto» se abre la página y se enfoca su título desde arriba sin recarga; si ya está abierta solo se vuelve al inicio de la página.

## Modal de negocios y recorrido corto — 28/11/2026

La red pública abre un modal al elegir un negocio, tanto en el tablero como en la lista móvil. Usa la foto, categoría y beneficio publicados y enlaza a la ficha con sus condiciones. Al cerrar devuelve el foco al negocio; si una revalidación retiró ese control, lleva el foco al título de la red. La red privada conserva su vista previa integrada y las validaciones actuales.

«Cómo funciona» presenta tres pasos sin pestañas en Inicio y Beneficios. Distingue el acceso opcional mediante QR de recomendaciones de la validación con QR y PIN del negocio, explica el límite por negocio y conserva el aviso de canje no habilitado. No cambia la API ni las reglas de acceso. [Plan y evidencia](docs/superpowers/plans/2026-11-28-public-network-journey.md).

## Correcciones de experiencia pública — 28/11/2026

El inicio distingue el QR de recomendaciones del QR para validar visitas. Los enlaces internos del recorrido conservan el código solo en la memoria de la pestaña y mueven el foco al título de destino. Restablecer la contraseña sin un enlace ofrece solicitar uno nuevo; al completarlo, la acción disponible es ingresar. La tienda distingue ausencia de productos publicados de una búsqueda sin coincidencias. La cabecera anónima y las pantallas de cuenta ocupan menos altura en móvil; se conservan la identidad visual y el modal del beneficio.

Sin cambios en API, permisos, almacenamiento, compra ni canje. [Plan y evidencia](docs/superpowers/plans/2026-11-27-public-ux-corrections.md).

## Portada editorial del Cliente — 26/11/2026

La rama local `feature/home-editorial`, basada en la referencia registrada de `origin/develop` (`143e159`), adapta el prototipo del 07/11 al inicio real. Conserva logo, paleta, tipografía, texto administrado y navegación del producto. El carrusel manual mantiene la selección del Administrador; la muestra de hasta tres ofertas y las categorías provienen del catálogo público, por separado. El recorrido, pasaporte, red y mapa conservan sus funciones. El movimiento breve responde al cambio de destacado o a la interacción y respeta la preferencia de movimiento reducido.

Sin cambios en API, permisos, QR, créditos, compras o canje. [Plan y criterios](docs/superpowers/plans/2026-11-26-home-editorial.md) · [Verificación](docs/verification/home-editorial/README.md). Implementación local sin publicación ni merge.

**Ajuste del 27/11:** las tarjetas del carrusel y de la muestra pública abren un modal desde toda su superficie. El modal utiliza los datos públicos de la tarjeta y conserva el enlace a su ficha. Los porcentajes explícitos de descuento o bonificación se destacan con su calificador publicado; los importes ambiguos no reciben un resaltado numérico. El catálogo general conserva sus propios enlaces.

**Ajuste del 04/12:** se fija texto marfil sobre el fondo fotográfico del hero para que la edición turística no aplique su tinta oscura. Se reemplaza solamente el botón de validación de visitas por una explicación de QR del negocio y PIN debajo de los accesos. La ruta de validación sigue disponible para los QR y el escáner.

## Primera visita en laboratorio — 24/11/2026

El corte local de Mi viaje se probó por HTTP y navegador con Django, PostgreSQL y Redis aislados. Se acreditó una visita directa y una referida por Cliente, sin duplicados ante reintentos. Renovar el QR del Colaborador rechazó una nueva visita referida por la versión anterior sin convertirla a directa. Mi viaje mostró saldo, avance e historial coherentes con la base. [Evidencia y límites](docs/verification/20-primer-recorrido-visitas.md). Falta probar cámara en teléfono físico y la operación del piloto.

## Carga de Mi viaje — 24/11/2026

El módulo de Mi viaje agrupa saldo, progreso e historial en una sola lectura lógica. Cuando la restauración de sesión o el ingreso ya inició la carga para `/mi-viaje`, entrar a la pantalla no la repite. Volver a la pantalla, actualizar manualmente o terminar un consumo solicita datos nuevos. Abrir la tienda sigue sin precargar Mi viaje.

La lectura queda asociada a la cuenta y a la versión de sesión; cerrar sesión, cambiar de cuenta o iniciar una lectura más reciente cancela la anterior. Una respuesta anterior no publica datos ni sustituye el resultado vigente. No cambian los contratos, permisos ni rutas.

Verificación local desde `frontend/`: la regresión observó dos GET por recurso antes del cambio. `node node_modules/vitest/vitest.mjs run src/product/ProductApp.test.tsx --configLoader runner --maxWorkers=2` pasó 16 pruebas, incluidas la carga única, la reentrada a Mi viaje y el aislamiento al cambiar de cuenta. `pnpm run lint`, `pnpm run typecheck` y `pnpm run build` finalizaron correctamente. La suite Vitest completa con `--configLoader runner --maxWorkers=4` aprobó 437 de 438: falló el caso de historial del catálogo al buscar la categoría Comida después de volver atrás. Ese caso aprobó al ejecutarlo solo con `--maxWorkers=1`; el resultado no acredita una suite completa limpia.

Reejecución con `pnpm run test`: proxy 1/1, política de auditoría 24/24 y Vitest 437/438. El caso del catálogo pasó; falló la confirmación de guardado de perfil en `ProfileSettings.test.tsx`, que monta el componente directamente con la API simulada. `pnpm exec vitest run src/product/ProfileSettings.test.tsx --maxWorkers=1` pasó las cuatro pruebas del archivo. No se modificaron las pruebas de catálogo o perfil, ni se declara verde la suite completa.

## Auditoría de picomatch — excepción temporal propuesta en PR · 17/11/2026

El PR #17 ya había corregido minimatch; no corrige la alerta nueva GHSA-fc5q-39xc-vjpf de picomatch 4.0.7. npm sigue sin publicar 4.0.8. Tras el pedido de corregir o actualizar la auditoría, este corte prepara una aceptación temporal y visible del riesgo de tooling, no una corrección de la biblioteca. La auditoría moderate conserva el informe real; su evaluador permite únicamente paquete/versión/rangos/rutas previstos y caduca el 25/11/2026 a las 00:00 UTC. Nuevas alertas, rutas de aplicación, errores o informes incoherentes bloquean. El cambio permanece sujeto a revisión en el PR #30, sin merge; [evidencia y retirada](docs/verification/19-auditoria-picomatch.md).

## Selecciones reversibles en los catálogos — 17/11/2026

La fila de Beneficios destacados permite Destacar y Quitar destacado sin ir a la selección superior; retirar sigue disponible con los cinco cupos ocupados. En el catálogo privado del Colaborador, el mismo botón alterna Agregar a mi carpeta y Quitar de mi carpeta. Se reutilizan PATCH con versión y PUT/DELETE propios: no cambian permisos, límites ni reglas del dominio. La indicación histórica de botón seleccionado deshabilitado queda sustituida por esta corrección.

## E6.4 — Restauración y scheduler de laboratorio

Se restauraron PostgreSQL y ambos volúmenes de medios desde una copia sintética. Coincidieron la identidad, los agregados, saldo/libro, pedidos y hashes de medios. El destino usó un cliente Django con esquema seguro simulado porque Docker no pudo abrir otro proxy TLS; no se midió duración ni se probó una comisión poblada. La rotación JWT rechazó un refresh antiguo aún vigente y se verificó por separado la firma del access ya vencido. El scheduler local exige una base identificada y proveedor simulado; reutiliza los workers de E5 sin habilitar pagos, checkout ni operación externa. [Evidencia](docs/verification/18-operacion-e6.md) · [Traspaso](docs/operations/e6-handoff.md).

## E6.3 — Seguridad comprobada en laboratorio

La matriz de analítica privada verifica permisos, revocación, DTOs mínimos, ausencia de caché y consultas acotadas. El Compose aislado publica solo Nginx en loopback. Se comprobó TLS con CA sintética y denegación de medios privados. Nginx y Gunicorn registran método, estado, tamaño y duración sin ruta, parámetros ni cabeceras en el registro de acceso. Esto corrige SEC-019; no audita todos los registros de error ni valida HTTPS público, SMTP o dispositivos físicos. Evidencia en [verificación de E6](docs/verification/17-analitica-e6.md#e63--matriz-integrada-y-laboratorio-tls).

## E6.2 — Lecturas por rol y actividad financiera

La rama local `feature/e6-etapas-pendientes` aporta métricas agregadas con período seleccionable en ambos espacios. Prestador consulta solo el negocio que conserva asignado y el historial de beneficios referidos. Colaborador consulta su red propia habilitada: los negocios que ya no están visibles siguen contando en el total, sin mostrar su identidad. La vigencia del alcance y los datos agregados se comprueban en la misma sentencia PostgreSQL. No se suman comisiones a visitas ni se cambia el recorrido del Cliente. Administración consulta visitas, movimientos de créditos y tienda en `/gestion/analitica/actividad`. Los créditos usan la fecha del movimiento, los pedidos canjeados la fecha de creación y los ARS el primer evento verificable por pedido y tipo. E6.2 está revisada localmente y no está en `develop`. Los controles de seguridad de publicación y el simulacro operativo se siguen en el [plan](docs/plans/06-analitica-salida.md).

## E6.1 — Visitas atribuidas · 17/11/2026

Ajuste visual solicitado: fechas y Colaborador alineados, búsqueda y acciones separadas, y navegación de comercios junto al pie de la lista. La paginación de colaboradores es independiente y solo aparece cuando hay varias páginas. Este refinamiento no cambia métricas, permisos ni contrato API.

El informe administrativo de `/gestion/analitica/visitas` compara, por período de Ushuaia y Colaborador opcional, clientes únicos vinculados por QR y visitas válidas atribuidas. Los conteos son independientes y no constituyen una tasa de conversión. Si no se pueden separar los vínculos heredados de datos DEMO, ese indicador se muestra como no disponible; las visitas verificables se conservan. El desglose por comercio es paginado y no incluye datos personales de Clientes. Implementación local, con revisión y pruebas registradas en [verificación de E6.1](docs/verification/17-analitica-e6.md); integrada en `develop` mediante el PR #30 (`d1f181d`). Las métricas por rol y los controles operativos siguientes permanecen fuera de ese PR.

## Continuidad de la atribución QR — 16/11/2026

Si la lectura de la selección falla por un 5xx o un error de red, se conserva únicamente la pista de IDs ya guardada. Se oculta el contenido privado y se impide consumir con esa referencia hasta revalidarla en el servidor, incluso tras recargar. Una denegación confirmada (401/403/404 definitivo) sigue eliminando la pista. El PR #18 consta integrado en `develop` en `c43eeea`. [Verificación](docs/verification/14-seleccion-qr-contextual.md#corrección-de-continuidad--16112026).

## Tasa por beneficio — 12/11/2026

En «Mis beneficios», el Prestador puede elegir 3 %, 7 %, 10 % o la tasa global para cada beneficio de su negocio. El Administrador configura la tasa global, con un respaldo de 5 %. El porcentaje es igual para todos los colaboradores del beneficio y queda fijado al validar el consumo con QR y PIN. Las excepciones anteriores por Prestador siguen vigentes para los casos sin tasa registrada. Las aprobaciones conservan su historial.

El Colaborador consulta sus consumos referidos en `/colaborador/comisiones`. «Pendiente de cobro» suma las comisiones aprobadas pendientes de conciliación en todas las páginas. El historial conserva la atribución original e incluye consumos históricos y anulados.

## Perfiles y comisiones por consumos referidos — 10/11/2026

El Cliente y el Colaborador completan nombre y apellido y reenvían la verificación de email desde sus cuentas. El Colaborador registra CBU y alias opcional en una pestaña propia. Los referidos nuevos guardan el beneficio elegido junto al QR y el PIN único del negocio. Se conserva una acreditación por Cliente y Prestador. El Prestador declara el resultado y monto aproximado. `/gestion/comisiones` muestra el estado actual y el historial desde la validación hasta el cierre. El pago va del Prestador al Colaborador fuera de la aplicación y el Administrador registra su verificación. [Diseño](docs/superpowers/specs/2026-11-10-perfiles-y-comisiones-design.md) · [Plan](docs/superpowers/plans/2026-11-10-perfiles-y-comisiones.md) · [Guía del panel](docs/panel-administracion.md#comisiones-por-consumos-referidos)
## Contacto público — 13/11/2026

L

## Avance de la auditoría de seguridad — 05/11/2026

La campaña usa un worktree de `feature/auditoria-seguridad` desde `origin/develop` `7467838` y un laboratorio Docker independiente. Al 06/11 integró 18 correcciones con un commit por hallazgo. La segunda pasada agregó comprobaciones en Edge y una matriz HTTP de alcance. La auditoría sigue incompleta. El [resumen de la corrida](docs/security/runs/20261105-1823-7467838/resumen.md) y el [registro de hallazgos](docs/security/hallazgos.md) detallan la cobertura y los pendientes.

## Selección de destacados del inicio — 05/11/2026

`/gestion/beneficios-destacados` permite que el Administrador busque todos los beneficios y elija de cero a cinco. PostgreSQL asigna cupos únicos al marcar cada beneficio. El carrusel conserva el orden público y aplica publicación, vigencia e interruptor del catálogo. Si la base tenía más de cinco marcas, la migración conserva las primeras cinco según el orden del carrusel.

## Backoffice de tienda y catálogo real — 04/11/2026

Plan autorizado en [backoffice de tienda y catálogo real](docs/superpowers/plans/2026-11-03-backoffice-tienda-catalogo-real.md), implementado en `feature/backoffice-tienda-catalogo` y publicado en [PR #20](https://github.com/SebaaM/llave-extra/pull/20), integrado a `develop` en `7467838`. Incluye categorías opcionales, gestión de productos/stock/retiro y catálogo público conectado a la API; no habilita compra ni canje en React. La revisión visual del 05/11 agrupó filtros, formularios e inventario, recuperó el ordenamiento de productos en móvil y ajustó las fotos y precios de la tienda. QA visual en navegador con respuestas sintéticas documentada en [verificación](docs/verification/16-backoffice-tienda-catalogo.md). El CI vigente se consulta en el PR y el sandbox externo de pagos sigue pendiente.

Ajuste del 05/11 para `/gestion`: acceso directo a Inicio, Pedidos, Productos y Beneficios; grupos desplegables por tarea y Mi cuenta en la cabecera. La barra lateral en escritorio usa la altura disponible y en móvil el menú abierto fluye con la página. La [guía del panel](docs/panel-administracion.md) describe la nueva distribución.

## Seed de actividad completa opcional — 02/11/2026

El usuario pidió más volumen, consumos y escenarios para probar backoffice mediante un comando separado. `seed_activity_demo` agrega por defecto 300 Clientes, 30 negocios, 10 colaboradores y 12 productos; la prueba nueva generó 980 consumos, 205 pedidos en ocho estados y 20 ajustes abiertos. Cantidad configurable 20–3000 Clientes. Usa servicios E4/E5, redención QR válida, selección canónica, fake explícito sin HTTP externo, checkpoints y bloqueo PostgreSQL. No se ejecuta al iniciar ni cambia datos/configuración existentes. Accesos privados por base en archivo ignorado; guía en `docs/demo-activity.md`. Verificación en `docs/verification/15-seed-actividad-demo.md`; no se cargó la base principal ni se habilita compra React o integración externa.

## Arranque local en primer plano — 02/11/2026

Los scripts `dev.ps1 up` y `dev.sh up` preparan servicios, migraciones y demo opcional antes de mostrar el historial disponible y seguir los logs de todos los servicios mediante `docker compose logs --follow --tail all`. Corrección del usuario: adjuntarse con otro `compose up` después de iniciarlos no mostraba sus logs de inicio. `Ctrl+C` ejecuta `docker compose stop`, conservando volúmenes. Los errores de preparación se propagan antes de adjuntarse. No cambia el dominio ni OpenAPI.

## Estado vigente del Cliente — 2/11/2026

Implementados QR contextual, renovación manual, resumen administrativo, destacados del hero y «Cómo funciona» en catálogo. Rama `feature/cliente-qr-destacados`, con base `develop` `054342e` incorporada localmente en `84d872b`, incluida su corrección de CI. Entrega publicada en [PR #18](https://github.com/SebaaM/llave-extra/pull/18), borrador hacia `develop`, sin merge y con residual técnico/QA/aprobación del cliente pendientes. La PR #16 fue fusionada externamente el 31/10; sus estados anteriores en borrador son históricos.

El catálogo es la vista habitual, sin sección permanente ni menú Recomendaciones. Abrir un QR e iniciar sesión muestra «Recomendaciones de [nombre]» con la selección vigente, sin copiarla a una colección del turista. Se registra el vínculo para resumen; consumo referido conserva atribución y QR del negocio + PIN. La pista por pestaña contiene solo IDs y se revalida en servidor. Hay salida explícita a consumo directo antes del primer POST; una referencia rechazada nunca se convierte automáticamente a directa. El comando incierto conserva cuerpo/clave dentro de la SPA.

El QR del colaborador es estable por versión y solo se renueva por acción manual confirmada; consultar, copiar, descargar o editar beneficios no lo cambia. Los códigos anteriores siguen siendo válidos hasta renovar. El backoffice muestra clientes distintos que ingresaron por QR y visitas válidas atribuidas, sin habilitar analítica E6 general.

El hero muestra únicamente beneficios marcados por Administrador como «Destacado en el inicio», sujetos a publicación/vigencia e interruptor del catálogo. La marca empieza en falso, sin selección automática; el carrusel recorre todas las páginas y el catálogo normal conserva todos los beneficios públicos. «Cómo funciona» se comparte en inicio y catálogo, explica visitas/créditos/propósito de canje y enlaza la tienda. El canje de la UI de tienda sigue sin habilitarse, informado en lenguaje cotidiano.

Inicio, catálogo y detalle de beneficio comparten diseño y datos públicos para visitantes y todos los roles. En estas vistas las acciones de cada rol están en la navegación; el progreso y los créditos personales se consultan en Mi viaje. El rediseño no cambia la tienda, el contrato API ni la selección administrativa de destacados. [Verificación del rediseño](docs/verification/rediseno-vista-turista.md).

Producto hasta `02781f2`: revisiones por tarea aprobadas y revisión integral con dos casos principales de paginación corregidos. Sobre el árbol con base/lock vigentes aprobaron 366 UI + 1 proxy, instalación congelada, auditoría de dependencias, lint/tipos/build; backend de producto conserva el corte de 383 pruebas PostgreSQL/Redis y se agregan seis casos focales de nombres aprobados, sin cambios de producto backend. Ruff/OpenAPI/drift y HTTP real con fixtures temporales están registrados. Queda un residual Important antes del merge: si una página retirada devuelve 404 y su recuperación falla por 503/red, se borra la pista; recargar requiere reabrir el QR para conservar atribución. No se declara revisión integral limpia. La revisión visual manual del corte nuevo sigue pendiente porque Computer Use agotó la autorización de Opera. [Antes/después, decisiones y límites](docs/verification/14-seleccion-qr-contextual.md), [plan contextual](docs/superpowers/plans/2026-10-30-seleccion-qr-contextual.md) y [plan de destacados/recorrido](docs/superpowers/plans/2026-11-01-destacados-hero.md).

## Decisión vigente: catálogo y selección contextual por QR — 30/10/2026

### Accesos móviles — 13/11/2026

E

El usuario decidió retirar la sección permanente Recomendaciones del Cliente, porque ya dispone del catálogo de beneficios. Esta decisión sustituye la pantalla propia y el enlace condicional descritos en los apartados históricos siguientes. En escritorio quedan Beneficios, Tienda, Cómo funciona, Mi viaje y Cuenta; en la barra móvil, Beneficios y Mi viaje.

Precisión posterior: si el turista abre el QR de un colaborador, después de iniciar sesión se muestra una selección dinámica con el nombre de ese colaborador y sus negocios/beneficios elegidos. No se copia la selección ni se crea una colección administrable por el turista. Sí se registra el vínculo de ingreso para resumen/analítica del backoffice y la visita sigue atribuida al colaborador. La autorización de lectura y medios sigue en el servidor con selección canónica vigente. Flujo confirmado y resumen acotado en [selección contextual](docs/superpowers/specs/2026-10-30-seleccion-qr-contextual.md); su ubicación en la ficha administrativa se adopta como decisión reversible de implementación.

Precisión adicional del usuario: el QR/URL del colaborador debe permanecer estable; editar su selección no genera otro QR y no hay renovación automática. El colaborador decide renovarlo manualmente desde su espacio de trabajo. Consultar, copiar o descargar el QR no debe renovarlo. El usuario confirmó conservar QR del negocio + PIN para validar el consumo; no se modifica E4 ni se permite validar solo con PIN. Implementación según el [plan contextual](docs/superpowers/plans/2026-10-30-seleccion-qr-contextual.md).

El catálogo general no hereda contenidos privados. La ruta antigua `/recomendaciones` se dirige al catálogo; la entrada QR conserva su contexto propio. El retiro de la sección permanente estaba en implementación según [plan acotado](docs/superpowers/plans/2026-10-30-cliente-solo-catalogo.md), interrumpido para incorporar esta precisión. Este corte nuevo tendrá otra PR en borrador hacia develop, sin merge hasta aprobación del cliente; la PR #16 fue integrada el 31/10.

## Corrección del CI de develop — 02/11/2026

El merge externo del PR #16 dejó `develop` en `8250205` el 31/10. Su ejecución de CI y el push previo `f565cee` fallaron exclusivamente en la auditoría frontend por GHSA-g3hv-75wg-m249, minimatch 10.2.6 transitivo de ESLint/typescript-eslint; backend, lint, tipos, pruebas y build remotos aprobaron. Corrección aislada en `feature/corregir-ci-develop`: override temporal a minimatch 11.0.1 y lockfile regenerado, sin suprimir auditorías ni modificar API, dominio o dependencias directas. La verificación Linux detectó además una carrera en las pruebas de navegación Admin; ambas ahora esperan el render del panel después del cambio de URL. [Evidencia y validación](docs/verification/14-ci-develop.md). Se conserva GitFlow mediante PR hacia develop, sin fusionarlo desde este trabajo; los cambios locales previos quedan intactos. Los estados anteriores del PR #16 se conservan como historial.

## Correcciones aprobadas de la vista del Cliente — 30/10/2026

Histórico: la pantalla de Recomendaciones y su enlace condicional de esta entrega fueron sustituidos por la decisión de catálogo único indicada arriba.

El usuario confirma recomendaciones recibidas en pantalla propia, visible al tener beneficios disponibles; el Cliente no recomienda ni gestiona carpetas. Navegación inferior solo móvil, navbar escritorio y red/lista automática por ancho. Inicio: Hero, Red, En tu recorrido, Próxima parada, Mapa y Pasaporte. Hero con carrusel manual y pasaporte como libreta abierta con iniciales, preservando historial, billetera y barra de visitas. Texto cotidiano sin nombres de roles ni jerga del proyecto. [Antes/después y verificación](docs/verification/13-ajustes-vista-cliente.md). Continúa en [PR #16](https://github.com/SebaaM/llave-extra/pull/16), borrador hacia develop, sin merge hasta aprobación del cliente.

Corrección posterior del usuario implementada en `ab9d6eb`: simplificar el navbar del Cliente en escritorio usando los enlaces públicos visibles (Beneficios, Tienda y Cómo funciona) y sumar Recomendaciones cuando corresponda, Mi viaje y Cuenta al iniciar sesión. En escritorio no se ocultan enlaces en un desplegable Menú; la barra inferior y el menú móvil conservan su funcionamiento. Cambio acotado a navegación y sus pruebas, con 66 pruebas focales, lint, tipos y build aprobados; revisión independiente aprobada y QA real de escritorio/móvil sin desborde.

El Cliente puede ingresar desde la web y usar beneficios directamente, o recibir una selección por QR. Esa selección pertenece al colaborador: no se crea una carpeta administrable por el Cliente ni se le otorgan acciones de recomendación. El enlace condicional no sustituye la autorización del servidor.

Corte de producto `1ff72fd`: ajustes visuales implementados y revisiones A/B aprobadas. La revisión integral detectó dos casos de recomendaciones obsoletas (estado local al cambiar generación y red privada vacía que no limpia tarjetas hermanas), corregidos en ese commit y aprobados en revisión independiente del delta, sin hallazgos pendientes de código. Suite definitiva de 308 pruebas UI + 1 proxy, lint, tipos y build aprobados. QA real parcial en 320/390/1440 px registrada; no equivale a QA HTTP integral. Los apartados siguientes conservan estados históricos y no sustituyen este pedido vigente.

## Mejora visual del Cliente — 30/10/2026

Las etapas frontend T1–T8 del [plan visual](docs/superpowers/plans/2026-10-27-frontend-cliente-visual.md) están implementadas en `feature/frontend-cliente-visual`, con revisiones por etapa y correcciones registradas. El [resumen antes/después y sus límites](docs/verification/11-frontend-cliente-visual.md) distingue las verificaciones realizadas de la revisión integral y QA aún pendientes. La entrega API previa T2/T2b ya está integrada en la base de esta rama; los párrafos siguientes conservan el historial de ese corte.

## API del Cliente implementada primero — 27/10/2026

Pedido vigente: ejecutar solo las mejoras de API del [plan visual](docs/superpowers/plans/2026-10-27-frontend-cliente-visual.md), con [diseño](docs/superpowers/specs/2026-10-27-frontend-cliente-visual-design.md). Backend T2/T2b implementado en `feature/api-cliente-visual`, desde `origin/develop` `754982d` (PR #10 ya integrado); no incorpora los PR #12/#13 pendientes ni altera el checkout original. Categorías públicas completas de beneficios vigentes y `provider_name` actual en historial propio, sin cambios al POST/replay de consumo, reglas del dominio, migraciones o frontend. Valores de categoría originales filtran primero de forma exacta; respaldo recortado solo si no existe la categoría original, decidido antes de búsqueda.

Producto `e3f04fa`: 108 pruebas PostgreSQL/Redis aprobadas; Ruff, OpenAPI sin avisos y migraciones sin drift. QA HTTP real con datos sintéticos aislados aprobado; revisiones independientes por tarea e integral (`754982d..dc468cc`) aprobadas sin hallazgos pendientes. Entrega en [PR #14](https://github.com/SebaaM/llave-extra/pull/14) hacia `develop`, abierto y sin fusionar. El usuario autorizó expresamente la publicación después del rechazo inicial de revisión automática; la rama ya está publicada. CI remoto vigente en las comprobaciones del PR. [Evidencia](docs/verification/12-api-cliente-visual.md). Hooks/tipos/pantallas del frontend siguen pendientes; este alcance no inicia E6, compra del Cliente ni pagos externos. Las pausas históricas siguientes no impiden esta entrega API autorizada.
## Catálogo visual de tienda autorizado — 26/10/2026

Entregado en [PR #13](https://github.com/SebaaM/llave-extra/pull/13) hacia develop, sin fusionar y dependiente de #12. Producto `f048c06`; revisión independiente aprobada y checks locales documentados. CI remoto vigente en las comprobaciones del PR. Detenerse al completar este catálogo visual.

El usuario adelanta solo el catálogo visual de F3 con ejemplos cargados. `/tienda` y `/tienda/:slug` públicas: nueve productos ficticios, ilustraciones SVG propias, valores de ejemplo ARS/créditos, búsqueda/categorías/orden y paginación de seis. Acceso desde menú y Pasaporte. Datos estáticos tipados; sin seed, stock real, carrito, compra, canje ni llamadas a API de tienda. Al restaurar sesión desde tienda se omite la precarga de saldo/progreso/historial. E6, auditoría activa, integración comercial y compras del Cliente siguen pendientes. Rama `feature/catalogo-tienda-visual`, desde `d87a039` del PR #12 aún abierto al comprobarlo; PR hacia develop sin fusiones. [Plan](docs/superpowers/plans/2026-10-26-catalogo-tienda-visual.md) y [evidencia](docs/verification/10-catalogo-tienda-visual.md).

## Etapa administrativa autorizada — 24/10/2026

Panel React administrativo y configuración implementados en `/gestion`, corte `affa345`, rama `feature/panel-admin`, dependiente de #11/#10 sin fusionar (consulta 26/10). Incluye gestión operativa y cuatro grupos de configuración; `/admin/` conserva su sesión técnica. Verificación: 274 pruebas PostgreSQL/Redis, 115 UI y 1 proxy; HTTP real y QR PNG aprobados con datos sintéticos. Migraciones locales aplicadas con respaldo y conteos conservados, sin semillas. Revisión integral y focal aprobadas. Entrega en [PR #12](https://github.com/SebaaM/llave-extra/pull/12), sin fusionar; CI vigente en sus comprobaciones. Analíticas E6 y compra del Cliente quedan fuera. El detalle de límites, decisiones y QA está en `docs/verification/09-panel-admin.md`; checklist y guía enlazados allí. Las pausas administrativas históricas siguientes no impiden esta etapa autorizada.

Plan solicitado el 24/10/2026: auditor de seguridad para todas las features/tasks implementadas, con checklist/evidencia y subagentes correctores revisados independientemente. Ver [plan](docs/superpowers/plans/2026-10-24-auditoria-seguridad.md), [controles](docs/security/checklist.md) y [hallazgos/soluciones](docs/security/hallazgos.md). Esta entrega es documental; no inicia auditoría activa ni modifica el alcance pendiente E6/F3. El auditor deberá fijar un corte nuevo e incluir solo el panel Admin efectivamente implementado, sin asumir terminadas las tareas de su plan.

Estado vigente al 24/10/2026: E5 backend/API/Django Admin entregado en [PR #11](https://github.com/SebaaM/llave-extra/pull/11), rama `feature/tienda-pagos` contra `develop`, sin fusionar y dependiente de #10. Producto `4c9a402` aprobado por revisión independiente y focal; 213 pruebas PostgreSQL/Redis y QA HTTP completos. Migraciones shop0001–0005 aplicadas al entorno local conservando los conteos previos. CI de producto aprobado; HEAD vigente en las comprobaciones del PR. Detenerse antes de E6 y la UI de tienda F3. Mercado Pago operativo permanece deshabilitado hasta sandbox. Los apartados siguientes conservan el historial de entregas y estados intermedios; evidencia vigente en `docs/verification/05-tienda-pagos.md`.

## Objetivo

Captar registros de turistas y verificar consumos en la red para otorgar beneficios, progreso y créditos canjeables por regalería 3D. Corrección aprobada el 19/10/2026: catálogo general público configurable desde backoffice; carpetas y recomendaciones del colaborador privadas por QR. Ver `docs/plans/07-catalogo-publico-spec.md` y su plan de implementación.

## Cuatro roles y prioridad de producto

- **Cliente (`TOURIST`):** usuario principal; se registra, accede por QR a recomendaciones privadas, consulta y consume beneficios, y administra su progreso, créditos, compras y canjes propios. `TOURIST` es el identificador técnico existente, no un quinto rol.
- **Colaborador (`COLLABORATOR`):** refiere clientes mediante su QR único. Corrección más reciente: puede agregar/quitar en su propia carpeta beneficios concretos del catálogo; solo se muestra el elegido, no otras ofertas del mismo negocio. El administrador controla habilitación, QR y configuración. No modifica ofertas.
- **Prestador (`PROVIDER`):** usuario que administra un único negocio amigo, su propuesta, imágenes y ofertas mediante las reglas de revisión de publicación existentes. El administrador asigna ese negocio.
- **Administrador (`ADMIN`):** gestiona usuarios, habilitaciones, prestadores, carpetas, QR, reglas, pedidos y auditoría.

Un cliente puede acceder a más de una carpeta después de escanear sus respectivos QR. Un consumo referido conserva el colaborador que originó esa referencia; un consumo directo permite colaborador nulo, confirmado por el usuario el 19/10/2026. Deshabilitar o rotar el QR revoca esa referencia, sin eliminar el historial transaccional. El registro público crea solo `TOURIST` y no permite autoasignar privilegios.

## Reglas aprobadas

- Email y contraseña; verificar email antes de acreditar consumos o canjear.
- QR del prestador y PIN fijo independiente del login. QR de colaborador y QR de prestador tienen finalidades diferentes.
- Una acreditación por turista/prestador durante todo el programa, respaldada por una restricción PostgreSQL.
- 1.000 créditos globales iniciales; administrador configura base y valores por prestador. Conservar valor y regla histórica.
- Meta inicial de cinco consumos válidos, editable; gastar créditos no borra visitas. Sin premio extra automático por completar la barra.
- Créditos sin vencimiento en MVP; extensión futura prospectiva.
- Anulaciones con saldo insuficiente bloquean canjes y generan revisión administrativa, sin saldo negativo automático.
- Tienda en ARS: Mercado Pago o créditos, sin pagos mixtos; retiro en un punto configurable; cancelación por solicitud y revisión.

## Arquitectura

Monorepo: `backend/`, `frontend/`, `scripts/`, `docs/`. Django 5.2 LTS/Python 3.13 y PostgreSQL 17. API versionada y OpenAPI. React/TypeScript/Tailwind. Docker Compose local con Mailpit y Redis para límites compartidos; no hay worker de correo.

## Estado

Pedido posterior aprobado: adelantar F3 operativo con dashboards Prestador/Colaborador y barra lateral; analíticas y tienda siguen pendientes, Admin conserva Django Admin. El plan [08](docs/plans/08-backoffice-red.md) y su spec incorporan selección por beneficio y unicidad de negocio por usuario, prevaleciendo sobre descripciones históricas de carpetas por prestador. Producto implementado y revisión independiente aprobada en `2405cae`, rama `feature/backoffice-red`, base revisada `95b9953` dependiente del PR #9 todavía sin fusionar. Entrega en [PR #10](https://github.com/SebaaM/llave-extra/pull/10) contra develop, sin fusionar; CI del producto/documentación `bc36bc0` aprobado, estado del HEAD vigente en las comprobaciones del PR.

Task 1 del plan 08 implementa el backend: `FolderBenefit` canónico en consultas privadas, red y consumo referido; `FolderProvider` conserva historia sin autorización y queda de solo lectura en Admin. La migración 0006 toma únicamente las ofertas publicadas/vigentes de negocios publicados en ese instante y detiene la ejecución ante usuarios con varios negocios; no se heredan ofertas futuras. API propia del Colaborador para seleccionar/quitar, selector privado independiente del interruptor público, QR PNG propio del Prestador, conflicto de borrado protegido y marca demo heredada del negocio en altas. Las migraciones de esta tarea solo se validan en PostgreSQL de pruebas; la base principal queda pendiente de revisión y aplicación por el orquestador. Dashboards React y QA de interfaz pertenecen a Task 2.

E0: documentación inicial. E1: base reproducible entregada. E2: autenticación, sesiones revocables y acceso privado por QR, con proxy de desarrollo que sanea cabeceras de cliente. E3: prestadores, ofertas y carpetas implementados y revisados en `f28e9cb`. E4: consumos únicos por Cliente/Prestador, QR+PIN, créditos, progreso y anulaciones con ajustes pendientes; ver `docs/plans/04-consumos-creditos.md`. F2 conecta Beneficios y Pasaporte en Mi viaje con E2–E4. F1 fue una etapa histórica de elección: sus prototipos y rutas se retiraron del producto en el plan 07.

El registro crea solo `TOURIST`. E5 (tienda/pagos), E6 (analítica/operación) y el resto de F3 siguen pendientes; los paneles operativos se adelantaron por pedido explícito en el plan 08. Task 8 migró las herramientas a uv/pnpm. Desde el plan 07 se usa GitFlow con `develop` de integración y `feature/*` para cambios; los PR históricos apilados se conservan. No fusionar PRs desde este trabajo.

Toolchain aprobada: Python 3.13.16 con uv 0.11.3 en `backend/pyproject.toml` y `backend/uv.lock`; Node 24.19.0 con pnpm 11.22.0 en `frontend/package.json` y `frontend/pnpm-lock.yaml`. Docker Compose sigue siendo el arranque predeterminado; uv nativo es opcional para el IDE y las herramientas locales.

Corrección Task 1: el acceso local a `/admin/` y `/static/admin/` se enruta de Vite a Django; el backoffice conserva su sesión y CSRF independientes del JWT de la API. Task 2 incorpora catálogo general público de beneficios publicados y vigentes, con interruptor singleton en Admin y medios revalidados por solicitud; carpetas QR siguen privadas. Task 3 permite consumo directo con colaborador nulo, conserva referencia estricta cuando se aporta y exige beneficio publicado/vigente para acreditar, independientemente del interruptor público. El retiro de prototipos se completó en Task 4 del plan 07.

Task 5 agrega contrato de red visual para catálogo y carpetas: configuración de presentación general y por colaborador, paginación por prestadores únicos con oferta vigente y autorización privada por carpeta renovada en cada solicitud. Task 4 consume ese contrato con red de fondo/tablero fijos y nodos paginados; `/beneficios` es catálogo general público, `/recomendaciones` usa carpeta QR privada, `/consumo` ofrece modo directo y referido. Se retiró F1 del producto, con su documentación histórica conservada. Medios comerciales demo aprobados se cargan en storage privado con `seed_demo_media` (solo DEBUG/campos vacíos); fotografías de ciudad y créditos en `docs/assets.md`. Ver contrato en `docs/api.md` y plan en `docs/plans/07-catalogo-publico-gitflow.md`.

Task 6 de la corrección del catálogo traduce la navegación y metadatos visibles del backoffice Django a español. Los nombres técnicos, roles almacenados, permisos, endpoints y operaciones financieras se preservan; `TOURIST` se muestra como Cliente. QA real confirmó el índice, el listado de Prestadores y el formulario de un prestador. Las cuatro migraciones de presentación se comprobaron sin SQL de tablas o columnas y se aplicaron al entorno local. La evidencia de esta corrección se conserva en `docs/verification/07-catalogo-publico.md`.

Entrega de la corrección en el PR #9 contra `develop`, sin fusionar. La revisión independiente de rama quedó aprobada después de separar foco y hover en la pausa automática de la red (`2dd1c7e`). La suite frontend final pasó 32/32 más proxy 1/1; el backend conserva 82/82 sobre PostgreSQL/Redis. El estado de CI vigente se consulta en las comprobaciones del PR. Al cerrar esta entrega se detiene el trabajo antes de E5/E6/F3.

Plan 08: `FolderBenefit` es autoridad de selección concreta; `FolderProvider` conserva historia administrativa readonly. La migración 0006 tomó solo beneficios publicados/vigentes al ejecutarse, sin herencia de futuras ofertas. PostgreSQL limita a un negocio por usuario Prestador, permite varios usuarios de un mismo negocio y rechaza duplicados previos sin resolverlos silenciosamente. Agregar/quitar selecciones y acreditar comparten orden de locks; el borrado masivo usa un snapshot único para evitar deadlocks.

Los paneles `/prestador` y `/colaborador` tienen barra lateral, gestión operativa propia, medios/QR privados y cuenta/salida; Admin continúa en `/admin/` con sesión independiente. Los rechazos 401/403 de listas, escrituras, medios y credenciales cierran los contenedores privados y desmontan el PIN; un 404 de imagen conserva la vista alternativa. El transporte multipart mantiene refresh, cancelación y aislamiento de sesión. El uso de referencias está reservado a Cliente; portada/catálogo/auth siguen accesibles a otros roles.

Verificación final de CI: backend 97 pruebas PostgreSQL/Redis, Ruff y migraciones sin cambios; frontend 78/78 UI y proxy 1/1, lint/tipos/build y auditoría sin vulnerabilidades conocidas. También se ejecutó la suite frontend completa desde el orquestador. Revisión completa y focal final aprobadas sin hallazgos de producto pendientes. Migración local aplicada; conserva diez asociaciones históricas, ocho selecciones y once beneficios públicos demo. QA real de ambos roles y 320 px, login ADMIN hacia Django, alta/edición de borrador sintético y agregado/quita de selección propia. Subida de imagen manual no declarada end-to-end por límite del selector del controlador; cobertura multipart y medios automatizada. Evidencia durable en `docs/verification/08-backoffice-red.md`. Etapa entregada en PR #10; detenerse antes de E5/E6, sin fusionar PRs.

## Inicio de E5 — 20/10/2026

El pedido vigente autoriza arrancar tienda/pagos y revoca la pausa anterior. Se implementan backend/API/Admin según docs/plans/05-tienda-pagos-spec.md y docs/plans/05-tienda-pagos.md, en feature/tienda-pagos desde 9f8f56d (PR #10 revisado, todavía sin fusionar). Frontend de tienda y E6 esperan su etapa. Sin cobros reales; validación sandbox externa pendiente. Estado y resultados finales se registrarán al cerrar E5.


## E5 Task 1 — implementación local del 23/10/2026

Se agregó dominio/API/Admin de tienda: catálogo público independiente, canjes atómicos E4, stock delta auditado, snapshots y claves protegidos en PostgreSQL, pedidos propios y cancelación de créditos. MONEY solo reserva 15 minutos y crea outbox durable sin HTTP; proveedor predeterminado disabled, fake permitido únicamente en desarrollo/pruebas, mercadopago cerrado hasta Task 2. Cancelación monetaria y worker/vencimiento pendientes de Task 2. Retiro requiere configuración administrativa. Contrato en docs/api.md; comprobaciones de esta tarea en docs/verification/05-tienda-pagos-task-1.md. Migraciones ejecutadas solo en BD PostgreSQL de pruebas del proyecto aislado llaveextra-e5; base principal sin modificar. Task 1 queda a revisión independiente; E5 no está terminada ni se validó Mercado Pago real. Frontend sin cambios.

## E5 Task 2 — implementación local del 24/10/2026

Task 1 `a7a6b59` pasó gate independiente sin hallazgos. Task 2 incorpora adaptador Orders con configuración explícita, fake durable DEMO, outbox/inbox recuperables, búsqueda por referencia, vencimiento, cancelación monetaria y refund confirmado exclusivamente por GET. Contratos HTTP/seller congelados y guardados en PostgreSQL; leases y versión global del pedido descartan respuestas antiguas. Se reconcilian pedidos pagados/preparados y terminales; refund tras entrega conserva stock/estado físico y audita incidencia. Admin opera revisión/refund/reintento con motivo, sin edición de historia ni confirmación monetaria manual. Seeds y comandos documentados en docs/shop-operations.md; evidencia en docs/verification/05-tienda-pagos.md. Suite completa 196 pruebas PG/Redis, Ruff, migraciones sin drift y OpenAPI sin warnings. Verificación solo proyecto aislado, sin modificar base/cuentas principal ni ejecutar cobros externos. Gate independiente T2, PR/CI y sandbox pendientes; frontend de tienda/E6 fuera de alcance.

Corrección I1 del gate final E5: PAYMENT_REVIEW ya distingue reserva impaga de stock previamente acreditado mediante Order.payment_confirmed monotónica. Reservas impagas sin refund vencen/cancelan una vez con o sin ID remoto; PAID/READY históricos y REFUND_PENDING retienen stock hasta GET de reintegro. Nueva migración 0005 reconstruye marca desde estados/auditorías sin editar 0001–0004; claves, fencing y recuperación tardía se conservan. Regresiones y verificación en docs/verification/05-tienda-pagos.md; re-review focal y aplicación a QA existente por el orquestador pendientes de cierre. Base principal intacta.

## Cierre E5 — 24/10/2026

Gate Task 2/rama aprobado en 4c9a402 tras corregir I1, sin hallazgos restantes. payment_confirmed conserva la evidencia histórica del pago: reserva impaga vence/cancela; stock previamente acreditado y refund pendiente se retienen hasta confirmación. Upgrade 0004→0005 y QA HTTP post-fix aprobados.

En el entorno local se aplicaron solo migraciones, sin seed ni rotación de cuentas/QR. Se conservaron 17 usuarios, 14 prestadores, 14 beneficios, 10 asociaciones históricas, 8 selecciones, 6 consumos y 7 movimientos de billetera. La tienda local queda sin productos/pedidos; los escenarios DEMO están separados en llaveextra-e5, con guía docs/shop-operations.md. Backend8000, frontend5173 y Admin por proxy iniciados y HTTP200. E6, UI de tienda y sandbox externo siguen pendientes.


## Entornos Compose y documentación — 31/10/2026

Se prepara Nginx en desarrollo (`compose.yaml`, puerto 8080) y producción (`compose.prod.yaml`, HTTPS 443), con guía vigente en README y mapa de rutas en `docs/sitemap.md`. Los certificados, SMTP, backups y validación real de producción siguen a cargo de la operación; sandbox de pagos pendiente.

## Preparación de consumos y comisiones — 17/12/2026 (T1)

Los Prestadores y el panel administrativo pueden configurar WhatsApp internacional y correo como canales comerciales explícitos. La política comercial administrativa es independiente de las tasas de la acreditación referida vigente. Todos los beneficios comienzan excluidos de la nueva política. El operador Admin puede elegir elegibilidad y tasa fija o global. Se mantiene vigente el circuito anterior mientras se prepara la migración y activación comercial. Ver [plan de implementación](docs/superpowers/plans/2026-12-17-nuevo-circuito-consumos-comisiones.md).

## Preparación de contactos comerciales — T2 (17/12/2026)

Cada acreditación referida anterior tiene una ficha LEGACY del mismo UUID, con estado físico consultado en la acreditación original. La migración incluye históricos sin beneficio, DEMO y anulados. Durante T2 y T3 el trigger SQL y E4 preservaron esa relación; T4 mantiene la escritura explícita y retira el trigger temporal. El contacto nuevo usa una interacción opaca e idempotente que puede asociarse a una ficha CONTACT abierta por Cliente, negocio y beneficio. Conserva la primera atribución, tasa comercial y origen de tasa. El segundo colaborador no recibe información de la primera ficha. La UI privada prepara el mensaje después de confirmar el contacto. El modo de producción continúa LEGACY hasta integrar verificación, comisión y corte.


T3 incorpora la comisión en la ficha CONTACT dentro de la transacción de contacto y permite declarar ventas sin QR. Los consumos históricos conservan su identidad y reglas. Las visitas y créditos siguen en E4 hasta T4.

## Preparación de verificaciones presenciales — T4 (18/12/2026)

La ficha comercial y la presencia física tienen identidades independientes. La comprobación v3 autoriza el QR/PIN y el beneficio seleccionado y permite enlazar un único folio CONTACT propio de la recomendación vigente, antes o después de la venta. Una visita sin contacto puede acreditar por E4 y queda sin ficha comercial. Las visitas adicionales al mismo negocio se registran sin créditos ni avance. La primera acreditación con recompensa cero sí cuenta para los hitos. La anulación física revierte E4 si corresponde y preserva la venta remota, pagos y evidencias. Se mantienen los replays históricos y el modo LEGACY; el corte monotónico continúa en T6.

## Seguimiento de comisiones comerciales (T5)

En los nuevos consumos CONTACT con venta positiva, el Prestador indica la finalización (real o prevista) de la actividad y elige 48 horas, 7 días o el máximo administrativo vigente. Las opciones que superan el máximo quedan excluidas. La declaración conserva elección, días y versión de política. La aprobación positiva fija vencimiento según ese snapshot (48 horas transcurridas o días calendario en America/Argentina/Ushuaia). Una aprobación sin obligación no tiene vencimiento; los registros históricos conservan sus datos originales. La transferencia informa fecha/hora real y referencia externa. Un importe coincidente se presenta como Pagada · pendiente de confirmación; el Colaborador atribuido puede confirmar el informe vigente una sola vez, mediante versión e idempotencia. Administración conserva la conciliación externa. La conversación compartida intercala eventos automáticos y mensajes, usa cursor estable y omite consultas bancarias; las notas privadas y revelación administrativa conservan su ámbito. No se incorporaron archivos de comprobantes.

## T6 — Actividad y activación del circuito

El registro de actividad distingue vistas deliberadas del detalle, aperturas válidas de QR del Colaborador, contactos, escaneos del QR del negocio, visitas válidas y ventas declaradas. Un escaneo no requiere PIN; una visita sí. Las métricas de presencia física usan `VisitVerification`, sin duplicar acreditaciones históricas. Mi viaje mantiene los créditos y los hitos asociados a la primera acreditación por negocio. El panel de Inicio muestra las visitas adicionales sin créditos del intervalo elegido y permite consultar el desglose por comercio. Las aperturas QR cuentan interacciones y los vínculos siguen siendo únicos, con procedencia histórica independiente. DEMO y anulaciones físicas no inflan las visitas válidas.

La activación efectiva queda persistida en PostgreSQL y la opera un Administrador mediante versión, idempotencia y auditoría. El valor inicial es LEGACY; después de ACTIVE sólo se permite PAUSED o reanudar ACTIVE. El modo se consulta mediante auth/me al entrar en validación, recuperar el foco o confirmar un rechazo específico por cambio de modo. Los reintentos inciertos conservan ruta, cuerpo y clave. No se altera por un reinicio. La pausa preserva el seguimiento, los replays anteriores y las visitas v3 sin abrir fichas comerciales nuevas. El corte operativo requiere el despliegue y verificación conjunta del servidor y frontend.

## Adhesión comercial de Prestadores — T7

Modelo de períodos pagos y planes independiente de la membresía de usuario. La política por fecha de Ushuaia integra elegibilidad SQL de catálogo/red, medios, carpeta, nuevos contactos y visitas. Modo inicial preparación; el corte real y el texto de las condiciones requieren aprobación del titular. Los registros de comisión anteriores conservan sus permisos.
