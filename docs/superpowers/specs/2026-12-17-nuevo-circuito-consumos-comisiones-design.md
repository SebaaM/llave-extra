# Informe de reglas de negocio — Consumos, comisiones y adhesión a la red

**Fecha:** 17/12/2026

**Estado al 23/12/2026:** reglas de negocio acordadas implementadas en seis entregas revisadas. PR #44–#47 integrados en `develop`; PR #48 y #49 pendientes de integración. La activación operativa continúa pendiente. Los precios y términos definitivos de adhesión y el alcance del corte operativo necesitan definición comercial del titular.

## 1. Objetivo comercial

Llave Extra facilita que los Clientes conozcan negocios y beneficios recomendados por Colaboradores. El Prestador puede convertir ese contacto en una venta y, en los beneficios que corresponda, pagar una comisión al Colaborador. El Administrador supervisa el proceso y gestiona la adhesión de los Prestadores a la red mediante planes pagos.

El cambio principal permite comenzar el seguimiento comercial antes de la visita física. Por ejemplo, una agencia de excursiones puede concretar la venta por WhatsApp antes de que el Cliente llegue a Ushuaia.

## 2. Decisiones de la conversación

| Regla | Decisión acordada |
| --- | --- |
| Frecuencia de consumo | Un mismo Cliente puede registrar múltiples consumos con un mismo Prestador. Los créditos y el avance de Mi viaje corresponden únicamente a su primera acreditación en el negocio. Informar esta regla al Cliente antes de confirmar una visita y también al registrar una visita repetida. En el inicio de gestión, el Administrador recibe una alerta de visitas repetidas, con acceso a su desglose. La recurrencia sirve para identificar el uso habitual de la red y orientar el análisis de Clientes locales; no permite inferir domicilio o residencia por sí sola. |
| Origen del referido | El Cliente abre el QR o enlace del Colaborador y utiliza uno de los beneficios seleccionados por él. |
| Inicio comercial | En la tarjeta del beneficio, tocar el botón de WhatsApp o correo genera el consumo pendiente de seguimiento cuando corresponde comisión. El contacto abre el canal con un texto prearmado, cuyo contenido se definirá después. |
| Contactos repetidos | Los nuevos clics para el mismo consumo abierto se añaden a su historial. Una nueva intención de compra puede abrir otro consumo. |
| QR y PIN | La validación física del Prestador continúa existiendo. Puede constituir una etapa del consumo iniciado por contacto. |
| Comisión remota | Puede existir una venta comisionable aun si nunca se valida la visita por QR y PIN. |
| Resultado | El Prestador informa qué ocurrió con el contacto y, si se concretó la venta, el importe. Puede informar que nunca recibió el mensaje, que no obtuvo respuesta o que la venta no se concretó. |
| Diferencias | Se toma como base lo declarado por el Prestador. El Colaborador puede pedir información sobre sus referidos. El Administrador tiene capacidad de intervenir ante problemas, mediante el seguimiento existente y la conversación del consumo. |
| Seguimiento compartido | Cada consumo con seguimiento está visible para el Prestador involucrado, el Colaborador atribuido y el Administrador. Tiene una conversación con eventos del sistema y mensajes de estos tres participantes. |
| Elegibilidad | Solo el Administrador administra y conoce la clasificación de los beneficios que generan comisión. El Prestador y el Colaborador consultan las obligaciones concretas que les corresponden. |
| Beneficios sin comisión | Se registran métricas de actividad, por ejemplo, visualizaciones y escaneos. Quedan fuera de la tabla de consumos por comisión y continúan otorgando créditos al Cliente al validar una visita elegible. |
| Pago | La comisión es una obligación entre el Prestador y el Colaborador. Llave Extra supervisa su cumplimiento. El Colaborador registra CBU y alias para recibirla. |
| Plazo | El Prestador elige pagar dentro de las 48 horas siguientes a la finalización de la excursión o consumo, dentro de 7 días, o en el plazo máximo configurado por el Administrador (inicialmente 30 días). La elección y fecha límite quedan registradas en la obligación. |
| Adhesión | El Prestador paga su acceso a la red mediante planes mensuales, trimestrales, semestrales o anuales, con precios especiales configurables. Para adherirse acepta los términos y condiciones vigentes, incluido el compromiso de pagar las comisiones de los consumos referidos elegibles. El texto de esos términos se discutirá posteriormente. Al vencer su adhesión, el negocio sale de la red. |

