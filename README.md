# Booklet — Books, passed on

React / Express / tRPC / Drizzle starter, adapted from the Sandbox web-db-user template.

- `pnpm dev`: development server; honors `PORT` (default 3000).
- `pnpm build` / `pnpm start`: build and serve `dist/index.js` and `dist/public/`.
- `pnpm db:migrate`: apply checked-in migrations. `pnpm db:push`: generate and apply new schema changes.
- `pnpm check` / `pnpm test`: types and application tests.

Start with the Webdev skill's default-template guide. Platform login, storage, payments and service contracts live in its shared references; read the relevant capability before extending its helper.

`server/_core/publicConfig.ts` exposes only named public runtime values. Private keys stay server-side. The platform serves managed `/manus-storage/` assets; the application does not register a second proxy.

Platform configuration is readable and editable through `webdev.config`. Default settings are initial values, not enforced constraints. The agent may modify the files, commands and configuration or follow the flexible guide for another stack.


## Customer authentication

The `/account` page uses Booklet's own customer OTP authentication (separate from the owner/admin Manus OAuth session).

- Customers can sign in or register with an Indian mobile number or an email address.
- OTPs are generated with Node's cryptographic random source, stored as keyed hashes, expire after five minutes, and are rate-limited.
- Successful verification creates a server-side customer session. Only a SHA-256 hash of the session token is stored in the database; the browser receives an HTTP-only secure cookie.
- Customer order and seller-submission history is scoped to the authenticated customer account.
- Owner/admin access remains a separate role-protected authentication flow.

### Required environment configuration

Set these values in the server deployment environment (never in client-side code or a committed `.env` file):

| Variable | Purpose |
| --- | --- |
| `MANUS_JWT_SECRET` | Server secret used to fingerprint identities and hash OTPs |
| `DATABASE_URL` | MySQL connection string |
| `MSG91_AUTH_KEY` | MSG91 server API key |
| `MSG91_SMS_TEMPLATE_ID` | Approved MSG91 SMS Flow template ID |
| `MSG91_EMAIL_TEMPLATE_ID` | MSG91 email template ID |
| `MSG91_EMAIL_DOMAIN` | Verified sending domain configured with MSG91 |
| `MSG91_EMAIL_SENDER` | Sender email on the verified domain |
| `MSG91_EMAIL_SENDER_NAME` | Display name for verification emails |

Real OTP delivery will not work until the MSG91 account, templates, domain and sender are configured. Do not add development OTP bypasses or expose provider credentials to the browser.

### Database and verification

1. Apply all checked-in migrations with `pnpm db:migrate` in the deployment environment.
2. Run `pnpm check` and `pnpm test`.
3. Run `pnpm build`.
4. Configure the environment variables above, then test both mobile and email OTP delivery using real provider credentials.
5. Verify sign-in, new-account registration, sign-out, expired/incorrect OTP handling, and customer-specific order/submission history.

The customer authentication database changes are in migrations `0005` through `0008`. Applying migrations requires a configured MySQL database; it is not performed by the frontend build.
