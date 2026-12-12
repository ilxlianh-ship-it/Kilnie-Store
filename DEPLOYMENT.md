# KILNIE Storefront & Netlify Deployment Guide

## 1. Supabase Database Setup
1. Open your Supabase project SQL Editor.
2. Execute the schema in `src/db/schema.sql`. This creates all normalized tables (`products`, `product_variants`, `product_costs`, `orders`, `order_items`, `checkout_sessions`, `payments`, `processed_webhooks`, `profiles`, `shipping_addresses`, `wishlists`, `wishlist_items`, `store_settings`, `contact_messages`, `discount_codes`, plus the `avatars` Storage bucket and RLS policies).
3. Copy your Project URL (`https://<project-ref>.supabase.co`), `anon` public key, and `service_role` secret key from **Project Settings -> API**.
4. In **Supabase Auth -> URL Configuration**, set Site URL to `https://kilniestore.netlify.app` and add `https://kilniestore.netlify.app/**` to Redirect URLs so password recovery emails return cleanly.

## 2. Deployment Architecture (Netlify + Netlify Functions)
KILNIE is configured in `netlify.toml` as a full-stack Netlify application:
- **Frontend build command:** `npm run build:netlify` (`vite build`)
- **Publish directory:** `dist` (strictly client assets — zero backend secrets or `server.js`)
- **Serverless backend functions:** `netlify/functions/` (`node_bundler = "esbuild"`)
  - `netlify/functions/saspay-webhook.ts` -> `/api/webhooks/saspay` (`GET`, `HEAD`, `OPTIONS`, and HMAC-verified `POST`)
  - `netlify/functions/printful-webhook.ts` -> `/api/webhooks/printful` (`GET`, `HEAD`, `OPTIONS`, and HMAC-verified `POST`)
  - `netlify/functions/api.ts` -> all `/api/*` storefront, cart, checkout, payment verification, customer, and admin endpoints

## 3. Netlify Environment Variables
Configure these in **Netlify -> Site configuration -> Environment variables**:

**Server-only variables (Functions runtime — NEVER prefix with `VITE_`):**
- `APP_URL=https://kilniestore.netlify.app`
- `SASPAY_API_KEY` (`sk_test_...` for sandbox, `sk_live_...` for live)
- `SASPAY_WEBHOOK_SECRET` (webhook signing secret from SasPay dashboard)
- `SASPAY_ENVIRONMENT` (`sandbox` or `live`)
- `SASPAY_API_BASE_URL` (`https://sandbox-api.saspay.me/api/v1` or `https://api.saspay.me/api/v1`)
- `PRINTFUL_API_KEY`
- `PRINTFUL_STORE_ID` (recommended when using an account-level Printful token)
- `PRINTFUL_WEBHOOK_SECRET`
- `SUPABASE_URL` (`https://<project-ref>.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_PASSCODE`
- `ADMIN_SESSION_SECRET` (long random string, e.g. 64 hex characters)
- `RESEND_API_KEY`
- `EMAIL_FROM` (verified sender address in Resend, e.g. `KILNIE Atelier <concierge@yourdomain.com>`)

**Frontend public build variables:**
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Trigger a fresh **Clear cache and deploy site** in Netlify after saving environment variables so Vite rebuilds with `VITE_SUPABASE_*` and Functions receive updated secrets.

## 4. Webhook Registration
Register these exact HTTPS URLs in your provider dashboards:
- **SasPay Webhook URL:** `https://kilniestore.netlify.app/api/webhooks/saspay`
  - Events: `transaction.success`, `transaction.failed`, `transaction.cancelled`, `transaction.created`
  - Copy the SasPay webhook signing secret into `SASPAY_WEBHOOK_SECRET` on Netlify.
- **Printful Webhook URL:** `https://kilniestore.netlify.app/api/webhooks/printful`
  - Events: `package_shipped`, `order_updated`, `order_canceled`
  - Copy the Printful webhook secret into `PRINTFUL_WEBHOOK_SECRET` on Netlify.

## 5. Local Development
```bash
npm install
npm run dev
```

## 6. First-Time Store Setup
1. Visit `https://kilniestore.netlify.app/admin` directly (hidden from storefront navigation).
2. Sign in with `ADMIN_PASSCODE` (or initialize owner credentials on first launch).
3. Verify Printful, Supabase, SasPay, and Resend status badges in the dashboard.
4. Click **Sync Products from Printful**, set your retail prices, and toggle **Published on Storefront**.
