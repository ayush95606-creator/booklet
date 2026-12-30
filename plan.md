# Booklet implementation plan

## Product and implementation

Build Booklet as a responsive React storefront backed by the initialized Express/tRPC server and managed MySQL database. The managed server and database are enabled. Persist seller submissions, reviewed/negotiated listings, buyer orders, subscription interest, and public business settings. Use Drizzle schema and committed migrations, with database queries exposed through typed tRPC routers. Keep sample showcase cards separate from real inventory and label them as examples; checkout must only be offered for approved, available database listings.

Seller intake collects the seller's name, class, mobile number, expected price, pickup PIN code, and book photos, alongside helpful book metadata. Normalize large supported phone photos in the browser, upload them sequentially to managed project storage with visible progress and bounded request timeouts, and persist stable asset paths and form details. New submissions enter a pending-review state. A protected owner/OAuth review screen lets the business record a negotiated genuine price, publish or reject the submission, and set seller certification/priority. Seller phone, pickup PIN and private intake data stay out of public catalogue responses.

Buyers can browse and filter approved books, inspect detail pages and transparent fee breakdowns, enter their delivery PIN, and receive a distance-based delivery quote using the seller's private pickup PIN. Use Google's driving route through the provisioned Manus Maps proxy; compute the fee as `max(₹10, ₹2 × ceil(road-distance-km))`, label the route as a PIN-based estimate, persist the calculated fee and distance with the order, and recalculate server-side when creating an order. If Maps cannot return a route, explain the error and let the buyer retry rather than freezing or silently using a wrong fee. Keep the fixed ₹15 platform fee separate from the seller-agreed book price. Buyers can submit delivery details with either COD or online payment intent. The online choice must not imply a completed gateway transaction when no payment provider has been provisioned: create a pending-online order and clearly tell the buyer that Booklet will share a payment link; COD can be recorded as COD due. Keep the Booklet WhatsApp contact editable in owner settings and avoid inventing a real business number. Display “coming soon” where the number has not been set.

Provide buyer and seller membership offers with the requested benefit sets. Because subscription prices and a billing provider were not supplied, show the benefits and an announcement/waitlist call to action, persist interest, and do not claim that paid entitlements or recurring payments are live. Buyer subscriptions describe book videos, order discounts, savings on extra expenses, and early access. Seller subscriptions describe an authority-certified tick, faster-sale trust, and priority listing. Apply listing order by certification/priority and show early-access/discount affordances; unknown numeric discounts remain subject to business configuration.

The owner dashboard remains protected by Booklet's existing Manus OAuth role check. Add an obvious owner-desk path to the main navigation and visible dashboard shortcuts for seller submissions, buyer orders, and membership interest. Keep buyer and seller personal information in the admin-only lists.

Add two purposeful editorial photographs to the homepage in a compact feature section, supporting the existing hero instead of replacing it. Keep the layout airy on desktop and stacked cleanly on mobile; the photographs should help explain book condition and book handoff without crowding the catalogue or checkout.

## Customer phone accounts and activity

Use Brevo transactional SMS for India-focused phone registration and login. Brevo sends messages but does not verify OTPs, so Booklet generates six-digit codes with a cryptographically secure random source, enforces a five-minute expiry, and stores only a keyed HMAC digest in the OTP challenge row. Verify codes server-side with constant-time digest comparison; retain IP and keyed, HMAC-based per-mobile send/verification rate limits. Call Brevo's send endpoint only from the server using `BREVO_API_KEY` and an exact Brevo-registered India sender ID in `BREVO_SMS_SENDER`. Brevo's 300-per-day free allowance is email, not SMS; SMS uses separately purchased credits, so delivery remains unavailable until the owner configures the API key, registered sender ID and paid SMS credits.

Keep browsing public. Require a verified customer account to submit a seller listing or place a buyer order so those new activities can be attributed to that account. Keep customer accounts separate from Booklet's existing Manus OAuth `users` table and owner login. Issue a separate opaque, random customer session cookie with a seven-day expiry; store only its SHA-256 token hash in the database and set the cookie HttpOnly, Secure and SameSite=None for Preview. Provide logout and account-scoped order/listing history.

