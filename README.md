# Ronaq Digital (Server Version)

Digital services store with a database-backed service list and a server-side
admin panel. Built from the live static store (14 services, luxury navy/gold
design). **No prices are shown on the store** — details and price are
confirmed on WhatsApp only. **No Cash on Delivery** on digital services —
advance JazzCash / Easypaisa, and the payment number is shared on WhatsApp.

## What it is

- **Public storefront** (`index.html` + `public/js/store.js`): category chips,
  search, 14 service cards (icon, Urdu description, "what's included",
  "best for", WhatsApp order button), My List drawer (stored on the
  customer's own phone until they copy the summary and send it on WhatsApp),
  How it works, Payment, Track order, Reviews, Our Two Stores, FAQ, Contact.
- **Admin panel** (`/admin`): email + password login, optional 2FA (TOTP) with
  a "Skip for now" button. Services tab: add / edit / delete services.
  Settings tab: JazzCash / Easypaisa payment instructions shown at checkout.
- **WhatsApp button toggle**: every service add/edit form has a
  "WhatsApp button — Yes / No" option (default Yes). When No, the service
  shows no WhatsApp order button on the public store.

## Files

- `app.js` — Express app: public services/settings APIs, admin auth, services
  CRUD, settings API. No password, email or secret is ever sent to the
  browser.
- `server.js` — entry point. Awaits `ensureAdminFromEnv()` before listening.
- `db/seed.js` — inserts the 14 live services (upsert by name, safe to re-run).
- `db/schema.sql` — copy of the base Supabase schema (`~/workspace/your_files/schema.txt`).
- `index.html`, `admin.html`, `public/css/style.css`, `public/js/store.js`,
  `public/js/admin.js`, `public/images/logo.png`
- `render.yaml` — Render service (free plan). The admin login is created on
  first startup from ADMIN_EMAIL + ADMIN_PASSWORD. `sync: false` means the
  values are set by hand in the Render dashboard — they are NEVER in this file.
- `.env.example` — environment settings with placeholders only.

## Shared database

Ronaq Digital shares **one Supabase project ("ronaq-stores")** with Ronaq
Deals. The `services` table (and the `whatsapp_enabled` column) come from
`migrations/002-whatsapp-and-services.sql` at the repo root — run the base
schema first, then migration 002. The admin login (`admin_users`) is shared:
the same email + password logs into both stores' admin panels.

## Setup

1. Create the Supabase project "ronaq-stores" (free tier) and run the base
   schema, then `migrations/002-whatsapp-and-services.sql`.
2. `npm install`
3. Set environment variables (see `../DEPLOY-README.md`): `DATABASE_URL`,
   `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
4. `npm run seed` (inserts the 14 services if the table is empty) — or, on
   Vercel (no shell), log in to `/admin` → **Settings** tab → **Seed data**
   button after creating the admin account with the setup form.
5. `npm start` — the server creates the admin account from the env vars on
   first startup (only when no admin exists yet), then listens on `$PORT`.

## Honest notes

- The login email is the admin login name. It is stored in `admin_users` and
  is **never shown on any page** — there is no hardcoded email anywhere in the
  code (the app's `totp_setup_required` flag and TOTP secret name use the
  fixed string "Ronaq Digital Admin", never the email).
- The "My List" feature is a **localStorage list on the customer's phone** —
  it only reaches the store when the customer copies the summary and sends it
  on WhatsApp. There is no order database for services.
- **There is NO "forgot password" button** — the admin password can only be
  changed by someone with Supabase access (SQL Editor: delete the
  `admin_users` row, then re-create the admin from the env vars / setup page,
  or hash a new bcrypt password directly).
- WhatsApp order links are plain `https://wa.me/923372856143` — no prefilled
  text, no order data in the link. The order summary travels by the
  customer copying and pasting it in WhatsApp.
- Review counts are not stored: reviews are only ever added when a customer
  sends a real review on WhatsApp — this app never invents reviews.
