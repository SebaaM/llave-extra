# Public UX Corrections Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans. Track each task and report its RED/GREEN evidence. Do not commit, publish, or merge for this pass.

**Goal:** Resolve the four priority findings from the approved Impeccable critique while preserving Llave Extra’s identity.
**Architecture:** Keep all changes in the existing public React routes and scoped styles; reuse existing routing and in-memory QR intent. No API, storage, roles, credits, or catalog policy changes.
**Tech Stack:** React, TypeScript, CSS, Vitest.
**Spec:** The four priorities in the local Impeccable critique snapshot dated 2026-11-27, clarified by the user’s instruction to confirm before expanding scope.

## Tasks

- [x] **Access states and QR handoff.** In PublicPages, provide a recovery link instead of a reset form without a token, and a sign-in link instead of a form after success. In ReferencePage, give the logged-out action a real internal sign-in destination while retaining the existing in-memory QR intent. In ProductApp, distinguish consumption with a pending code from direct entry without one. Keep backend validation and existing authenticated handling intact. Add focused tests first for missing token, success, QR handoff, and no-code entry.
- [x] **Public store empty states.** In ShopPage, use the catalog’s real total to distinguish no published inventory from a filtered no-match state; offer Benefits in the first case and reset filters in the second. Add tests first for each transition.
- [x] **Public mobile hierarchy.** In HomePage, name the recommendation entry and offer a separate visit-validation entry linked to the existing routes; keep exploring benefits primary. In Layout and the existing CSS, compact the anonymous mobile header and the public account illustration/spacing without reducing keyboard access or touch targets; bring the home feature forward without replacing photography, desktop composition, or benefit modal. Add home link tests and verify the composition at 320, 390 and desktop, with a tablet-width spot check.
- [ ] **Integration verification.** Run focused Vitest and full frontend test, lint, type and build checks. Inspect representative live states in browser, run one Impeccable detector sweep on the changed UI, and only close the exact snapshot if the four priorities were verified.

## Non-goals

No unrelated critique observations, visual identity replacement, new scanner, checkout/canjes, API/persistence changes, dependencies, or external delivery.

## Verification results — 2026-11-28

- Focused Vitest run (public home, reset, QR and shop, plus ProfileSettings): 49/49 passed. The local Windows sandbox needed the Vite runner config loader for this check.
- Full frontend commands: proxy 1/1, audit-policy 24/24, lint, types and build passed. Each complete Vitest attempt reached 480/481: the first hit the existing scanner test timeout; the second hit the existing profile feedback assertion. Both passed in the focused rerun. The complete suite is not marked green. Vite also reported a non-blocking chunk-size warning.
- Anonymous local browser preview with fixtures: home at 320, 390, 768 and 1280 px without horizontal overflow; at 390 px the header was 115 px high and the featured action fit within 844 px. Escape returned focus from the benefit modal. Keyboard navigation from the home QR link to the recommendation screen and from its sign-in link to login focused the destination h1. Checked recovery without a token and the empty shop in the browser; no real credentials or emails were submitted.
- Impeccable engine 0.1.5, one manual scan on the changed TSX views: exit 0, zero entries. The original directory-target snapshot was already flagged closed by the helper and was kept as history; no new critique was written.
