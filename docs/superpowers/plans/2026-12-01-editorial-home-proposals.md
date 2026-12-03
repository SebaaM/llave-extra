# Editorial Home Proposals Plan

> For implementation, use Superpowers subagent-driven development. Preserve existing uncommitted home work. Do not commit, push, or merge.

**Goal:** Make “Propuestas para descubrir” an independent ordered editorial selection of up to three, with a public automatic fallback from eligible offers.
**Architecture:** PostgreSQL singleton `HomeProposalConfig` with three nullable, ordered benefit FKs (`SET_NULL`, singleton and uniqueness across non-null slots); dedicated DRF public/admin endpoints. Public eligibility always reuses `catalog_benefits()` and the catalog switch. React home reuses its existing cards/dialog and renders the server order; Admin can search, choose, reorder and replace the selection.
**Spec:** The user accepted the recommendation to manage up to three existing benefits in backoffice, independently of the hero, and automatically fill gaps from public offers without repeats when there are alternatives.

## API contract

- `GET /api/v1/catalog/home-proposals/`: no auth, honors the catalog switch (404 when off); returns `{ results: PublicBenefit[] }` with 0–3 elements, no extra private or editorial fields. Keep eligible manual IDs in configured order, no repeated ID; fill each gap deterministically, preferring a new provider and then non-featured before falling back to other eligible offers. Break ties by provider name, title and PK. Never touch the hero selection. Prefer ordering in SQL with bounded queries.
- `GET /api/v1/admin/home-proposals/`: `IsProgramAdmin`, `{ version: string, selections: [{id: string, title: string, provider_name: string, eligible: boolean}] }` in configured order. Draft/retired/future but existing offers can stay scheduled; flag them unavailable now. Disabling the catalog makes the public endpoint unavailable, independent of editorial choices.
- `POST /api/v1/admin/home-proposals/`: same output and guard; uses `Idempotency-Key`, `{version: string, benefit_ids: string[]}` with required order and max 3 distinct existing UUIDs, including []; errors 400 invalid and 409 stale/conflicting. Use existing command locks, HMAC precondition, persisted safe response and atomic audit for changes. Keep other settings and resources unchanged. Admin search reuses GET admin benefits list with provider name.
- Backoffice route `/gestion/propuestas-inicio`. Client-facing text in existing Spanish; identifiers English.

## Tasks

- [x] Backend: data model/migration, API, permission/version/idempotency/cap, eligibility/fallback, PostgreSQL tests and OpenAPI annotations.
- [x] Admin frontend: ordered editor, search, eligibility indication, dirty guard, stale/retry behavior; test reorder/replace/empty and full route access.
- [x] Home frontend: fetch public endpoint without credentials and preserve catalog off/error/empty handling and modal; test order, config changes and no fallbacks on the client.
- [x] Integration: PostgreSQL tests, schema/migration checks, frontend lint/types/build/tests and local browser when possible. Document no production config or publication.

## Verification results — 2026-12-01

- PostgreSQL isolated environment: 10/10 new focused tests passed, including public selection/eligibility, private role checks, atomic audit, replay/version, and legacy single and bulk deletion lock order. Scoped Ruff passed. A broader test attempt was not green because the read-only code volume was also the media root; the scoped assertion issue from that run was corrected and its focused suite passed afterward.
- Migration drift check reported no changes. Validated OpenAPI contains both new endpoints; the original hero and general catalog APIs are unchanged.
- Frontend: 45 integration-focused tests passed before the final credential/replay refinements; the final focused set repeated the affected home/auth/admin cases with 33/33 passing. ESLint, typecheck, production build and the Impeccable UI scan (zero entries) passed. Build retained a non-blocking bundle-size warning.
- Independent review checked and rechecked credential omission, the ordering of delete/write locks, and requiring a fresh GET after a historical command response. Browser validation was unavailable because the native connection timed out; no browser end-to-end result is claimed.
