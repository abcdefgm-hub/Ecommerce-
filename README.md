# Sora & Loom India

Fine jewellery and tailored ready-to-wear storefront for India (`₹` INR) with zero-login checkout, Indian payment options (COD, Card, UPI / NetBanking / Wallets), 6-digit PIN code verification, WhatsApp order confirmation & live courier tracking, Shopify Admin order sync, and automatic Google-authenticated Admin Mode.

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in the integrations you want to activate (leave blank to run in sandbox/preview mode):
   - **Indian Payments**: `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` or `CASHFREE_APP_ID` / `CASHFREE_SECRET_KEY`
   - **WhatsApp Business**: `ADMIN_WHATSAPP_NUMBER` + Meta Cloud API (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`) or Twilio (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`)
   - **Shopify Store Sync**: `SHOPIFY_STORE_DOMAIN` (e.g. `your-store.myshopify.com`), `SHOPIFY_ADMIN_ACCESS_TOKEN`, `SHOPIFY_API_VERSION`, `SHOPIFY_WEBHOOK_SECRET`
   - **Admin Gmail**: `ADMIN_EMAIL` (defaults to `mohanmohanabcdefgm@gmail.com`)
3. Run development server (Express + Vite on port `3000`):
   ```bash
   npm run dev
   ```
4. Build & run production bundle (already pre-built in `dist/`):
   ```bash
   npm run build
   npm start
   ```

## Included Files

- `src/` — React + TypeScript storefront, catalog configurator, checkout drawer, customer WhatsApp tracking section, and admin console
- `server.ts` — Express API server (INR pricing verification, PIN code check, payment intents, WhatsApp dispatch/webhook, Shopify sync/webhook, Google ID token admin verification)
- `dist/` — Compiled production frontend bundle
- `public/` — Self-hosted fonts and favicon
- `firestore.rules`, `firebase-blueprint.json`, `firebase-applet-config.json` — Firebase configuration and security rules
- `.env.example` — Environment variable template
