# Mi viaje · Pasaporte, hitos de créditos y mapa de prestadores

Plan de producto y de implementación · 4 de diciembre de 2026

El turista abre su pasaporte, reconoce los comercios que visitó y sabe cuánto le falta para su próximo bono. Desde el mapa público de Ushuaia puede elegir un comercio, consultar sus datos y abrir las indicaciones para llegar.

## 1. Un pasaporte que dé ganas de hojear

**Diseño.** Conservar la libreta abierta de «Mi viaje», la identidad de Llave Extra y la textura de papel que ya tiene. Darle una primera página personal, un lomo visible, folios numerados y hojas de sellos. En escritorio se ven dos páginas enfrentadas. En móvil se ve una página completa, con botones «Anterior» y «Siguiente», indicador «Página 2 de 4» y navegación por teclado. El gesto de deslizar puede acompañar a los botones. Respetar movimiento reducido.

| Página | Qué ve el turista | Qué puede hacer |
|---|---|---|
| Del titular | «Pasaporte local de Ushuaia», su nombre y apellido, y la cantidad de comercios visitados. Si falta su nombre, «Tu pasaporte» y un enlace discreto a «Completar mi perfil». | Abrir sus sellos o editar su nombre en la cuenta. La libreta sigue disponible con perfil incompleto. |
| De sellos | Tres sellos por hoja. Cada uno lleva el nombre actual del comercio, sus iniciales y la fecha de la visita. Un pequeño repertorio de contornos y motivos de Ushuaia, elegido de forma estable por identificador de prestador, le da a cada uno el aspecto de un sello de tinta. | Tocar un sello para leer comercio, fecha, estado y créditos de esa visita. Una visita anulada conserva su lugar y lleva una sobreimpresión legible «Anulada». |
| Historial | La vista compacta actual conserva todas las visitas en orden reciente, incluidas las anuladas. | Buscar visualmente una fecha o comprobar una acreditación sin pasar hojas. |

**Paginación propuesta.** Al abrir, mostrar la identificación y los últimos sellos. En móvil, «Ver mis sellos» avanza directamente desde la primera hoja. Mantener el orden descendente actual con el identificador como desempate. Probar 0, 1, 3, 4 y muchas visitas, nombres largos y cambios de orientación. Al volver del detalle, devolver el foco al sello original. La libreta vacía ya muestra el nombre y explica cómo conseguir el primer sello.

**Datos.** Reutilizar la lectura privada de perfil `GET /api/v1/auth/profile/` y el historial propio `GET /api/v1/me/consumptions/`. Integrar el perfil en la carga de «Mi viaje», con cancelación por cuenta y sesión. Si falla solo el perfil, mantener sellos y progreso disponibles. Para esta entrega, paginar en pantalla el historial que la API ya devuelve. Pasar de hoja no dispara lecturas por comercio. El sello conserva el nombre actual incluso si el comercio se despublica. Su diseño usa iniciales y motivos locales, sin depender del acceso a fotos o fichas privadas.

## 2. Una barra que explique la próxima recompensa

Colocar la barra bajo el encabezado de «Mi viaje», junto al saldo. Mostrar las visitas válidas, la meta recomendada y el próximo hito. Por ejemplo, con una configuración ilustrativa de 8 visitas y bonos en las visitas 3 y 6, alguien con 5 vería **«5 de 8 visitas · Te falta 1 visita para sumar 200 créditos»** si ese fuera el segundo premio. Al superar la meta, la barra se llena y el contador conserva el total real. Gastar créditos conserva el avance. Sin hitos configurados, se muestra únicamente la meta.

Los hitos tienen marcas y etiquetas legibles. Al tocarlos se consulta su umbral, premio y estado: próximo, alcanzado pendiente de acreditación, acreditado, o en revisión por anulación. En pantallas angostas mostrar sobre la barra el siguiente premio y ofrecer «Ver todos los hitos» debajo. Reservar el lenguaje «créditos disponibles» para el saldo efectivamente registrado en la billetera.

### Configuración en Administración

Ampliar **Gestión → Configuración → Créditos**. Hoy ya se editan los créditos base y la meta de 1 a 1.000 visitas. Reutilizar esa meta y añadir un editor ordenado de hitos con cantidad de visitas y créditos extra. Permitir agregar, editar, retirar y previsualizar cómo quedará la barra del turista. Iniciar la migración con la meta vigente de cada instalación y cero bonos configurados.

