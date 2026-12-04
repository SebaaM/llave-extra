# Public Network Modal and Simpler Journey Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development. Report focused RED/GREEN and do not commit, push, or merge.

**Goal:** Open a business preview in a modal from the public network and make the shared How it works guidance easy to scan.
**Architecture:** Keep the current network and public benefit payload, isolate private inline previews, and reuse established native dialog behavior and visual tokens. Replace the shared tabbed journey with a semantic ordered list.
**Tech Stack:** React, TypeScript, CSS, Vitest.
**Spec:** User request to open a modal for businesses in the network and simplify How it works, preserving the current identity and public/private boundaries.

## Tasks

- [x] **Public provider modal.** Open from either public network layout, name the dialog by business, show the existing public photo/category/benefit and link to its full conditions. Support Close/Escape, backdrop dismissal, and focus restoration including the responsive layout switch. Keep authorization, current public-only data, pause behavior, and the private inline folder preview unchanged. Cover desktop network, mobile list, and private regression with focused tests.
- [x] **Shared journey simplification.** Replace four toggles, the switched panel and the pair of explanatory cards with three always-visible steps. Keep the public exploration and optional referral, the verified-account QR/PIN, single visitation/credit per business, and the existing no-canje notice/link. Preserve the home anchor, semantic numbering, catalog reuse, and the separate passport section.
- [x] **Integration verification.** Run focused Vitest, lint, typecheck, build and one Impeccable detector sweep. Exercise the real preview with keyboard and at representative widths. No API, persistence, private authorization, or unrelated redesign.

## Verification results — 2026-11-28

- Vitest with Vite runner config loader: 7 files and 76 tests passed (public network and private regression, shared journey, home, catalog, and benefit modal). New regression checks failed before each fix, then passed, including focus on revalidation and rotation staying paused while focus is in the network.
- ESLint, typecheck and Vite production build passed. Build reports a non-blocking bundle size warning. Impeccable engine 0.1.5 reported zero entries for the three changed TSX files.
- Local browser with synthetic data: modal opened via keyboard at 1280 px and by clicking the mobile list at 390 px. Escape and the close button returned focus to the business. At 320 px after resizing with the modal open, focus returned to the mobile list button without horizontal overflow; the modal link opened the real benefit detail route. Home and public catalog both displayed three steps, and the home anchor still worked.
- Independent review approved the targeted corrections; no API, permissions, catalog eligibility, or private-folder preview changes.
