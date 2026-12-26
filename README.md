# Carrier Outreach CRM (lead-board)

Outreach CRM for truck dispatchers: find carriers from FMCSA census data, run call/email sequences, track follow-ups, send load offers and agreements via public links. Next.js 16, Prisma 6 + Neon, Tailwind v4.

## Storage split
- **Database (Neon)**: `Lead` and `Activity` (shared across reps), the fetch `Quota`, and `UserSettings` (each user's profile, days off and mail settings).
- **Browser localStorage** (keys prefixed `dd:`): preferences, sequences, templates, chatter, history, saved filters, columns, load offers, agreement, follow-ups done, lanes, recent imports, email log.
- To share sequences/templates with a teammate: Settings -> Data -> Export JSON (partial), then they use Settings -> Data -> Import JSON.

## Setup
1. Create a Neon project; copy the pooled URL to `DATABASE_URL` and the direct URL to `DIRECT_URL`.
2. Copy `.env.example` to `.env` and fill it in.
3. `npm install`, then `npx prisma migrate deploy` (use `npx prisma migrate dev` locally to create migrations).
4. `npm run dev`.

## Environment variables
| Name | Purpose |
|---|---|
| DATABASE_URL / DIRECT_URL | Neon pooled / direct connection strings |
| NEON_AUTH_BASE_URL, NEON_AUTH_COOKIE_SECRET | Neon Auth (Managed Better Auth): branch Auth URL from the Neon Console, and a 32+ char secret (`openssl rand -base64 32`). Users sign up at /auth/sign-up. Auth tables live in Neon's own `neon_auth` schema; your `public` schema still has only Lead + Activity. Add your site origin under Auth → Trusted domains. |
| SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM | Optional. Only for server-sent mail (follow-up reminders, offer replies). Your own sending account is set in Settings -> Mail |
| NOTIFY_EMAIL | Receives offer responses, signed agreements, follow-up digests |
| FMCSA_WEBKEY | Optional QCMobile key (allowedToOperate lookups) |
| SOCRATA_APP_TOKEN | Optional, raises census rate limits |
| EIA_API_KEY | Optional, diesel prices on Market page |
| CRON_SECRET | Bearer secret for `/api/cron/followups` |
| APP_URL | Public base URL (links in emails) |

## Deploy on Vercel
Import the repo, set the env vars above, deploy. `vercel.json` registers a cron hitting `/api/cron/followups` every 10 minutes. Vercel sends `Authorization: Bearer <CRON_SECRET>` automatically when the `CRON_SECRET` env var is set; the route returns 401 without that header. Run `npx prisma migrate deploy` against Neon before the first deploy.

## Hostinger SMTP
In Settings -> Mail enter host `smtp.hostinger.com`, port `465`, username = full mailbox address, password = mailbox password, then click Test connection. These are saved to your account, with the password encrypted. Add SPF/DKIM/DMARC records and warm up gradually (10 -> 100 emails/day).

## Install as app (PWA)
Open the site in Chrome/Edge and choose Install, or on iOS Safari use Share -> Add to Home Screen. The manifest is `public/manifest.webmanifest`.