Add `customer_accounts`, `customer_sessions` and short-lived `customer_otp_challenges` tables, with nullable customer-account links on new orders and seller submissions. Keep every pre-existing order/submission unlinked rather than matching old, unverified phone numbers. Customers can see only their own history. Add a protected Manus-OAuth-owner customer directory and per-account activity details: total linked orders, completed purchases (fulfilled orders), seller submissions, and completed sales (fulfilled orders against books from that user's linked submissions). Keep all phone numbers and delivery details out of public catalogue responses. Tell users at registration that the verified phone, profile name, submitted books and order activity are stored for their account and visible to Booklet's owner to operate the exchange.

## Project structure

- `client/src/pages/` — storefront, sell form, book detail, membership offers, and owner review/settings pages.
- `client/src/components/` — reusable navigation, book cards, price/fee breakdown, forms, and dialogs.
- `client/src/lib/` — typed tRPC client and presentation helpers.
- `client/src/index.css` — global design tokens, responsive styles, and motion.
- `client/public/manus-routes.json` — declared public page routes, synchronized with Wouter routes.
- `client/public/` — durable Booklet brand mark plus two homepage editorial photo assets.
- `server/routers.ts` — public catalogue, submissions, route quotes, orders, membership requests and owner-only review/settings procedures.
- `server/delivery.ts` — PIN-based Google Maps driving-distance lookup, bounded in-memory cache, and ₹10/₹2-per-km fee calculation.
- `server/db.ts` and `drizzle/schema.ts` — durable queries and relational application schema; seller pickup PINs and order delivery quotes persist privately.
- `server/_core/index.ts` — health and safe photo-upload HTTP endpoint, plus supplied Express/tRPC serving.
- `drizzle/` — repeatable migration history for the added domain tables and pickup-PIN fields.

## Design

Three sampled style directions (tail probabilities): **near-campus pop editorial** (0.07), **quiet archival reading room** (0.04), and **paperback bazaar collage** (0.03). Choose **near-campus pop editorial**, guided by the requested NearBook inspiration. NearBook's public Google Play listing and screenshots are the reference for a bright blue/cyan/yellow/red marketplace energy; Booklet uses its own color balance and identity rather than copying its logo or interface. Reference: [NearBook on Google Play](https://play.google.com/store/apps/details?id=com.show.mybook&hl=en_US).

- **Design Movement:** Contemporary Indian campus-market editorial: rounded, friendly commerce surfaces with expressive editorial type, lively colour, and visible book/price details.
- **Core Principles:** Genuine seller-led prices; readable fee disclosure; approachable student-first navigation; real photos and clear availability.
- **Color Philosophy:** NearBook-inspired electric blue builds immediate energy and trust; warm coral and butter yellow add movement and approachability; soft paper and ink keep long catalogue scans comfortable. Brand colors: blue `#168FE5`, coral `#F26B50`, yellow `#FFC84A`, paper `#FFF9F0`, ink `#203244`.
- **Layout Paradigm:** A left-aligned editorial hero with a visual shelf on the right, a horizontal search/filter band, and offset content sections rather than a generic centered dashboard. Browse cards form responsive shelves; forms and fee summaries use clear side-by-side panels on desktop and stacked panels on mobile.
- **Signature Elements:** An open-book/page-corner Booklet mark; small coral “fair price” tabs; yellow page-edge highlights on book and membership cards.
- **Interaction Philosophy:** Every purchase decision shows the seller-agreed book price separately from the fixed ₹15 platform fee and the quoted distance-based delivery charge (minimum ₹10; ₹2 per road kilometre, rounded up). Seller actions explain review and negotiation before going live. Use short, reassuring labels and preserve entered form values when errors occur.
- **Animation:** Subtle 160–220 ms fade/slide on section entry, card hover lift of 2–3 px, and a restrained price-label shimmer once on load. Respect reduced-motion preferences; avoid continuous animation and animation that delays content.
- **Typography System:** Fraunces for short editorial headlines and DM Sans for body, controls, and prices, with system sans-serif fallbacks. Use compact display headlines, high-contrast price numerals, and 16 px minimum body text on mobile.
- **Brand Essence:** A fair-price second-hand book exchange for students and readers, where listings start from the seller's negotiated genuine value and every extra rupee is disclosed; **bright, fair, neighborly**.
- **Brand Voice:** Clear, warm, and specific, never pressure-led. Example lines: “Good books deserve a next chapter.” “The book price stays the seller's price. Fees are shown separately.”
- **Wordmark & Logo:** A two-page open-book glyph with one turned corner, paired with a distinctive lower-case `booklet` wordmark; set the project-logo metadata from a durable public logo asset.
- **Signature Brand Color:** Booklet electric blue `#168FE5`.

## Corrective update — November 4, 2026

- The existing mobile seller form accepts only selected image MIME types, caps each photo at 3 MB and waits on parallel photo uploads without progress. Keep the allowed formats clear, optimize supported large phone photos without cropping, upload in sequence with progress, enforce server-side byte/type limits and timeouts, convert malformed/non-JSON upload responses into clear retryable errors, and never clear seller details/photos when a request fails. Recent available production logs contained no photo-upload request, so no completed backend request was available to inspect; this fix improves the client path and reports failures instead of appearing stuck.
- Capture the seller's six-digit pickup PIN privately for distance estimation. A buyer enters a six-digit delivery PIN. Use the platform Maps proxy and Google driving route to estimate inter-PIN road distance and charge `max(₹10, ₹2 × ceil(km))`; show “approximate road distance” because postal PINs represent areas, not exact addresses. Calculate again on the server when an order is saved. Existing records must remain intact; make new pickup-PIN columns nullable at the schema level and prevent ordering legacy listings that lack a pickup PIN until the owner updates it.
- Add an `Owner desk` entry in main navigation and dashboard shortcuts to the seller-submission and buyer-order queues. Keep OAuth and database role checks authoritative.

- Add two generated homepage editorial images: one close-up of real used-book pages/condition, and one book handoff between readers. Use a single spacious feature section so the current hero and core shelf stay clean.

## Security hardening — November 15, 2026

- Keep Booklet's existing Manus OAuth, HttpOnly `SameSite=None; Secure` session cookie and server-side admin-role checks. Issue new application sessions with a seven-day expiry; leave the platform Preview bearer-token validation unchanged.
- Add bounded, best-effort in-process throttles for public upload, general tRPC traffic, order, seller-submission, membership and Maps-quote requests. Key these only from the direct Express peer address until the platform documents a trusted per-visitor proxy header; never trust an arbitrary client-supplied `X-Forwarded-For`. Enforce cross-instance, true rolling-window mobile caps with a per-fingerprint MySQL row locked inside a transaction, store only HMAC fingerprints and attempt timestamps in the limiter table, expire idle counter rows after seven days, and never return fingerprints through application APIs. Keep bounded identity eviction constant-time so high-cardinality traffic cannot turn the limiter itself into a CPU hotspot.
- Limit JSON request bodies to 8 MiB (sufficient for the existing 5 MiB base64 photo cap), disable compressed request-body inflation, restrict URL-encoded body size/parameters, and set bounded HTTP header/body timeouts. Preserve all current browser photo/order flows.
- Add a narrow enforced CSP for `object-src`, `base-uri`, `form-action` and `frame-ancestors`, allowing only Booklet itself and Manus Preview/Dashboard origins. Do not add `X-Frame-Options` that breaks cross-site Preview, and do not impose a `script-src` until the platform-injected CDN/config sources are verified. Add `Referrer-Policy` and `Permissions-Policy`; retain platform-managed HSTS.
- Add an additive, nullable `holdExpiresAt` for order reservations. Hold an unconfirmed order for 30 minutes, surface this to the buyer, and release an expired unconfirmed listing when catalog/order routes are next used. Confirmed orders remain reserved until the owner fulfils or cancels them. Use conditional database predicates for owner confirmation and manual online-payment verification so neither can race with an expired or cancelled hold. Existing orders remain unchanged.
- Move dependency declarations and lockfile resolutions onto audited patched compatible releases and run the existing TypeScript, unit-test and production-build checks. Preserve the project's pnpm build-script policy. The full production-plus-development `pnpm audit` reported zero advisories on 2026-11-19. The patched toolchain is pnpm 10.34.5, Vitest 4.1.12, Vite 7.3.8 and Drizzle Kit 0.31.11, with additional targeted transitive overrides in `pnpm-workspace.yaml`; package advisory data came from the configured registry's `pnpm audit` and package metadata from `pnpm view`.

### Security implementation locations

- `server/_core/rateLimit.ts` — bounded request-window counter shared by Express upload and selected public tRPC procedures; direct peer only, with rate-limit response metadata.
- `server/_core/index.ts` and `server/_core/trpc.ts` — response hardening, body/time limits and limiter placement before expensive photo parsing.
- `server/abuseProtection.ts` and `server/routers.ts` — keyed mobile fingerprints, serialized rolling-window quotas and expiring order holds.
- `drizzle/schema.ts` plus committed additive migrations — non-public audit fingerprints, per-mobile atomic counters, and nullable hold-expiry column.
- `server/_core/oauth.ts` / `server/_core/sdk.ts` — shortened new first-party session expiry.
- `package.json` / `pnpm-lock.yaml` — audited compatible security updates; no new billed service is enabled.

Use only code-level/unit validation for security controls; do not create test listings, uploads, orders or customer rows in Booklet's shared production database. The in-process address throttle is deliberately a best-effort app-layer barrier, not a distributed WAF; stronger edge-level limits require verified client-IP forwarding or a separately approved shared limiter.

## Constraints

No user WhatsApp number, online payment gateway credentials, membership prices or discount percentages were provided. Keep contact editable, display a setup state rather than a fabricated number, and keep online-payment orders pending until a real payment provider/link is configured. Keep subscription enrollment as a persisted interest request until plans and billing are configured. Do not publish or enable automatic publication without authorization.