## 3. Ejemplos de funcionamiento

### 3.1. Excursión con venta remota

1. Un Cliente recibe el enlace de un Colaborador, inicia sesión y abre una excursión de sus recomendaciones.
2. Pulsa «Consultar por WhatsApp». El sistema registra el consumo con fecha, beneficio, Prestador y Colaborador. La situación inicial es «Pendiente de respuesta del Prestador».
3. Pulsa de nuevo dos veces. El consumo conserva su folio y suma dos eventos de contacto.
4. El Prestador declara que vendió la excursión por $100.000. Si la tasa aplicable fuera del 7 %, la comisión sería de $7.000. La fórmula es `base aprobada × tasa / 100`, redondeada al centavo.
5. El Prestador elige el plazo de pago, paga directamente al Colaborador y registra la referencia de la transferencia. La comisión figura como pagada, pendiente de confirmación. El Colaborador puede confirmar la recepción, y el Administrador verifica el cierre. Si el Cliente visita físicamente el negocio, puede verificar la visita mediante QR y PIN y vincularla al mismo consumo. Recibe créditos únicamente si es su primera acreditación en el negocio.

El sistema tiene información sobre el intento de contacto desde el clic. La entrega del mensaje y el resultado real de la conversación dependen de la declaración posterior del Prestador. Las fechas de contacto, verificación física, venta, aprobación y pago representan hechos diferentes.

### 3.2. Beneficio de cafetería sin comisión

Un Cliente ve el beneficio, pulsa el contacto o visita el local. Las visualizaciones, contactos, escaneos y visitas validadas permiten conocer su actividad. Si la visita cumple las reglas de acreditación, el Cliente recibe sus créditos. Este beneficio no crea una ficha comercial ni una obligación de comisión en las listas de liquidación.

### 3.3. Contacto que no llega a una venta

Un Cliente pulsa el botón de correo de una excursión y abandona la aplicación sin completar el envío. El Prestador puede declarar «No recibí el mensaje». El consumo queda en el historial de seguimiento con resultado sin comisión. El Colaborador puede consultar qué ocurrió o escribir una observación, y el Administrador puede intervenir si considera necesario revisar el caso.

### 3.4. Renovación de un Prestador

El Administrador registra que un comercio contrató seis meses de adhesión a un precio especial. Durante la vigencia puede aparecer en el catálogo y en las selecciones que lo incluyen, siempre que cumpla las demás condiciones. Al concluir el período, el negocio deja de estar disponible para nuevas interacciones de la red. Se propone que conserve acceso operativo a los consumos y comisiones anteriores hasta resolverlos. Una renovación restablece su elegibilidad si el negocio y sus beneficios cumplen las condiciones de publicación y vigencia.

## 4. Ciclo del consumo y la comisión

El seguimiento comercial comienza con el contacto. El resultado de la venta, la visita física y el estado del pago pueden evolucionar en momentos diferentes.

