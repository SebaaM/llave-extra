# Primera visita: recorrido directo y referido

**24/11/2026.** El recorrido aprobado abarca catálogo, ingreso, acreditación y visualización del saldo, el progreso y el historial. Se verificó por HTTP y en un navegador real, contra Django, PostgreSQL y Redis en un laboratorio Docker aislado. El corte parte de `72985b9` con el refactor local de Mi viaje.

## Resultados observados

| Comprobación | Resultado |
| --- | --- |
| Catálogo público y cuenta | El catálogo mostró los tres beneficios sintéticos sin sesión. Cada Cliente inició sesión por el flujo de la aplicación y empezó con saldo e historial vacíos. |
| Visita directa | QR del negocio + PIN: `201`, sin Colaborador, 1.000 créditos y una visita en el progreso. El navegador mostró la acreditación. |
| Selección contextual | Tras entrar por el QR del Colaborador, el navegador mostró el beneficio seleccionado y no mostró la otra oferta publicada del mismo negocio. La API de opciones devolvió solo el beneficio seleccionado. |
| QR rotado | Antes de acreditar la referida, se renovó el QR del Colaborador. Redimir el anterior devolvió `400`; consultar opciones o enviar un consumo nuevo desde el acceso anterior devolvió `403`. Saldo, progreso e historial no cambiaron. |
| Visita referida | Con el nuevo QR redimido, el QR del negocio + PIN acreditó un consumo `201` para el beneficio exacto y conservó el Colaborador. El navegador mostró la segunda acreditación. |
| Reintentos | Mismo cuerpo y misma clave recuperaron los dos resultados originales. Una clave nueva para cualquiera de las parejas Cliente–Prestador ya acreditadas devolvió `409`, sin nuevos movimientos. |
| Mi viaje y PostgreSQL | El navegador mostró 2.000 créditos, progreso de 2 de 5 y ambos comercios. Para cada Cliente sintético la base conservó dos consumos válidos, dos movimientos `EARN` de 1.000 y una sola comisión pendiente de declaración, atribuida al referido con la tasa registrada. |

## Montaje y secuencia de prueba

- Proyecto Compose desechable, con imágenes locales de PostgreSQL 17.11, Redis 7.4.2, Django y Nginx. PostgreSQL usó almacenamiento temporal; solo Nginx quedó expuesto, en loopback. Se aplicaron las migraciones del checkout actual en esa base y se sirvió el build de React del refactor. No se usó el archivo `.env` ni la base habitual; pagos deshabilitados.
- Desde una base vacía, crear dos Clientes ya verificados (HTTP y navegador), un Colaborador habilitado y dos comercios publicados. Publicar dos ofertas en el comercio referido y seleccionar únicamente una con `FolderBenefit`. Generar los QR/PIN sintéticos con los servicios del dominio. No precargar accesos, consumos, saldo ni comisiones.
- En HTTP, iniciar sesión con el flujo CSRF y consultar `/api/v1/me/wallet/`, `/api/v1/me/progress/` y `/api/v1/me/consumptions/` para medir cambios. Acreditar la directa por `POST /api/v1/consumptions/`. Redimir el QR y consultar `POST /api/v2/consumptions/options/` antes de acreditar la referida por `POST /api/v2/consumptions/`. Repetir con el mismo `Idempotency-Key` y con uno nuevo. Para la revocación, usar un consumo nuevo **antes** de la primera acreditación referida; un replay exitoso no sirve como prueba de acceso vigente.
- En el navegador, abrir el enlace del QR directo sin sesión, ingresar y acreditar. Abrir el enlace del nuevo QR del Colaborador y luego el enlace del segundo comercio; comprobar el beneficio, acreditar y abrir Mi viaje. Por último, leer los consumos, movimientos y comisiones directamente en la base del laboratorio.

## Límites

