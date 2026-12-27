# Attar Alii Store Audit and Delivery Plan

## Verified Project Audit

- **Stack:** Python 3.12, aiogram 3, aiohttp, plain HTML/CSS/JavaScript, SQLite. No frontend framework or separate API service is present.
- **Serving/authentication:** `bot/main.py` serves the Mini App and JSON API. Mini App write APIs validate Telegram Web App `initData` with HMAC and reject stale sessions. Admin API endpoints check the authenticated Telegram user against server-side admin membership.
- **Data and migrations:** `bot/order_store.py` creates and additively migrates SQLite tables at runtime. Orders already store customer, address, note, total, payment, status, coordinates, and assigned courier. Products store prices/sizes, gender, descriptions, images, availability, and creation timestamps.
- **Ordering:** The catalog, product detail, cart, checkout, pickup/delivery selection, saved Telegram profile, location capture, idempotency, Telegram payment, server-side order creation, and admin notification exist. Orders require an authenticated Telegram Mini App session.
- **Admin:** Telegram-authenticated Mini App panel supports product management, availability, popularity, user search, and reporting. Bot admin tools include orders and courier assignment/management.
- **Courier:** A protected Telegram courier role can claim assigned delivery orders and update statuses. There is no web courier portal, one-tap call action, or live courier-location API/view. Existing status transitions do not use the requested customer-facing wording consistently.
- **Languages:** Five UI locales (Uzbek Latin/Cyrillic, Russian, English, Chinese) persist in local storage. Product names/descriptions are single-language database values; bot messages and admin/courier UI are mostly Uzbek rather than localized.
- **Current page/components:** One storefront page contains a header, hero, set builder, gender filters/search, product grid/detail dialog, admin panel, cart, checkout, and footer. Contact/social navigation, a 60-day new-products section, order tracking, courier web UI, and chatbot are absent.
- **Responsive/design findings:** Existing CSS has overlapping/repeated token and component rules, only a mobile breakpoint at 560px and a broad desktop breakpoint at 760px, small touch targets in catalog actions, and no verified 360/390/768/1024/1440/1920 viewport run. Set artwork currently uses a cropped cover treatment; verify the source asset before changing its crop or claiming the requested product-set composition.
- **Catalog truth:** Product records do not currently provide fragrance notes, longevity, season, or occasion. Those details must remain omitted unless real data is supplied. The exact products that make up a fixed set are not defined; the existing set builder is dynamic.
- **Security/operations:** `.env` is ignored and `.env.example` exists. API authorization uses signed Telegram identity rather than browser cookies. Product image upload is type/signature/size checked. Render config points SQLite at `/tmp`, which is ephemeral across deploys. No explicit debug mode or cookie-based CSRF flow is present. `GROQ_API_KEY` and chatbot controls are absent.
- **Baseline:** `python -m pytest tests -q` passed: 100 tests, 7 subtests, 2 existing collection warnings. `unittest discover` is not configured for the current tests directory.

## Missing References and Truth TODOs

- The referenced files `Screenshot 2026-12-27 004443.png`, `Screenshot 2026-12-27 012957.png`, `Screenshot 2026-12-27 013307.png`, `Screenshot 2026-12-27 011055.png`, and `Pasted Image` were not found in the workspace or supplied project. Audit those areas from the live implementation and the written requirements.
- **TODO: business address and working hours.** Keep these visibly marked in this plan and do not display fabricated details.
- **TODO: product scent notes, longevity, season, occasion, and fixed set contents.** Show only data actually present in the catalog; do not make up product claims.
- **TODO: verified translations for product descriptions and any localized catalog fields.** The current product record stores one admin-entered name/description; do not machine-invent translations or perfume claims.
- Live courier tracking requires HTTPS and the courier's continuing browser location permission. It can stop when the browser is suspended, permission is revoked, connectivity is lost, or the order is delivered; show status as fallback and stop sharing at delivery.
- Groq requires an operator-supplied key and may incur usage charges depending on account/terms. Never call it from the browser; leave the feature unavailable until configured.

## Decisions

- Preserve the current stack, brand/logo, existing catalog and business rules; add schema/API fields only with additive migrations.
- Keep Telegram signed `initData` as the trust boundary for Mini App customer, courier, and admin operations; never accept a client-supplied role or customer/order identity as proof.
- Keep uncertain product facts absent, keep business contact facts as TODOs, and avoid adding unsupported storefront text.
- Use server-side dates for the 60-day new-products window. Keep old products in the catalog after they leave the New view.
- Treat the missing top button as already absent in current markup; do not add one.
- Use the existing fonts (Cormorant Garamond and Manrope), with verified Cyrillic/Latin coverage, and centralize visual decisions in CSS variables rather than changing the brand direction.

## Delivery Checklist

### Phase 1: Visual Fixes