| Momento | Registro y efecto |
| --- | --- |
| Contacto iniciado | Folio, beneficio, Prestador, Colaborador, canal y fecha. Pendiente de resultado. |
| Contacto repetido | Nuevo evento visible en la conversación del mismo consumo. |
| Visita verificada | QR del Prestador y PIN validados en servidor. Se registra presencia física y se aplican las reglas de créditos. |
| Resultado declarado | Venta concretada e importe, mensaje no recibido, sin respuesta o venta no concretada. |
| Comisión aprobada | Base, tasa, monto, fecha de aprobación, fecha/hora de finalización declarada de la actividad, plazo elegido por el Prestador y vencimiento. La obligación corresponde al Prestador y al Colaborador. |
| Comisión pagada (informada) | Fecha, importe y referencia de transferencia externa, registrados por el Prestador y visibles en la conversación. Estado de pago informado, pendiente de confirmación de recepción. |
| Comisión conciliada | El Colaborador confirma la recepción mediante una acción propia. El Administrador supervisa, coteja la evidencia disponible y registra la conciliación. Puede documentar una comprobación externa si fuese necesario. |
| Cierre sin comisión | Queda el motivo declarado y el historial del consumo que originalmente era elegible. |
| Vencimiento de pago | Obligación pendiente después de su fecha límite. Puede pagarse y conciliarse posteriormente. |

### Conversación del consumo

- Un hilo por consumo, con fecha, autor y rol en cada mensaje. Los eventos automáticos muestran lo sucedido en orden cronológico.
- Los participantes pueden consultar, solicitar aclaraciones y responder. La declaración del Prestador, la aprobación y la conciliación se registran con acciones del sistema y sus responsables.
- El Administrador puede solicitar una corrección o intervenir en discrepancias conforme al circuito existente. Para este alcance se mantiene su capacidad de supervisión y resolución; no se requiere un procedimiento adversarial adicional.
- Los permisos derivan de la titularidad y atribución registradas en el servidor. El hilo no está disponible en el catálogo ni para el Cliente, y permite continuar el seguimiento de un referido histórico sin reabrir su carpeta privada.
- Los datos bancarios mantienen cifrado, lectura enmascarada y revelación administrativa autorizada y auditada. El Prestador coordina el destino de la transferencia directamente con el Colaborador por el canal acordado, como en el circuito actual. El CBU, alias, PIN y QR se excluyen de los mensajes del sistema, bitácoras y resultados idempotentes.

## 5. Propuestas de diseño para revisar

Las siguientes propuestas son la base del plan técnico. Completan las decisiones operativas necesarias para construirlo y quedan sujetas a revisión.

