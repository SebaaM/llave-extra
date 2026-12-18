# Red Llave Extra Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development. Seguir AGENTS.md y mantener la revisión independiente.

**Goal:** Explorar la red general y la del QR activo desde el menú y al verificar una visita.

**Architecture:** El servidor separa centros de resultados paginados. NetworkCanvas dibuja ambas redes. ProductApp decide la ruta con el coordinador de QR existente.

**Tech Stack:** Django, DRF, PostgreSQL, React, TypeScript, SVG, Vitest.

**Spec:** [Red Llave Extra](../specs/2026-12-16-red-llave-extra-design.md)

## Global Constraints

Conservar FolderBenefit como única fuente de autorización, los locks de selección, la verificación QR y los comandos idempotentes de consumos. Sin cambios en el catálogo ni en los importes.

## Review Focus

Cambio de QR con petición pendiente, permisos revocados, último beneficio retirado, reintento incierto y contorno de uno o dos comercios.

### 1. Centros privados

- [x] Probar en backend/providers/tests/test_network.py límite, pertenencia, disponibilidad, eliminación, privacidad y paginación. Verificar fallo inicial.
- [x] Implementar selección propia PUT con provider_ids en providers/recommendations.py y persistencia en models.py. En network.py devolver centers solo en red privada y count total. Actualizar OpenAPI.
- [x] Ejecutar pytest sobre PostgreSQL y revisar migraciones.

### 2. Edición

- [x] Probar agregar, quitar, límite y errores en workspace. Implementar control en CollaboratorWorkspace.tsx consumiendo center_provider_ids de las recomendaciones.
- [x] Ejecutar Vitest focalizado.

### 3. Vista

- [x] Probar geometría, centros fijos, páginas incompletas y móvil en NetworkCanvas.test.tsx.
- [x] Reemplazar la distribución circular en NetworkCanvas.tsx por nodos con aristas SVG, estilo translúcido y movimiento accesible. Probar en navegador.

### 4. Navegación

- [x] Probar /red, reemplazo de colaborador, acceso denegado y retorno tras visita válida con ProductApp.test.tsx y QrFlow.test.tsx.
- [x] Integrar ClientNavigation, Layout, ProductApp y useQrContext. Conservar recibo en memoria y ficha privada.
- [x] Ejecutar pruebas, lint, tipos y build. Actualizar documentación y solicitar revisión independiente.

[Registro de verificación](../../verification/2026-12-16-red-llave-extra.md)
