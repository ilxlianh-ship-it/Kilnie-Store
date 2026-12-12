# KILNIE Storefront & Cloudflare Worker Deployment Guide

## 1. Supabase Database Setup
1. Open your Supabase project SQL Editor.
2. Execute the schema in `src/db/schema.sql`. This creates all normalized tables (`products`, `product_variants`, `product_costs`, `orders`, `order_items`, `checkout_sessions`, `payments`, `processed_webhooks`, `profiles`, `store_settings`, `contact_messages`, etc.) and enforces strict Row Level Security (RLS).
3. Copy your Project URL (`https://<project-ref>.supabase.co`), `anon` public key, and `service_role` secret key from **Project Settings -> API**.

## 2. Deployment Architecture (Cloudflare Workers)
KILNIE is configured as a **full-stack Cloudflare Worker (`kilnie-store`)** in `wrangler.jsonc`:
- **Worker entrypoint:** `./worker/index.ts` (handles all `/api/*` endpoints using Web-Standard APIs and `env` bindings)
- **Static & SPA frontend:** `./dist` served via the `ASSETS` binding with `not_found_handling: "single-page-application"`
- **API routing:** `run_worker_first: ["/api/*"]` executes the Worker before static assets for every API request

## 3. Configure Server Secrets (Never Prefix Secrets with `VITE_` or `NEXT_PUBLIC_`)
Because `kilnie-store` now deploys with an executable Worker script (`./worker/index.ts`), Cloudflare accepts encrypted runtime secrets and environment variables bound to `env`.

Set each required secret on the `kilnie-store` Worker:

```bash
npx wrangler secret put SASPAY_API_KEY
npx wrangler secret put SASPAY_WEBHOOK_SECRET
npx wrangler secret put SASPAY_API_BASE_URL
npx wrangler secret put SASPAY_ENVIRONMENT
npx wrangler secret put PRINTFUL_API_KEY
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
```

Recommended optional secrets/variables:

```bash
npx wrangler secret put APP_URL
npx wrangler secret put ADMIN_PASSCODE
npx wrangler secret put ADMIN_SESSION_SECRET
npx wrangler secret put PRINTFUL_STORE_ID
npx wrangler secret put PRINTFUL_WEBHOOK_SECRET
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put EMAIL_FROM
```

Note on client-side public Supabase auth keys (`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`): set these at frontend build time (for example in `.env.production` or CI build env) — never place private keys (`SASPAY_*`, `PRINTFUL_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_*`) in `VITE_` variables.

## 4. Build & Deploy to Cloudflare Workers
```bash
npx vite build
npx wrangler deploy
```

## 5. Local Development & Node.js Preview
```bash
npm install
npm run dev
```
For standalone Node.js hosting:
```bash
npm run build
npm start
```

## 6. Webhooks Registration
Register these HTTPS URLs in your provider dashboards:
- **SasPay Webhook:** `https://kilnie-store.ilx-lianh.workers.dev/api/webhooks/saspay` (subscribe to `transaction.success`, `transaction.failed`, `transaction.cancelled`, `transaction.created`)
- **Printful Webhook:** `https://kilnie-store.ilx-lianh.workers.dev/api/webhooks/printful`

## 7. First-Time Catalog Sync
1. Visit `/admin` directly (intentionally hidden from public navigation).
2. Authenticate using `ADMIN_PASSCODE` (or complete the one-time owner password setup).
3. Click **Sync Products from Printful**, set your retail prices, review descriptions/images, and toggle **Published on Storefront**.