| ID | Decisión pendiente | Propuesta |
| --- | --- | --- |
| D1 | Un Cliente contacta el mismo beneficio desde los QR de dos Colaboradores. | La primera atribución válida queda fija mientras el consumo siga abierto. El consumo nuevo toma la atribución del contacto que lo origina. No mostrar a un Colaborador información de un consumo atribuido a otro. |
| D2 | Cómo se distingue otra compra del contacto repetido. | Una ficha abierta por Cliente, Prestador y beneficio. Reutilizarla mientras esté pendiente de resultado. Una vez declarado el resultado, se permite otra compra aunque el pago anterior siga pendiente. Si se necesita representar dos compras simultáneas del mismo beneficio aún en negociación, definir una acción explícita del Prestador para identificarlas. |
| D3 | Efecto de consumos repetidos sobre créditos y progreso (confirmado el 17/12). | Acreditar créditos y progreso de Mi viaje una vez por Cliente y negocio. Registrar verificaciones adicionales con recompensa cero e informar al Cliente. Mostrar al Administrador en Inicio una alerta con el número de visitas recurrentes y acceso a su desglose, excluyendo DEMO. Separar el uso recurrente medido de cualquier inferencia de residencia. |
| D4 | QR y PIN sin un contacto previo o con otro contexto de recomendación. | Permitir la visita física y sus créditos si es elegible. El nacimiento de una ficha comercial comisionable requiere el contacto del beneficio; definir si también se desea habilitar una creación presencial explícita. Si la ficha existe, el Cliente debe tener la recomendación vigente que la originó para vincularle la visita, incluso si volvió otro día o en otra pestaña. Puede reabrir el QR original o elegir una visita directa de manera explícita. |
| D5 | Porcentaje y momento de fijación. | Mantener las tasas actuales (3 %, 7 %, 10 % o global, con respaldo de 5 %) y fijarlas cuando nace el consumo comercial. La clasificación comisionable y su configuración las administra únicamente el Administrador. Confirmar si el Administrador asumirá también la edición de las tasas que el Prestador puede configurar hoy. Propuesta para el corte nuevo: gestión administrativa de ambas. |
| D6 | Elección y cálculo del plazo (actualizado el 17/12). | El Prestador elige 48 horas, 7 días o el plazo máximo del Administrador, inicialmente 30 días. Para implementar, usar como origen común la fecha/hora de finalización del servicio declarada por el Prestador (prevista si aún no sucede, efectiva si ya ocurrió); en ventas sin actividad posterior, la fecha de venta. Calcular 48 horas exactas y los demás plazos en días calendario de Ushuaia. La aprobación conserva el plazo y vencimiento; cambios de máximo afectan nuevas obligaciones. Una corrección de finalización requiere revisión auditada, y el Prestador no puede elegir una opción que supere el máximo vigente. |
| D7 | Comisión aprobada y pago (resolución de implementación). | Conservar la aprobación administrativa y la transferencia externa por comisión. Pedir al Prestador los datos de la transferencia y su referencia como evidencia inicial. Al informar un importe coincidente, mostrar «Pagada · pendiente de confirmación» y añadir el hecho al historial. El Colaborador puede confirmar la recepción; el Administrador conserva la conciliación y las acciones de incidencia. Se conserva la posibilidad de comprobar el pago por fuera de la aplicación cuando proceda. La carga de archivos de comprobantes, pagos parciales y pagos agrupados quedan para una decisión posterior. |
| D8 | Contacto preparado y datos bancarios. | Mensaje breve y editable con nombre del beneficio y una referencia opaca de contacto que permita al Prestador asociar el mensaje recibido con su ficha. La referencia tiene el mismo formato para cualquier beneficio. Definir su texto en el diseño de la tarjeta. Reutilizar CBU obligatorio para aprobar una comisión positiva y alias opcional del perfil actual; confirmar si se exige que ambos estén completos. |
| D9 | Alta, cobro y vencimiento de plan. | Empezar con gestión manual del Administrador, registrar precio en ARS, período contratado, fecha de pago, vigencia y referencia. Vencimiento efectivo por fecha, con renovación anticipada acumulada al fin del período vigente. Conservar acceso de gestión a obligaciones previas. Exigir aceptación explícita de una versión publicada de los términos de adhesión por un usuario Prestador autorizado y registrar versión, actor y fecha. El texto y fechas de transición se configuran después; durante la preparación se pueden registrar períodos y aceptar términos una vez publicados. |
| D10 | Resultado definitivo y revisión. | Al declarar venta o motivo de cierre, el Prestador termina el contacto abierto y puede quedar pendiente de aprobación o pago. La discusión o conciliación de ese caso continúa. Una corrección conserva la identidad de la venta y no desplaza una compra posterior. Confirmar si «Sin respuesta» también puede ser un estado intermedio y cómo resolver una anulación física cuando la venta se acredita por otro medio. |

## 6. Modelo actual y cambio propuesto

En el sistema actual `credits.Consumption` se crea al validar QR y PIN, tiene una restricción PostgreSQL vitalicia por Cliente–Prestador, representa una acreditación y es la clave de `commissions.Commission`. Los listados y la analítica dependen de ese registro. Véanse [modelo de créditos](../../../backend/credits/models.py), [servicio de créditos](../../../backend/credits/services.py), [modelo de comisión](../../../backend/commissions/models.py) y [diseño vigente de noviembre](2026-11-10-perfiles-y-comisiones-design.md).

Hay dos enfoques posibles para adaptar el diseño.

