# Booklet product requirements

## Marketplace

Booklet is a second-hand book exchange. Buyers and sellers should see genuine negotiated book prices without a platform markup on the book itself. Sellers submit book details, photos, contact information, expected price and pickup PIN; the owner negotiates and approves listings. Buyers browse approved books and can order through COD or an online-payment request. Display the fixed ₹15 platform fee separately and calculate delivery as `max(₹10, ₹2 × ceil(road-distance-km))` from seller and buyer PIN estimates. Keep seller contact data, pickup PINs, and buyer delivery details out of public catalogue APIs.

Buyer and seller subscriptions are interest/waitlist offers until billing, prices and discounts are configured. Preserve the requested benefit descriptions without claiming paid entitlement activation. Keep Manus OAuth as the separate owner sign-in and preserve server-side owner authorization.

## Customer accounts and activity

Browsing remains public. Let customers sign in or register by verifying either an Indian mobile number or an email address with a one-time code, then collect a profile name for new accounts. Issue a separate seven-day HttpOnly, Secure, SameSite=None customer session; keep Manus OAuth owner access and server-side owner authorization separate. Require a signed-in customer to place orders or submit books. Marketplace order and seller-submission forms must continue to collect the mobile contact needed for exchange and delivery, including for email-only accounts. Link only new, authenticated records; do not retroactively match historic activity. Customers can view only their own history. The OAuth-protected owner dashboard can list registered customers and inspect their linked orders, fulfilled purchases, submissions and fulfilled sales. Disclose that verified account contact, profile name and exchange activity are stored for account support and visible to the owner.

## OTP provider and safeguards

Use MSG91's Flow SMS API for Indian mobile OTP delivery and its Email API for email OTP delivery. Generate six-digit codes on Booklet's server with a cryptographically secure random generator; ensure the code is not predictable. Enforce a five-minute expiry, store only a keyed HMAC digest, and compare digests in constant time. Normalize emails case-insensitively and key per-identity send/verification throttles by a keyed fingerprint; retain public request/IP throttles. Keep provider credentials server-side and do not expose OTPs, code digests, or keys to the browser or logs.

MSG91 must be configured for each channel before sending: SMS needs an account auth key, an approved Flow/template with the OTP variable, sender/DLT registration and any required credits; email needs an enabled email service, a verified sending domain, sender address and an approved template containing the `otp` variable. Booklet calls MSG91's SMS/email APIs but performs OTP verification locally using its own cryptographically generated code. Do not claim a channel is active until the MSG91 auth key and corresponding channel configuration are securely set and the provider account is ready. Do not purchase or top up credits without explicit user authorization.

## Owner-only activity audit

Record successful customer registration and sign-in/out, seller book submissions, buyer orders, membership interest, and owner changes to submission/order/payment/membership/settings records. Store only event type, timestamp, actor reference/type, affected record reference, and narrowly allowlisted status/method metadata; never copy OTPs, contact values, delivery addresses, PINs, message contents, or credentials into audit events. Expose the recent event stream only through server-side owner authorization in the Owner desk, refresh it automatically, and keep it out of customer history and all public APIs.

## Delivery and release constraints

Keep the feature in Preview/checkpoint state unless the user explicitly requests publication. Do not create test customer, order or listing rows in the shared database. Use isolated test databases for migration and integration tests; apply only additive migrations. Existing data must remain intact.