- Validar enteros, cantidades positivas, umbrales únicos y dentro de la meta, y el límite de créditos del dominio. Si se baja la meta por debajo de un hito activo, indicar qué fila corregir antes de publicar.
- Antes de publicar, mostrar una estimación de cuántas personas ya califican y de los créditos a entregar. Explicar junto al botón que la publicación puede acreditar saldos. Registrar autor, versión, reglas y resultado de la operación. Una edición concurrente debe pedir recarga conservando el borrador.
- **Recomendación para cambios posteriores.** Un hito publicado conserva su identidad. El importe editado rige para futuras acreditaciones. Un bono ya cobrado conserva su importe histórico. El umbral de un hito publicado con movimientos se reemplaza mediante retiro y alta explícitos, con vista previa del impacto. Reactivar el mismo umbral recupera su identidad y sus cobros previos.

### Reglas de acreditación acordadas

| Situación | Resultado esperado |
|---|---|
| Se publica un hito de 5 y una persona ya tiene 6 visitas válidas | Cobra el bono aunque no vuelva a abrir la aplicación ni registre otra visita. Si cumple varios hitos nuevos, cobra cada uno. |
| Una visita directa o referida a un comercio nuevo alcanza el hito | La visita otorga su recompensa normal y el hito su propio movimiento. Una visita elegible con recompensa base cero también suma al progreso. |
| Una anulación baja el total de 6 a 5 para un hito de 5 | Conserva el bono. Si una anulación posterior baja el total a 4, se revierte el importe que efectivamente cobró. |
| Después de bajar a 4 se valida una visita a otro comercio | Al volver a 5, puede ganar el hito de nuevo. Se conserva la secuencia de acreditación, reversión y nueva acreditación. |
| El bono ya se gastó | Aplicar el mecanismo de ajuste y bloqueo de canjes de E4. Si vuelve a calificar con el ajuste abierto, registrar el nuevo derecho y conciliarlo una sola vez al resolver el caso. La billetera mantiene saldo no negativo. |

**Implementación financiera.** Un registro por Cliente e identidad de hito guarda el ciclo vigente. Cada acreditación o reversión tiene referencia única en PostgreSQL, importe histórico y vínculo con su movimiento. La nueva visita y la anulación evalúan los umbrales en la transacción del dominio, serializada por Cliente. Conservar el orden de bloqueos de E4 y la unicidad vitalicia Cliente/Prestador. Mantener el premio base en `Consumption.award` y los reintentos históricos de los POST v1/v2. El saldo devuelto por un nuevo consumo incluye los movimientos efectivamente acreditados en esa operación.

Publicar una versión de la configuración guarda también un trabajo durable. Un proceso por lotes toma los Clientes existentes, revalida bajo bloqueo las visitas válidas y los bonos ya otorgados, y guarda su avance para reanudar ante una interrupción. Usar el mismo cálculo para el lote y la acreditación en línea. En Administración mostrar avance y resultado, con reintento idempotente. El guardado del plan de hitos y las lecturas del pasaporte tienen tiempos independientes del tamaño del padrón.

El ajuste actual está asociado a un único consumo y su resolución usa el premio base. Ampliarlo para identificar y conciliar por separado el importe base y los bonos afectados por la anulación. Mantener legibles los casos históricos, las resoluciones auditadas y el bloqueo hasta resolver todos los pendientes. Al retirar un hito cesan las nuevas altas. Los pagos previos siguen auditables y sujetos a reversión por anulación según su umbral histórico.

## 3. Un mapa del inicio para elegir adónde ir

Reemplazar el mapa general embebido por un mapa interactivo en su misma sección. Mostrar **un punto por comercio**. Seleccionar el punto abre una ficha junto al mapa en escritorio y debajo en móvil. Priorizar nombre y rubro, dirección comercial, contacto disponible y **«Cómo llegar»**. Incluir horario cuando esté cargado. Una persona que navega con teclado puede elegir el mismo comercio desde «Ver lugares en lista».

**Cómo se carga un lugar.** El modelo actual tiene dirección, contacto y enlace de mapa. Añadir latitud y longitud opcionales como par, validar sus rangos en API y PostgreSQL, e incluirlas en la versión de la ficha administrativa. En **Gestión → Prestadores**, permitir colocar o mover el punto, revisar la dirección y guardar. Los prestadores ya cargados aparecen como «Ubicación pendiente» para Administración hasta que se confirme el punto. Ofrecer ese filtro para completar la carga inicial. Dos comercios en la misma dirección se pueden elegir individualmente desde el marcador compartido o desde la lista.