- Ampliar el registro de `credits.Consumption` con estados de contacto y venta, modificar sus restricciones y su guard de inmutabilidad, y adaptar todos los consumidores del modelo. Es una entidad única, pero requiere proteger las consultas de billetera, las anulaciones y las métricas de los registros comerciales que nacen antes de verificar una visita.
- Introducir una ficha de consumo comercial con identidad independiente y vincularla a las verificaciones físicas y a la comisión. Conservar la acreditación histórica de créditos bajo las reglas de E4. Es necesaria una migración de la relación de comisión y una adaptación de los listados, pero permite que una compra remota o repetida tenga su propio folio y que la visita física opcional no altere el historial financiero.

Se recomienda el segundo enfoque. Cada hecho tiene un efecto de negocio concreto. La ficha comercial representa una oportunidad de venta atribuida, la verificación demuestra presencia física, la acreditación actual registra el derecho a créditos y la comisión registra una obligación comercial. El Cliente puede realizar varios consumos en el negocio sin que la reutilización de un QR o un clic duplique créditos ni comisiones.

### Seguridad, continuidad y métricas

- Mantener `FolderBenefit` como selección canónica y el acceso contextual por QR vigente. Validar rol, cuenta, email, Colaborador habilitado, autorización activa, publicación, vigencia y pertenencia del beneficio en el servidor al iniciar nuevos referidos. Los accesos históricos no conceden nuevas lecturas privadas.
- Conservar folios, eventos, montos, tasas históricas, reintentos idempotentes anteriores, ajustes y saldos. Los consumos históricos sin beneficio y DEMO se mantienen identificados y fuera de nuevas liquidaciones. Los nuevos beneficios sin comisión no generan ficha de comisión ni aparecen en sus listados.
- Propuesta de continuidad ante cambios de elegibilidad: el historial y la tasa del consumo comercial se fijan al originarse. Un cambio de configuración afecta la creación de fichas futuras y permite continuar el seguimiento de las ya abiertas mientras el nuevo contacto esté autorizado.
- Conservar las cuatro identidades de rol y la guarda administrativa estricta. La configuración de elegibilidad es administrativa; las API ordinarias de catálogo, carpeta y Prestador excluyen ese indicador.
- Medidas de actividad: vistas de beneficios, clics por canal, aperturas del QR de Colaborador, escaneos del negocio, visitas válidas, ventas declaradas y comisiones. Vistas y escaneos son interacciones; una visita válida requiere QR y PIN. Los ingresos por QR y las visitas conservan las definiciones explícitas de analítica vigente. Los informes agregados respetan el ámbito de cada rol y excluyen DEMO de las métricas reales.
- La adhesión vence por fecha de vigencia y participa en las restricciones de lectura y escritura de la red. Una publicación administrativa vigente por sí sola no habilita al negocio con plan vencido. El seguimiento histórico usa sus propias reglas de acceso.

## 7. Entrega por etapas

| Etapa | Resultado |
| --- | --- |
| 1. Configuración y contacto | WhatsApp/correo del Prestador y gestión administrativa de beneficios comisionables. |
| 2. Consumo desde el contacto | Folio comercial, atribución y deduplicación, con migración aditiva del historial. |
| 3. Verificación y comisiones | QR y PIN opcionales para comisión, créditos protegidos, declaración remota y cálculo sin duplicados. |
| 4. Seguimiento y pagos | Conversación compartida, plazos, filtros y supervisión del Administrador, con continuidad del pago externo. |
| 5. Métricas y activación | Actividad de beneficios, visitas y contactos, navegación y pruebas del circuito completo. |
| 6. Adhesión de Prestadores | Planes, períodos pagos, vencimiento de red, renovación y seguimiento de obligaciones anteriores. |

El [plan de implementación por etapas](../plans/2026-12-17-nuevo-circuito-consumos-comisiones.md) detalla dependencias, contratos, pruebas y condiciones de aceptación. El piloto del nuevo circuito comercial se propone después de la etapa 5. La adhesión paga puede desarrollarse como entrega independiente y activarse una vez aprobada la política de transición de negocios existentes.