- [x] Consolidate/complete design tokens and unify primary storefront control radii and touch sizing.
- [x] Fix responsive layout and set/product image aspect handling without distorting assets.
- [x] Ensure the dynamic set flow exposes its selected attars and details without inventing a fixed bundle.
- [x] Check 360, 390, 768, 1024, 1440, and 1920 CSS viewports for horizontal overflow, overlap, and clipping.
- [x] Run focused tests and commit the completed phase.

### Phase 2: Languages and Navigation

- [x] Add translated Home, New, and Contact navigation plus the supplied contact/social links.
- [x] Localize new navigation, contact, and New-section loading/empty/error UI in all supported locales; existing checkout copy remains localized.
- [x] Add a server-calculated 60-day New section while retaining products in the main catalog.
- [x] Leave address and working hours marked TODO; test API/UI and commit.

### Phase 3: Orders and Courier

- [x] Extend the existing protected courier role with a responsive Mini App view and server-authorized order assignment/status actions.
- [x] Include order/customer details, call/navigation links, and the requested status sequence and customer-language messages.
- [x] Add opt-in live courier location updates and customer-only order status/location reads; stop tracking on delivery and retain status fallback.
- [x] Cover role isolation, order ownership, transitions and additive schema with tests; commit.

### Phase 4: AI Chatbot (Groq)

- [x] Add server-only configurable Groq integration, `.env.example` settings, rate limiting, catalog-grounded responses, localized loading/error states, and Telegram fallback.
- [x] Do not make external calls or expose a key during local verification. Test missing-key behavior, request validation, throttling, and backend response handling; commit.

### Phase 5: Polish

- [ ] Add accessible seasonal effects respecting reduced motion, optimize image delivery where safe, and add SEO/Open Graph/favicon metadata.
- [ ] Review validation, keyboard/touch access, contrast, production debug settings, and deployment/data persistence limitations.
- [ ] Run all automated tests and the available mobile/desktop browser checks; fix findings, update this report, and commit.

## Final Verification Notes

- Phase 1 browser sweep passed at all six requested viewport widths with zero horizontal document overflow. Product actions measured 44px high, primary controls use an 8px radius, and the set banner image box matches the source image's 0.75 aspect ratio. The dynamic set-detail list was exercised with five selected products.
- Phase 1 automated suite: 100 passed, 7 subtests passed; two existing pytest collection warnings remain. Browser preview used mock API responses and did not connect to Telegram.
- Phase 2 API coverage proves only recent admin-created products appear in New, while expired and bundled-catalog products remain out of New and expired products stay in the catalog. Browser checks passed at five locales and all six target widths; navigation, supplied phone/social URLs, Contact anchor, and locale persistence were verified.
- Phase 2 automated suite: 101 passed, 7 subtests passed; the same two existing collection warnings remain. New section dates are filtered with SQLite server time, not the browser clock.
- Phase 3 adds an additive `courier_locations` table and signed role-protected customer, courier, and admin APIs. Tests cover signed auth, assignment, customer ownership, invalid coordinates, 90-second stale-location fallback, handoff-before-departure, no delivery completion before departure, location deletion at delivery, and localized Telegram notifications.
- Phase 3 browser fixtures verified customer order detail/handoff/map, courier phone and route links/status controls, admin courier assignment, no runtime exceptions, and zero horizontal overflow at all six target widths. Preview used signed-role fixture responses, not a live Telegram session.
- Live location requires HTTPS, the courier to grant browser location permission, a foreground-capable browser session, and network access. Mobile operating systems may suspend geolocation in the background; the customer then sees the last fresh point for up to 90 seconds and status thereafter. The map uses OpenStreetMap's public embed; coordinates are shared only after the courier selects departure.
- Phase 3 automated suite: 105 passed, 7 subtests passed; two existing collection warnings remain.
- Phase 4 uses the Groq chat-completions API from the server only, with the supported production model `openai/gpt-oss-20b` as the configurable default. The official model page listed $0.17/1M input and $0.36/1M output tokens at implementation time; the account/key must have access and billing enabled before use. No provider request was made.
- Phase 4 tests cover missing-key fallback, signed-user access, input length, model/cached catalog prompt contents, response rendering safety, and the five-requests-per-minute limit. Browser fixtures cover assistant reply, throttling, Telegram fallback, Escape, and six widths. A real Groq response remains unverified without the operator's key; the model prompt reduces but cannot eliminate hallucination risk.
- `.env` was already ignored by `.gitignore`; `.env.example` now documents `GROQ_API_KEY` and `GROQ_MODEL` without a secret.
- Phase 4 automated suite: 107 passed, 7 subtests passed; two existing collection warnings remain.
- [ ] Report completed changes, exact checks, any unverified behavior, outstanding TODOs, and environment/setup steps.