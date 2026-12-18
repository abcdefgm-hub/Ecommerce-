# Sora & Loom India

Premium jewellery and tailored clothing storefront for India (INR), deployed on Cloudflare Workers with Cloudflare D1 order storage, product photography, Google-authenticated admin access, PIN validation, and customer order tracking.

## Production capability status

- **Checkout:** Card, UPI, NetBanking, and wallets are available in clearly labelled demo mode when `PAYMENTS_DEMO_MODE=true`. Demo orders are marked unpaid, never collect card/UPI credentials, and are excluded from live Shopify and WhatsApp dispatch. COD remains a real order flow. This is not a live payment gateway: connect and verify Razorpay/Cashfree/another provider before accepting online money.
- **Payment launch checklist:** Before live online checkout, set `PAYMENTS_DEMO_MODE=false`, configure the selected gateway's server credentials, create payment orders server-side, verify signatures/webhooks, and only then mark an order paid.
- **WhatsApp:** Outbound Meta Cloud API and Twilio sending are supported when credentials are configured. Without credentials, messages are preview-only and are not delivered. Customer replies are accepted only from authenticated provider webhooks.
- **WhatsApp customer links:** The customer's prefilled reply link must point to the store's WhatsApp number. Configure `ADMIN_WHATSAPP_NUMBER` in E.164 format (for example, `+91...`).
- **Meta WhatsApp webhook:** Configure `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, and `ADMIN_WHATSAPP_NUMBER`. Set the Meta callback URL to `https://<your-domain>/api/whatsapp/webhook`, subscribe to message events, and complete Meta's verification handshake.
- **Twilio WhatsApp webhook:** Configure `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, and `ADMIN_WHATSAPP_NUMBER`. Set the inbound webhook URL to `https://<your-domain>/api/whatsapp/webhook`.
- **Shopify:** Optional order sync requires `SHOPIFY_STORE_DOMAIN`, `SHOPIFY_ADMIN_ACCESS_TOKEN`, and a dedicated `SHOPIFY_WEBHOOK_SECRET`. The webhook rejects requests unless the raw-body signature validates.
- **Firebase:** Set `FIREBASE_API_KEY` and a strong random `SESSION_SECRET` as Cloudflare Worker secrets, restrict the Firebase key by HTTP referrer and allowed APIs in Google Cloud, and verify Firebase Authentication authorized domains and Firestore rules.
- **Admin:** Set `ADMIN_EMAIL` to the client's verified Google account email and verify that account can sign in.

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and set only the integrations you have actually configured. For Cloudflare production, create the values as Worker secrets rather than committing them to source.
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Type-check and build:
   ```bash
   npm run lint
   npm run build
   ```
5. Deploy with Wrangler:
   ```bash
   npm run deploy:cloudflare
   ```

## Production smoke checks

- `GET /api/health` must return `200`, `ok: true`, and `storage: cloudflare-d1`.
- `GET /api/config/integrations` reports which optional services are actually configured. Do not interpret `sandbox_preview` as a delivered WhatsApp message.
- Complete a low-value COD test order only after the client has approved a production test. Confirm it appears in D1 and the admin panel.
- Confirm the customer WhatsApp message arrives and that a real inbound `CONFIRM <order-id>` webhook advances the order. Never use a client-side click as proof of WhatsApp delivery.
- Test admin login with the intended Google account and confirm non-admin accounts cannot access orders.
- Test all product images and the order tracker on desktop and mobile.
- Confirm card/online checkout is labelled DEMO, creates `pending_demo` unpaid orders, and never requests card CVV or bank credentials.
- Do not accept live online payments until a payment gateway flow, server-side payment verification, and webhook signature verification have been implemented and tested.

## Included Files

- `src/` — React + TypeScript storefront, catalog, checkout, order tracker, and admin console
- `server.ts` — Express API, D1 persistence, PIN validation, COD orders, signed WhatsApp/Shopify webhooks, and Firebase admin-token verification
- `worker.ts` / `wrangler.jsonc` — Cloudflare Worker entry point and bindings
- `firestore.rules`, `firebase-blueprint.json`, `firebase-applet-config.json` — Firebase configuration and security rules
- `.env.example` — Local integration variable template
