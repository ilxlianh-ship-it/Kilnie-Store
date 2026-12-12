# KILNIE Storefront & Vercel Deployment Guide

## 1. Supabase Database Setup
1. Open your Supabase project SQL Editor.
2. Ensure `src/db/schema.sql` has been executed (this defines all tables, RLS policies, and the `avatars` Storage bucket).
3. Copy your Project URL (`https://<project-ref>.supabase.co`), `anon` public key, and `service_role` secret key from **Project Settings -> API**.
4. In **Supabase Auth -> URL Configuration**, update:
   - **Site URL:** `https://kilnie-store.vercel.app` (for example, `https://kilniestore.vercel.app`)
   - **Redirect URLs:** add `https://kilnie-store.vercel.app/**` (keep your Netlify URL temporarily during cutover if needed)

## 2. Vercel Deployment Architecture
KILNIE is configured in `vercel.json` as a Vite frontend + Vercel Serverless Functions application:
- **Build Command:** `npm run build:vercel` (`vite build && npm run build:vercel-api`)
- **Output Directory:** `dist`
- **Framework Preset:** `Vite`
- **Serverless Functions:** `api/` (Node 20 ESM Web Standard `fetch` handlers)
  - `api/webhooks/printful.mjs` -> `/api/webhooks/printful` (`GET`, `HEAD`, `OPTIONS`, and signature-verified `POST` handling `product_synced`, `product_updated`, `product_deleted`, and order fulfillment events)
  - `api/webhooks/saspay.mjs` -> `/api/webhooks/saspay` (`GET`, `HEAD`, `OPTIONS`, and HMAC-verified `POST`)
  - `api/index.mjs` -> all `/api/*` storefront, catalog, cart, checkout, payment verification, customer, and `/admin` management endpoints
  - `api/_kilnieApi.mjs` -> bundled shared server core (`esbuild` output from `src/server/kilnieApi.ts`)

## 3. Vercel Environment Variables
Add all variables below in **Vercel -> Project Settings -> Environment Variables** (Production & Preview):

**Server-only variables (NEVER prefix with `VITE_`):**
- `APP_URL` (`https://kilnie-store.vercel.app`, e.g. `https://kilniestore.vercel.app`)
- `PRINTFUL_API_KEY`
- `PRINTFUL_STORE_ID`
- `PRINTFUL_WEBHOOK_SECRET` (optional if Printful v1 webhooks do not send HMAC signatures, set if configured)
- `SUPABASE_URL` (`https://<project-ref>.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY`
- `SASPAY_API_KEY` (`sk_test_...` or `sk_live_...`)
- `SASPAY_API_BASE_URL` (`https://sandbox-api.saspay.me/api/v1` or `https://api.saspay.me/api/v1`)
- `SASPAY_WEBHOOK_SECRET`
- `SASPAY_ENVIRONMENT` (`sandbox` or `live`)
- `RESEND_API_KEY`
- `EMAIL_FROM`
- `ADMIN_PASSCODE`
- `ADMIN_SESSION_SECRET`

**Frontend public build variables:**
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Redeploy after saving environment variables so Vite embeds `VITE_SUPABASE_*` and Serverless Functions receive updated secrets.

## 4. Webhook Registration on Vercel
Once your Vercel deployment is live:
- **Printful Webhook URL:** `https://kilnie-store.vercel.app/api/webhooks/printful`
  - Open `https://kilnie-store.vercel.app/admin`, sign in, and click **Register Webhook** (or register `product_synced`, `product_updated`, `product_deleted`, `package_shipped`, `order_created`, `order_canceled`, `order_failed` in Printful).
- **SasPay Webhook URL:** `https://kilnie-store.vercel.app/api/webhooks/saspay`
  - Events: `transaction.success`, `transaction.failed`, `transaction.cancelled`, `transaction.created`.
  - Save the signing secret into `SASPAY_WEBHOOK_SECRET` on Vercel and redeploy.

## 5. Post-Cutover Cleanup (After Testing)
Netlify configuration (`netlify.toml`, `netlify/functions/`, `@netlify/functions`, and `build:netlify`) is intentionally preserved until you have verified all endpoints on Vercel. Once verified, you may safely remove `netlify.toml`, `netlify/`, `@netlify/functions`, and `build:netlify`.
