# Booklet architecture

Booklet is a responsive React/TypeScript storefront backed by Express, tRPC, Drizzle ORM and the managed MySQL database. Manus OAuth and server-side admin authorization remain the only owner-access path; customer accounts use a separate, opaque, seven-day cookie session.

Customers authenticate by selecting mobile or email, requesting a six-digit OTP, verifying it, and then creating a profile when needed. The server generates codes with Node's cryptographic random source, stores an HMAC-SHA256 digest keyed by the application secret, compares digests in constant time, expires requests after five minutes, and throttles sends and attempts by keyed identity fingerprint. MSG91's Flow SMS API and Email API deliver Booklet's own generated codes using configured templates; Booklet verifies codes locally.

Successful customer and marketplace actions plus owner state changes write structured rows to an additive `activity_events` table. The owner-only `owner.activityLog` procedure joins only display names for authorized owner context and returns the newest 100 events; the Owner desk refreshes that view every ten seconds. Event payloads exclude direct contact information, addresses, OTPs and credentials.

Customer accounts have one unique verified login identity: a mobile number or an email address. Email identities are normalized to lowercase. Existing phone-account rows remain intact through additive migrations. Order and seller-submission forms continue to capture a mobile contact number even when the account login is email-based. The owner-only directory may display verified identity details and linked activity; customer history remains session-scoped, and public catalog APIs do not expose private contact information.

Development, preview and production use the same managed database. Test schema migrations in the isolated MySQL environment, do not create test marketplace records in the shared database, and keep publication explicitly separate from implementation and checkpointing.
