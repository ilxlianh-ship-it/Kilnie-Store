# KILNIE Storefront & Backend Deployment Guide

## 1. Supabase Database Setup
1. Open your Supabase project SQL Editor.
2. Execute the schema in `src/db/schema.sql`. This creates all normalized tables (`products`, `product_variants`, `product_costs`, `orders`, `order_items`, `payments`, `profiles`, `store_settings`, `contact_messages`, etc.) and enforces strict Row Level Security (RLS).
3. Copy your Project URL, `anon` public key, and `service_role` secret key from **Project Settings -> API**.

## 2. Environment Variables
Configure the following environment variables on your hosting provider (never commit secrets into Git):

- `APP_URL`: Public URL of your deployed KILNIE store (used for SasPay callbacks)
- `PRINTFUL_API_KEY`: Your Printful private token / API key
- `PRINTFUL_STORE_ID`: Optional Printful store ID (for multi-store accounts)
- `PRINTFUL_WEBHOOK_SECRET`: Webhook HMAC secret configured in Printful
- `SUPABASE_URL`: Your Supabase Project URL
- `SUPABASE_SERVICE_ROLE_KEY`: Server-side Supabase service role key (keep secret!)
- `VITE_SUPABASE_URL`: Public Supabase Project URL for client auth
- `VITE_SUPABASE_ANON_KEY`: Public Supabase anon key for client auth
- `ADMIN_PASSCODE`: Private passcode for `/admin` store management
- `SASPAY_API_KEY`: Live SasPay secret key
- `SASPAY_WEBHOOK_SECRET`: SasPay HMAC-SHA256 webhook signing secret
- `SASPAY_API_BASE_URL`: SasPay API endpoint base URL
- `RESEND_API_KEY`: Optional Resend API key for transactional emails
- `EMAIL_FROM`: Verified sender address (e.g. `KILNIE <orders@kilnie.com>`)

## 3. Build & Run (Full-Stack Node + Vite)
```bash
npm install
npm run build
npm start
```
The production build bundles the Vite client into `dist/` and the Express server into `dist/server.js`.

## 4. Cloudflare Pages / Vercel + Backend Hosting
- **Single-Host Deployment (Recommended):** Deploy the repository as a Node.js web service (e.g. Cloud Run, Render, Railway, or Fly.io) running `npm run build` and `npm start` on port `3000` (or `PORT`).
- **Split Deployment (Cloudflare Pages / Vercel Frontend + Node Backend):**
  - Frontend build command: `npx vite build`, output directory: `dist`.
  - Proxy `/api/*` requests from Cloudflare Pages Functions / Vercel `rewrites` to your deployed Express backend URL (`server.ts`).
- **Webhooks:** Register these HTTPS URLs in your provider dashboards:
  - SasPay Webhook: `https://<your-domain>/api/webhooks/saspay`
  - Printful Webhook: `https://<your-domain>/api/webhooks/printful`

## 5. First-Time Catalog Sync
1. Visit `/admin` directly (it is intentionally hidden from public navigation).
2. Authenticate using `ADMIN_PASSCODE` (or complete the one-time owner password setup).
3. Click **Sync Products from Printful**, set your retail prices, review descriptions/images, and toggle **Published on Storefront**.
