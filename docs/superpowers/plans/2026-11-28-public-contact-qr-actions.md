# Public Contact and Guest QR Actions Plan

> **For agentic workers:** Follow the existing React layout and test first. No commit, push, or merge.

**Goal:** Make contact easy to find and offer a mobile QR entry before sign-in.
**Architecture:** Keep contact links and fixed actions in the product shell; use a native guest-only dialog and the existing in-app routes. Use the existing configured WhatsApp URL, not a fallback number.
**Spec:** A visible Contact button, a floating WhatsApp icon, and a floating mobile QR control that invites guests to register.

- [x] Put the Contact link in the footer as a distinct button; make adjacent links wrap and space correctly.
- [x] Show the configured WhatsApp shortcut on desktop and mobile, including the contact page; stack it with the guest QR action and leave space above the signed-in bottom navigation.
- [x] Show the guest QR shortcut on mobile, with a registration-first dialog, an existing-account path, dismissal and focus handling. Do not mount the camera or change auth/QR server behavior. Keep the existing signed-in scanner.
- [x] Verify focused shell and navigation tests, lint, types, production build, Impeccable scan and representative browser states.

## Verification — 2026-11-28

- Focused Vitest: 70/70 across Layout, ContactPage, ClientNavigation and ProductApp. The footer styling and missing guest action assertions failed before the changes.
- ESLint, TypeScript, Vite build and Impeccable 0.1.5 passed. The detector returned no entries for the changed TSX files. The build retained its non-blocking chunk-size warning.
- Local browser: temporary synthetic WhatsApp settings confirmed a 54 px icon on desktop and both 54 px controls stacked at 390 px, including Contact. QR opened before any camera, Escape restored focus, and registration focused its heading at 320 px. Resizing to desktop closed the prompt and hid only QR. Footer Contact navigated to its real route. The synthetic server was stopped; the original preview has no configured WhatsApp destination and was not changed.