Se abrieron los enlaces de los QR: no se usó una cámara ni se comprobó un teléfono físico. No se probó la entrega de correo, el despliegue público, pagos, canjes ni la liquidación de comisiones. Una acreditación de laboratorio no prueba una venta ni la viabilidad del piloto.

## Comprobación previa de HTTPS en loopback

En un segundo Compose aislado se sirvió React y la API detrás de Nginx mediante HTTPS, con la configuración de producción de Django y pagos deshabilitados. El cliente de prueba rechazó el certificado con la confianza predeterminada y verificó el host y la cadena al cargar la CA temporal solo en ese proceso. No se cambió la confianza del sistema ni se expuso el servicio a la red local.

Se comprobó el ingreso de dos cuentas sintéticas por CSRF, la cookie CSRF `Secure` y la cookie de renovación `Secure` y `HttpOnly`. Los endpoints privados de Colaborador y Prestador emitieron, respectivamente, `/referencia` y `/consumo` con el origen HTTPS exacto del laboratorio. Esto verifica la configuración del servidor y la generación de los QR, no la confianza TLS ni la cámara del teléfono.

## Prueba pendiente: cámara en teléfono físico

**Preparación.** Usar un laboratorio con PostgreSQL y Redis propios, datos sintéticos y pagos deshabilitados. El teléfono debe poder abrir su URL HTTPS sin advertencias de certificado. Si el laboratorio requiere acceso por red local, autorizar primero la interfaz y el destino; exponer solo el proxy HTTPS, no Django, PostgreSQL ni Redis. No reutilizar archivos de entorno, claves ni cuentas de la instancia habitual, ni omitir la validación TLS. `PUBLIC_APP_URL` debe coincidir con el origen que abre el teléfono (esquema, host y puerto); generar los QR después de fijar ese valor. El laboratorio de escritorio en loopback no es accesible desde el teléfono.

Servir React y `/api/` bajo el mismo origen. Configurar el host, sin puerto, en `DJANGO_ALLOWED_HOSTS`; el proxy conserva `Host` y comunica el esquema HTTPS a Django. No usar los Compose habituales tal cual: cada servicio del laboratorio debe usar su propia configuración explícita, sin referencias a `.env` o `.env.prod` del proyecto.

1. Preparar en otra pantalla o en papel tres QR sintéticos del mismo origen: comercio A para la directa, Colaborador habilitado y comercio B para la referida. El Colaborador selecciona solo una de las dos ofertas publicadas de B. Usar un Cliente verificado y sin visitas previas a A o B; usar otro Cliente al repetir en otro dispositivo.
2. En el teléfono, iniciar sesión, abrir **Escanear QR** y pulsar **Activar cámara**. Con autorización en el dispositivo, comprobar vista previa y lectura del QR de A. Debe abrir la validación directa. Introducir el PIN de A y comprobar una acreditación. Pegar el enlace o seleccionar una imagen no cuenta como prueba de cámara.
3. Desde el resultado, abrir **Ver Mi viaje** para volver a la navegación con escáner. En la misma pestaña, escanear el QR del Colaborador y verificar que aparece solo el beneficio seleccionado de B. Escanear el QR de B, comprobar que conserva la referencia, introducir el PIN y validar sin usar «Continuar sin esta recomendación».
4. Abrir **Mi viaje**: deben aparecer ambos comercios, dos visitas y 2.000 créditos con la regla del laboratorio. Contrastar en la base de prueba que A quedó sin Colaborador y B con el Colaborador y el beneficio exacto; deben existir dos movimientos de acreditación. Comprobar que la cámara deja de estar activa después de leer o cerrar el escáner.

Registrar dispositivo, versión de sistema y navegador, y resultado de cada paso, sin incluir QR, PIN ni datos de sesión. Si la cámara falla, anotar si falló el permiso, la vista previa, la lectura o la navegación; no marcarla como aprobada por usar el enlace. Validar y registrar iOS y Android por separado antes del piloto.