**Qué se publica.** Proponer una lectura específica `GET /api/v1/catalog/map/places/`. Usar el conjunto completo del catálogo público habilitado, con prestador publicado, algún beneficio publicado y vigente, y coordenadas confirmadas. Deduplicar por prestador en el servidor y cargar todas las páginas del mapa si se pagina. Exponer únicamente identificación comercial, ubicación y datos públicos de contacto. La baja del comercio o el cierre del catálogo retira el punto y su ficha al revalidar. Los contactos de usuarios, las carpetas y los datos del titular del pasaporte quedan en sus ámbitos privados.

**Interacción y respaldo.** Cargar el mapa cuando la sección se acerca a la pantalla. Si falla el fondo cartográfico, conservar la lista de comercios y «Cómo llegar». Si la lectura de lugares falla, ofrecer reintento. Con cero ubicaciones confirmadas, explicar el estado y ofrecer explorar el catálogo. Para las indicaciones, abrir el destino usando las coordenadas confirmadas. La portada funciona sin pedir ubicación al visitante.

**Elección técnica propuesta.** Usar Leaflet para mostrar puntos y fichas, con atribución visible y una fuente de cartografía apta para el volumen previsto. «Cómo llegar» puede abrir Google Maps con el destino precargado. El origen lo decide el visitante en la aplicación de mapas. [Guía de Leaflet](https://leafletjs.com/examples/quick-start/) · [Uso de mapas de OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/) · [Enlaces de indicaciones de Google Maps](https://developers.google.com/maps/documentation/urls/get-started).

## Entregas y verificación

| Entrega | Piezas principales | Criterio para darla por lista |
|---|---|---|
| 1. Pasaporte paginado | `journey/Passport.tsx`, `JourneyPage.tsx`, `journey/useJourneyData.ts`, estilos y pruebas de Mi viaje | Con datos sintéticos, una persona encuentra su nombre, abre el cuarto sello y vuelve al historial en móvil y escritorio. Probar anuladas, perfil vacío, catálogo cerrado, revocación y cambio de cuenta durante la carga. |
| 2. Hitos y billetera | Modelos, servicios y migraciones de `backend/credits/`, ajustes, trabajo retroactivo y configuración administrativa versionada | PostgreSQL verifica publicación repetida, visita simultánea al lote, múltiples hitos, anulación con y sin saldo, recuperación con ajuste abierto, reinicio del lote y replays anteriores. El libro y el saldo concilian en cada caso. |
| 3. Barra y editor de gestión | Ampliación compatible de `GET /api/v1/me/progress/`, API administrativa de créditos, `admin/Settings.tsx`, barra en Mi viaje | El administrador visualiza el impacto, publica y comprueba el lote. El turista ve el siguiente hito y el estado real del bono. Probar sin hitos, varios cercanos, meta superada, error de carga y dos administradores editando a la vez. |
| 4. Ubicaciones y mapa público | `backend/providers/`, formulario administrativo de prestadores, `HomePage.tsx` y componente de mapa | Un comercio existente con punto confirmado aparece una sola vez, abre dirección y contacto, y «Cómo llegar» usa ese destino. Probar más de una página, puntos coincidentes, ubicación ausente, comercio despublicado, vencimiento del último beneficio, catálogo apagado y fallo cartográfico. |

El mapa puede avanzar independientemente de la billetera. Para las entregas de frontend, ejecutar las pruebas focales de Mi viaje, Inicio y Gestión que correspondan, además de `pnpm run lint`, `pnpm run typecheck` y `pnpm run build`. Verificar a 320 px, con teclado y con movimiento reducido. Para backend, ejecutar en Compose pruebas PostgreSQL de créditos, administración y catálogo, revisar las migraciones y validar el esquema OpenAPI. En cada entrega actualizar contrato, guía administrativa, contexto y seguimiento.

**Fuentes del proyecto.** [Pasaporte actual](../../../frontend/src/product/journey/Passport.tsx) · [Mi viaje](../../../frontend/src/product/JourneyPage.tsx) · [Reglas de consumos y ajustes E4](../../plans/04-consumos-creditos.md) · [Contrato API](../../api.md) · [Política del catálogo público](../../../backend/providers/catalog.py) · [Mapa actual del inicio](../../../frontend/src/product/HomePage.tsx).
