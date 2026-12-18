import express from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

type PaymentMethod = 'cod' | 'card' | 'online';
type OrderStage =
  | 'awaiting_whatsapp_confirmation'
  | 'confirmed'
  | 'crafted'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered';
type WhatsAppProvider = 'meta_cloud' | 'twilio' | 'sandbox_preview';

interface OrderLineItem {
  productId: string;
  sku: string;
  name: string;
  category: 'jewellery' | 'clothing';
  finish: string;
  size: string;
  unitPrice: number;
  qty: number;
  image: string;
}

interface VerifiedAddress {
  fullName: string;
  phoneE164: string;
  streetLine: string;
  landmark: string;
  city: string;
  state: string;
  pinCode: string;
  postalRegion: string;
  estimatedDelivery: string;
}

interface WhatsAppLogEntry {
  messageId: string;
  audience: 'admin' | 'customer';
  eventType:
    | 'admin_alert'
    | 'awaiting_confirmation'
    | 'order_confirmed'
    | 'crafted'
    | 'shipped'
    | 'out_for_delivery'
    | 'delivered';
  recipientPhone: string;
  body: string;
  provider: WhatsAppProvider;
  deliveryStatus: 'sent' | 'delivered' | 'queued';
  waDeepLink: string;
  sentAt: string;
}

interface ShopifyOrderSync {
  status: 'synced' | 'queued_preview' | 'failed';
  shopifyOrderId?: string;
  shopifyOrderName?: string;
  shopifyAdminUrl?: string;
  lastSyncedAt: string;
  note: string;
}

interface OrderRecord {
  orderId: string;
  trackingNumber: string;
  phoneE164: string;
  customerName: string;
  address: VerifiedAddress;
  shippingAddress: string;
  paymentMethod: PaymentMethod;
  paymentChannelLabel: string;
  paymentGateway: string;
  paymentStatus: 'paid' | 'pending_cod' | 'pending_demo';
  paymentReference: string;
  subtotal: number;
  shippingFee: number;
  total: number;
  status: OrderStage;
  whatsappConfirmed: boolean;
  whatsappConfirmedAt: string | null;
  items: OrderLineItem[];
  whatsappMessages: WhatsAppLogEntry[];
  shopify?: ShopifyOrderSync;
  createdAt: string;
  updatedAt: string;
}

interface StoreData {
  orders: OrderRecord[];
}

interface AdminRequest extends Request {
  adminEmail?: string;
}

const CATALOG_SERVER: Record<
  string,
  { sku: string; name: string; category: 'jewellery' | 'clothing'; price: number; image: string }
> = {
  'solstice-signet': {
    sku: 'JW-SOL-01',
    name: 'Solstice 22k Vermeil Signet Ring',
    category: 'jewellery',
    price: 14900,
    image: 'https://raw.githubusercontent.com/abcdefgm-hub/Ecommerce-/main/src/assets/images/jewellery_signet_ring_1797513699801.jpg',
  },
  'kintsugi-pearl-drops': {
    sku: 'JW-KIN-02',
    name: 'Kintsugi Baroque Pearl Drops',
    category: 'jewellery',
    price: 19500,
    image: 'https://raw.githubusercontent.com/abcdefgm-hub/Ecommerce-/main/src/assets/images/jewellery_pearl_earrings_1797513699593.jpg',
  },
  'aurelia-herringbone': {
    sku: 'JW-AUR-03',
    name: 'Aurelia Herringbone Collar',
    category: 'jewellery',
    price: 24900,
    image: 'https://raw.githubusercontent.com/abcdefgm-hub/Ecommerce-/main/src/assets/images/jewellery_herringbone_chain_1797513701191.jpg',
  },
  'atelier-silk-trench': {
    sku: 'CL-TRN-04',
    name: 'Atelier Raw Silk Trench',
    category: 'clothing',
    price: 34500,
    image: 'https://raw.githubusercontent.com/abcdefgm-hub/Ecommerce-/main/src/assets/images/clothing_silk_trench_1797513700571.jpg',
  },
  'merino-boucle-cardigan': {
    sku: 'CL-MRN-05',
    name: 'Merino Bouclé Knit Cardigan',
    category: 'clothing',
    price: 21500,
    image: 'https://raw.githubusercontent.com/abcdefgm-hub/Ecommerce-/main/src/assets/images/clothing_merino_cardigan_1797513701141.jpg',
  },
  'pleated-linen-trouser': {
    sku: 'CL-LNT-06',
    name: 'Tailored Pleated Linen Trouser',
    category: 'clothing',
    price: 16900,
    image: 'https://raw.githubusercontent.com/abcdefgm-hub/Ecommerce-/main/src/assets/images/clothing_linen_trouser_1797513702384.jpg',
  },
};

const CONFIRMED_STAGE_SEQUENCE: Exclude<OrderStage, 'awaiting_whatsapp_confirmation'>[] = [
  'confirmed',
  'crafted',
  'shipped',
  'out_for_delivery',
  'delivered',
];

const PIN_ZONES: Record<string, { region: string; eta: string }> = {
  '1': { region: 'Delhi NCR, Haryana, Punjab, Himachal & Chandigarh', eta: '2–3 business days' },
  '2': { region: 'Uttar Pradesh & Uttarakhand', eta: '2–4 business days' },
  '3': { region: 'Rajasthan, Gujarat & Daman', eta: '2–4 business days' },
  '4': { region: 'Maharashtra, Goa & Madhya Pradesh', eta: '2–3 business days' },
  '5': { region: 'Karnataka, Telangana & Andhra Pradesh', eta: '2–3 business days' },
  '6': { region: 'Tamil Nadu, Kerala & Puducherry', eta: '3–4 business days' },
  '7': { region: 'West Bengal, Odisha & North-East Circle', eta: '3–5 business days' },
  '8': { region: 'Bihar & Jharkhand', eta: '3–5 business days' },
};

const E164_REGEX = /^\+[1-9]\d{6,15}$/;
const PIN_REGEX = /^[1-9][0-9]{5}$/;
const ORDER_ID_REGEX = /^SL-[A-Z0-9]{4,12}$/;
const UPI_REGEX = /^[\w.\-]{2,64}@[a-zA-Z]{2,32}$/;
const SHOPIFY_DOMAIN_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'mohanmohanabcdefgm@gmail.com').trim().toLowerCase();
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'orders.json');
const FIREBASE_CONFIG_PATH = path.resolve(process.cwd(), 'firebase-applet-config.json');

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}
interface D1DatabaseLike {
  prepare(sql: string): D1PreparedStatementLike;
  batch<T = unknown>(statements: D1PreparedStatementLike[]): Promise<T[]>;
}
interface RateLimitBindingLike {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}
let apiRateLimitBinding: RateLimitBindingLike | null = null;
let sensitiveRateLimitBinding: RateLimitBindingLike | null = null;
let orderDatabase: D1DatabaseLike | null = null;
const runtimeEnvironment: Record<string, string> = {};
export function configureOrderDatabase(database: D1DatabaseLike): void { orderDatabase = database; }
export function configureRateLimitBindings(values: Record<string, unknown>): void {
  apiRateLimitBinding = (values.API_RATE_LIMITER as RateLimitBindingLike | undefined) ?? null;
  sensitiveRateLimitBinding = (values.SENSITIVE_RATE_LIMITER as RateLimitBindingLike | undefined) ?? null;
}
export function configureRuntimeEnvironment(values: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(values)) if (typeof value === 'string') runtimeEnvironment[key] = value;
}
function envValue(name: string): string | undefined { return runtimeEnvironment[name] ?? process.env[name]; }

let writeChain: Promise<void> = Promise.resolve();
let cachedFirebaseProjectId: string | null = null;
let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

function formatINRServer(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

function normalizeIndianPhone(raw: string): string {
  const trimmed = raw.trim();
  if (E164_REGEX.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/[^\d]/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  if (/^91[6-9]\d{9}$/.test(digits)) {
    return `+${digits}`;
  }
  if (/^0[6-9]\d{9}$/.test(digits)) {
    return `+91${digits.slice(1)}`;
  }
  return '';
}

async function getFirebaseProjectId(): Promise<string> {
  if (cachedFirebaseProjectId) return cachedFirebaseProjectId;
  try {
    const configuredProjectId = envValue('FIREBASE_PROJECT_ID');
    if (configuredProjectId) {
      cachedFirebaseProjectId = configuredProjectId;
      return cachedFirebaseProjectId;
    }
    const raw = await fs.readFile(FIREBASE_CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    cachedFirebaseProjectId = parsed.projectId || '';
    return cachedFirebaseProjectId;
  } catch {
    return '';
  }
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (cachedGoogleCerts && cachedGoogleCerts.expiresAt > Date.now()) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Google Auth public certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 300_000;
  cachedGoogleCerts = { certs, expiresAt: Date.now() + ttlMs };
  return certs;
}

async function verifyAdminFirebaseToken(idToken: string): Promise<string | null> {
  const segments = idToken.split('.');
  if (segments.length !== 3) return null;

  try {
    const [headerB64, payloadB64, sigB64] = segments;
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      exp?: number;
      iat?: number;
      sub?: string;
      email?: string;
      email_verified?: boolean;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    const projectId = await getFirebaseProjectId();
    if (!projectId) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== projectId ||
      payload.iss !== `https://securetoken.google.com/${projectId}` ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300 ||
      !payload.sub
    ) {
      return null;
    }

    if (!payload.email_verified || !payload.email) return null;
    if (payload.email.trim().toLowerCase() !== ADMIN_EMAIL) return null;

    const certs = await getGooglePublicCerts();
    const pem = certs[header.kid];
    if (!pem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const validSig = verifier.verify(pem, Buffer.from(sigB64, 'base64url'));
    if (!validSig) return null;

    return payload.email.trim().toLowerCase();
  } catch {
    return null;
  }
}

async function requireAdmin(req: AdminRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const email = await verifyAdminFirebaseToken(token);
  if (!email) {
    res.status(403).json({ error: 'Access restricted.' });
    return;
  }
  req.adminEmail = email;
  next();
}

function sanitizeOrderForCustomer(order: OrderRecord, trackingToken?: string): OrderRecord {
  return {
    ...order,
    ...(trackingToken ? { trackingToken } : {}),
    shopify: undefined,
    whatsappMessages: order.whatsappMessages.filter((msg) => msg.audience !== 'admin'),
  };
}

async function readStore(): Promise<StoreData> {
  if (orderDatabase) {
    const result = await orderDatabase.prepare('SELECT payload FROM orders ORDER BY created_at DESC').all<{ payload: string }>();
    return { orders: result.results.map((row) => JSON.parse(row.payload) as OrderRecord) };
  }
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StoreData;
    return Array.isArray(parsed.orders) ? parsed : { orders: [] };
  } catch {
    return { orders: [] };
  }
}
async function writeStore(data: StoreData): Promise<void> {
  if (orderDatabase) {
    const statements = data.orders.map((order) =>
      orderDatabase!.prepare('INSERT INTO orders (order_id, created_at, payload) VALUES (?1, ?2, ?3) ON CONFLICT(order_id) DO UPDATE SET created_at = excluded.created_at, payload = excluded.payload')
        .bind(order.orderId, order.createdAt, JSON.stringify(order))
    );
    if (statements.length > 0) await orderDatabase.batch(statements);
    return;
  }
  const job = writeChain.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmpPath = `${STORE_PATH}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmpPath, STORE_PATH);
  });
  writeChain = job.catch(() => {});
  await job;
}

function signOrderTrackingToken(orderId: string, phoneE164: string): string {
  const signingSecret = envValue('SESSION_SECRET');
  if (!signingSecret) {
    throw new Error('Order tracking signing secret is not configured.');
  }
  return crypto
    .createHmac('sha256', signingSecret)
    .update(`${orderId}:${phoneE164}`)
    .digest('base64url');
}

function verifyOrderAuthorization(order: OrderRecord, req: Request): boolean {
  const tokenHeader =
    typeof req.headers['x-order-token'] === 'string' ? req.headers['x-order-token'].trim() : '';
  if (tokenHeader) {
    const expected = signOrderTrackingToken(order.orderId, order.phoneE164);
    const a = Buffer.from(tokenHeader);
    const b = Buffer.from(expected);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }

  const rawPhone =
    typeof req.body?.phone === 'string'
      ? req.body.phone
      : typeof req.query?.phone === 'string'
        ? req.query.phone
        : '';
  const normalizedPhone = normalizeIndianPhone(rawPhone);
  return Boolean(normalizedPhone && normalizedPhone === order.phoneE164);
}

function safeSignatureEqual(actual: string, expected: string): boolean {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && crypto.timingSafeEqual(actualBytes, expectedBytes);
}

function verifyMetaWhatsAppSignature(req: Request): boolean {
  const appSecret = envValue('WHATSAPP_APP_SECRET') || '';
  const signature = req.get('x-hub-signature-256') || '';
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  if (!appSecret || !rawBody || !signature.startsWith('sha256=')) return false;
  const expected = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  return safeSignatureEqual(signature, expected);
}

function verifyTwilioWhatsAppSignature(req: Request): boolean {
  const authToken = envValue('TWILIO_AUTH_TOKEN') || '';
  const signature = req.get('x-twilio-signature') || '';
  const host = req.get('x-forwarded-host') || req.get('host') || '';
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0].trim();
  const protocol = forwardedProto || req.protocol;
  if (!authToken || !signature || !host) return false;

  const signedUrl = `${protocol}://${host}${req.originalUrl}`;
  const params = req.body && typeof req.body === 'object'
    ? req.body as Record<string, unknown>
    : {};
  let signedData = signedUrl;
  for (const key of Object.keys(params).sort()) {
    const value = params[key];
    const values = Array.isArray(value) ? value.map(String).sort() : [String(value ?? '')];
    for (const item of values) signedData += key + item;
  }
  const expected = crypto.createHmac('sha1', authToken).update(signedData).digest('base64');
  return safeSignatureEqual(signature, expected);
}

function getWhatsAppConfig(): { provider: WhatsAppProvider } {
  if (envValue('WHATSAPP_ACCESS_TOKEN') && envValue('WHATSAPP_PHONE_NUMBER_ID')) {
    return { provider: 'meta_cloud' };
  }
  if (
    envValue('TWILIO_ACCOUNT_SID') &&
    envValue('TWILIO_AUTH_TOKEN') &&
    envValue('TWILIO_WHATSAPP_FROM')
  ) {
    return { provider: 'twilio' };
  }
  return { provider: 'sandbox_preview' };
}

function getShopifyConfig(): {
  configured: boolean;
  storeDomain: string;
  accessToken: string;
  apiVersion: string;
} {
  const storeDomain = (envValue('SHOPIFY_STORE_DOMAIN') || '').trim().toLowerCase();
  const accessToken = (envValue('SHOPIFY_ADMIN_ACCESS_TOKEN') || '').trim();
  const apiVersion = (envValue('SHOPIFY_API_VERSION') || '2025-01').trim();
  const validDomain = SHOPIFY_DOMAIN_REGEX.test(storeDomain);
  return {
    configured: Boolean(validDomain && accessToken),
    storeDomain: validDomain ? storeDomain : '',
    accessToken,
    apiVersion: /^\d{4}-\d{2}$/.test(apiVersion) ? apiVersion : '2025-01',
  };
}

function buildWaDeepLink(phoneE164: string, text: string): string {
  const digits = phoneE164.replace(/[^\d]/g, '');
  if (!digits) {
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

async function dispatchWhatsAppMessage(params: {
  recipientPhone: string;
  audience: 'admin' | 'customer';
  body: string;
  eventType: WhatsAppLogEntry['eventType'];
}): Promise<WhatsAppLogEntry> {
  const { provider } = getWhatsAppConfig();
  const messageId = `wa_${crypto.randomBytes(8).toString('hex')}`;
  const sentAt = new Date().toISOString();
  const waDestination =
    params.audience === 'customer'
      ? normalizeIndianPhone(envValue('ADMIN_WHATSAPP_NUMBER') || '')
      : params.recipientPhone;
  const waDeepLink = buildWaDeepLink(waDestination, params.body);

  if (provider === 'meta_cloud' && E164_REGEX.test(params.recipientPhone)) {
    const phoneNumberId = envValue('WHATSAPP_PHONE_NUMBER_ID')!;
    const accessToken = envValue('WHATSAPP_ACCESS_TOKEN')!;
    try {
      const resp = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: params.recipientPhone.replace(/^\+/, ''),
          type: 'text',
          text: { body: params.body },
        }),
      });
      if (resp.ok) {
        return {
          messageId,
          audience: params.audience,
          eventType: params.eventType,
          recipientPhone: params.recipientPhone,
          body: params.body,
          provider: 'meta_cloud',
          deliveryStatus: 'sent',
          waDeepLink,
          sentAt,
        };
      }
    } catch {
      // Fallback cleanly
    }
  } else if (provider === 'twilio' && E164_REGEX.test(params.recipientPhone)) {
    const sid = envValue('TWILIO_ACCOUNT_SID')!;
    const authToken = envValue('TWILIO_AUTH_TOKEN')!;
    const fromNumber = envValue('TWILIO_WHATSAPP_FROM')!;
    try {
      const form = new URLSearchParams({
        From: fromNumber.startsWith('whatsapp:') ? fromNumber : `whatsapp:${fromNumber}`,
        To: `whatsapp:${params.recipientPhone}`,
        Body: params.body,
      });
      const resp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${Buffer.from(`${sid}:${authToken}`).toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        }
      );
      if (resp.ok) {
        return {
          messageId,
          audience: params.audience,
          eventType: params.eventType,
          recipientPhone: params.recipientPhone,
          body: params.body,
          provider: 'twilio',
          deliveryStatus: 'sent',
          waDeepLink,
          sentAt,
        };
      }
    } catch {
      // Fallback cleanly
    }
  }

  return {
    messageId,
    audience: params.audience,
    eventType: params.eventType,
    recipientPhone: params.recipientPhone,
    body: params.body,
    provider: 'sandbox_preview',
    // The browser deep link still needs customer/admin action; not delivered.
    deliveryStatus: 'queued',
    waDeepLink,
    sentAt,
  };
}

async function syncOrderToShopify(order: OrderRecord): Promise<ShopifyOrderSync> {
  const cfg = getShopifyConfig();
  const nowIso = new Date().toISOString();

  if (!cfg.configured) {
    return {
      status: 'queued_preview',
      lastSyncedAt: nowIso,
      note: 'Shopify Admin API credentials not configured yet; ready to sync via SHOPIFY_STORE_DOMAIN.',
    };
  }

  const nameParts = order.customerName.split(/\s+/);
  const firstName = nameParts[0] || order.customerName;
  const lastName = nameParts.slice(1).join(' ') || 'Customer';

  const payload = {
    order: {
      name: order.orderId,
      currency: 'INR',
      financial_status: order.paymentStatus === 'paid' ? 'paid' : 'pending',
      send_receipt: false,
      send_fulfillment_receipt: false,
      phone: order.phoneE164,
      note: `Sora & Loom Order ${order.orderId} | Payment: ${order.paymentChannelLabel} (${order.paymentReference}) | Tracking: ${order.trackingNumber}`,
      tags: [
        'sora-and-loom',
        order.paymentMethod,
        order.whatsappConfirmed ? 'whatsapp-confirmed' : 'awaiting-whatsapp-confirmation',
      ].join(', '),
      customer: {
        first_name: firstName,
        last_name: lastName,
        phone: order.phoneE164,
      },
      shipping_address: {
        first_name: firstName,
        last_name: lastName,
        address1: order.address.streetLine,
        address2: order.address.landmark || undefined,
        city: order.address.city,
        province: order.address.state,
        zip: order.address.pinCode,
        country: 'India',
        country_code: 'IN',
        phone: order.phoneE164,
      },
      shipping_lines: [
        {
          title: 'Pan-India Insured Express',
          price: String(order.shippingFee),
        },
      ],
      line_items: order.items.map((item) => ({
        title: `${item.name} — ${item.finish} (${item.size})`,
        sku: item.sku,
        quantity: item.qty,
        price: String(item.unitPrice),
      })),
    },
  };

  try {
    const resp = await fetch(
      `https://${cfg.storeDomain}/admin/api/${cfg.apiVersion}/orders.json`,
      {
        method: 'POST',
        headers: {
          'X-Shopify-Access-Token': cfg.accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    if (!resp.ok) {
      return {
        status: 'failed',
        lastSyncedAt: nowIso,
        note: `Shopify API returned HTTP ${resp.status}. Check Admin API scopes (write_orders).`,
      };
    }

    const data = (await resp.json()) as {
      order?: { id?: number; name?: string };
    };
    const shopifyId = data.order?.id ? String(data.order.id) : undefined;
    return {
      status: 'synced',
      shopifyOrderId: shopifyId,
      shopifyOrderName: data.order?.name || order.orderId,
      shopifyAdminUrl: shopifyId
        ? `https://${cfg.storeDomain}/admin/orders/${shopifyId}`
        : undefined,
      lastSyncedAt: nowIso,
      note: 'Synced to Shopify Admin Orders.',
    };
  } catch {
    return {
      status: 'failed',
      lastSyncedAt: nowIso,
      note: 'Network error reaching Shopify Admin API.',
    };
  }
}

async function updateShopifyOrderState(order: OrderRecord): Promise<ShopifyOrderSync | undefined> {
  const cfg = getShopifyConfig();
  if (!cfg.configured || !order.shopify?.shopifyOrderId) {
    return order.shopify;
  }
  const nowIso = new Date().toISOString();
  try {
    const tags = [
      'sora-and-loom',
      order.paymentMethod,
      order.whatsappConfirmed ? 'whatsapp-confirmed' : 'awaiting-whatsapp-confirmation',
      `stage-${order.status}`,
    ].join(', ');
    await fetch(
      `https://${cfg.storeDomain}/admin/api/${cfg.apiVersion}/orders/${encodeURIComponent(order.shopify.shopifyOrderId)}.json`,
      {
        method: 'PUT',
        headers: {
          'X-Shopify-Access-Token': cfg.accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          order: {
            id: Number(order.shopify.shopifyOrderId),
            tags,
            note: `Status: ${order.status} | WhatsApp Confirmed: ${order.whatsappConfirmed ? 'Yes' : 'No'} | AWB: ${order.trackingNumber}`,
          },
        }),
      }
    );
    return {
      ...order.shopify,
      lastSyncedAt: nowIso,
      note: `Updated Shopify tag: stage-${order.status}`,
    };
  } catch {
    return order.shopify;
  }
}

function formatAdminOrderMessage(order: OrderRecord): string {
  const itemLines = order.items
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.name} (${item.finish}, ${item.size}) x${item.qty} — ${formatINRServer(item.unitPrice * item.qty)}`
    )
    .join('\n');

  return [
    `NEW ORDER ALERT — SORA & LOOM (${order.orderId})`,
    `Customer: ${order.customerName}`,
    `WhatsApp Mobile: ${order.phoneE164}`,
    `Payment: ${order.paymentChannelLabel} (${order.paymentStatus === 'paid' ? 'PAID' : 'COD'}) | Ref: ${order.paymentReference}`,
    `Total: ${formatINRServer(order.total)} (Shipping: ${order.shippingFee === 0 ? 'Free' : formatINRServer(order.shippingFee)})`,
    `Verified Address: ${order.shippingAddress}`,
    `Items:\n${itemLines}`,
    `Shopify Sync: ${order.shopify?.shopifyOrderName ? `Shopify ${order.shopify.shopifyOrderName}` : 'Queued for Shopify Admin'}`,
    `Status: Awaiting customer WhatsApp confirmation.`,
  ].join('\n');
}

function formatCustomerAwaitingConfirmMessage(order: OrderRecord): string {
  const itemSummary = order.items
    .map((i) => `${i.qty}x ${i.name} (${i.finish}, ${i.size})`)
    .join(', ');

  return [
    `Namaste ${order.customerName}, thank you for ordering from Sora & Loom!`,
    `Order ID: ${order.orderId}`,
    `Items: ${itemSummary}`,
    `Amount: ${formatINRServer(order.total)} (${order.paymentChannelLabel})`,
    `Delivery PIN: ${order.address.pinCode} (${order.address.city}, ${order.address.state})`,
    ``,
    `ACTION REQUIRED: Reply CONFIRM ${order.orderId} on WhatsApp to confirm your order and unlock live tracking.`,
  ].join('\n');
}

function formatStageWhatsAppMessage(
  order: OrderRecord,
  stage: Exclude<OrderStage, 'awaiting_whatsapp_confirmation'>
): string {
  const itemText = order.items
    .map((item) => `${item.qty}x ${item.name} (${item.finish}, ${item.size})`)
    .join(', ');

  switch (stage) {
    case 'confirmed':
      return [
        `Sora & Loom — Order Confirmed (${order.orderId})`,
        `Thank you ${order.customerName}! Your WhatsApp confirmation is complete.`,
        `Items: ${itemText}`,
        `Total: ${formatINRServer(order.total)} (${order.paymentStatus === 'paid' ? `Paid via ${order.paymentChannelLabel}` : 'Cash on Delivery'})`,
        `BlueDart Airwaybill: ${order.trackingNumber}`,
        `Live courier tracking is now unlocked on Sora & Loom.`,
      ].join('\n');
    case 'crafted':
      return [
        `Sora & Loom — Atelier Inspection Complete (${order.orderId})`,
        `Your pieces (${itemText}) passed quality inspection and are packed for dispatch.`,
        `Airwaybill: ${order.trackingNumber}`,
      ].join('\n');
    case 'shipped':
      return [
        `Sora & Loom — Dispatched (${order.orderId})`,
        `Your insured parcel is in transit via BlueDart Air Express.`,
        `Airwaybill: ${order.trackingNumber}`,
        `Destination: ${order.address.city}, ${order.address.state} - ${order.address.pinCode}`,
      ].join('\n');
    case 'out_for_delivery':
      return [
        `Sora & Loom — Out for Delivery (${order.orderId})`,
        `Courier partner is out for delivery today to ${order.address.streetLine}, ${order.address.pinCode}.`,
        `Airwaybill: ${order.trackingNumber}`,
      ].join('\n');
    case 'delivered':
      return [
        `Sora & Loom — Delivered (${order.orderId})`,
        `Your order (${itemText}) has been delivered. Thank you for choosing Sora & Loom.`,
      ].join('\n');
  }
}

function calculateTotals(
  rawItems: unknown
): { items: OrderLineItem[]; subtotal: number; shippingFee: number; total: number } | null {
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 20) {
    return null;
  }

  const items: OrderLineItem[] = [];
  let subtotal = 0;

  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') return null;
    const record = entry as Record<string, unknown>;
    const productId = typeof record.productId === 'string' ? record.productId : '';
    const finish = typeof record.finish === 'string' ? record.finish.trim().slice(0, 60) : '';
    const size = typeof record.size === 'string' ? record.size.trim().slice(0, 30) : '';
    const qty = typeof record.qty === 'number' ? Math.floor(record.qty) : 0;

    const catalogItem = CATALOG_SERVER[productId];
    if (!catalogItem || !finish || !size || qty < 1 || qty > 10) {
      return null;
    }

    subtotal += catalogItem.price * qty;
    items.push({
      productId,
      sku: catalogItem.sku,
      name: catalogItem.name,
      category: catalogItem.category,
      finish,
      size,
      unitPrice: catalogItem.price,
      qty,
      image: catalogItem.image,
    });
  }

  const shippingFee = subtotal >= 15000 ? 0 : 299;
  const total = subtotal + shippingFee;
  return { items, subtotal, shippingFee, total };
}

export async function createApp(workerMode = false): Promise<ReturnType<typeof express>> {
  const app = express();
  app.set('trust proxy', 1);

  // Use express-rate-limit with a custom store so CodeQL recognizes the middleware
  // and Cloudflare's native binding enforces the actual limit without Worker timers.
  const makeRateLimitStore = (
    binding: RateLimitBindingLike | null,
    scope: string,
    limit: number
  ) => {
    const localBuckets = new Map<string, { count: number; resetAt: number }>();
    return {
      init: () => undefined,
      async increment(key: string): Promise<{ totalHits: number; resetTime: Date }> {
        const now = Date.now();
        const resetAt = Math.floor(now / 60_000) * 60_000 + 60_000;
        if (binding) {
          try {
            const result = await binding.limit({ key: `${scope}:${key}` });
            return { totalHits: result.success ? 1 : limit + 1, resetTime: new Date(resetAt) };
          } catch {
            if (workerMode) return { totalHits: limit + 1, resetTime: new Date(resetAt) };
          }
        } else if (workerMode) {
          return { totalHits: limit + 1, resetTime: new Date(resetAt) };
        }

        let bucket = localBuckets.get(key);
        if (!bucket || bucket.resetAt <= now) {
          bucket = { count: 0, resetAt };
          localBuckets.set(key, bucket);
        }
        bucket.count += 1;
        if (localBuckets.size > 10_000) {
          for (const [bucketKey, value] of localBuckets) {
            if (value.resetAt <= now) localBuckets.delete(bucketKey);
          }
        }
        return { totalHits: bucket.count, resetTime: new Date(bucket.resetAt) };
      },
      decrement: (_key: string) => undefined,
      resetKey: (key: string) => { localBuckets.delete(key); },
      resetAll: () => { localBuckets.clear(); },
    };
  };

  const expressApiRateLimit = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: makeRateLimitStore(apiRateLimitBinding, 'api', 120),
  });
  const sensitiveFallbackBuckets = new Map<string, { count: number; resetAt: number }>();
  const sensitiveRateLimit = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const clientIp = req.get('cf-connecting-ip') || req.ip || 'unknown';
    if (sensitiveRateLimitBinding) {
      try {
        const result = await sensitiveRateLimitBinding.limit({ key: `sensitive:${clientIp}` });
        if (!result.success) {
          res.set('Retry-After', '60').status(429).json({ error: 'Too many requests. Please try again shortly.' });
          return;
        }
        next();
        return;
      } catch {
        if (workerMode) {
          res.status(503).json({ error: 'Request protection is temporarily unavailable.' });
          return;
        }
      }
    } else if (workerMode) {
      res.status(503).json({ error: 'Request protection is not configured.' });
      return;
    }

    const now = Date.now();
    const resetAt = Math.floor(now / 60_000) * 60_000 + 60_000;
    let bucket = sensitiveFallbackBuckets.get(clientIp);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt };
      sensitiveFallbackBuckets.set(clientIp, bucket);
    }
    bucket.count += 1;
    if (bucket.count > 10) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))))
        .status(429).json({ error: 'Too many requests. Please try again shortly.' });
      return;
    }
    next();
  };
  app.use(expressApiRateLimit);
  app.use(express.json({
    limit: '256kb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    },
  }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));

  app.get('/api/config/firebase', (_req: Request, res: Response) => {
    const apiKey = envValue('FIREBASE_API_KEY');
    if (!apiKey) {
      res.status(503).json({ error: 'Firebase client configuration is unavailable.' });
      return;
    }
    res.set('Cache-Control', 'public, max-age=300').json({ apiKey });
  });

  app.get('/api/config/integrations', (_req: Request, res: Response) => {
    const { provider } = getWhatsAppConfig();
    const shopify = getShopifyConfig();
    res.json({
      razorpayConfigured: Boolean(envValue('RAZORPAY_KEY_ID') && envValue('RAZORPAY_KEY_SECRET')),
      cashfreeConfigured: Boolean(envValue('CASHFREE_APP_ID') && envValue('CASHFREE_SECRET_KEY')),
      stripeConfigured: Boolean(envValue('STRIPE_SECRET_KEY')),
      shopifyConfigured: shopify.configured,
      adminWhatsappConfigured: Boolean(envValue('ADMIN_WHATSAPP_NUMBER')),
      whatsappCustomerDestinationConfigured: Boolean(normalizeIndianPhone(envValue('ADMIN_WHATSAPP_NUMBER') || '')),
      whatsappWebhookConfigured:
        provider === 'meta_cloud'
          ? Boolean(envValue('WHATSAPP_APP_SECRET') && envValue('WHATSAPP_VERIFY_TOKEN'))
          : provider === 'twilio'
            ? Boolean(envValue('TWILIO_AUTH_TOKEN'))
            : false,
      whatsappProvider: provider,
      onlinePaymentsEnabled: false,
      cashOnDeliveryEnabled: true,
    });
  });

  // Verifies Google ID token and returns whether the signed-in Gmail is the store admin
  app.get('/api/admin/session', sensitiveRateLimit, async (req: Request, res: Response) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.json({ isAdmin: false });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    const email = await verifyAdminFirebaseToken(token);
    res.json({ isAdmin: Boolean(email), ...(email ? { email } : {}) });
  });

  // Admin-only full order list (includes Admin WhatsApp dispatch logs + Shopify sync)
  app.get('/api/admin/orders', sensitiveRateLimit, requireAdmin, async (_req: AdminRequest, res: Response) => {
    const store = await readStore();
    res.json({ orders: store.orders });
  });

  // Admin-only source zip download (excludes secrets, .env, .data, node_modules, dist)
  app.get('/api/admin/download-zip', sensitiveRateLimit, requireAdmin, async (_req: AdminRequest, res: Response) => {
    const zipPath = path.resolve(process.cwd(), 'sora-and-loom-india.zip');
    try {
      await fs.access(zipPath);
      res.download(zipPath, 'sora-and-loom-india.zip');
    } catch {
      res.status(404).json({ error: 'Project archive not generated yet.' });
    }
  });

  app.post('/api/admin/orders/:orderId/advance', sensitiveRateLimit, requireAdmin, async (req: AdminRequest, res: Response) => {
    const orderId = String(req.params.orderId ?? '').trim().toUpperCase();
    if (!ORDER_ID_REGEX.test(orderId)) {
      res.status(400).json({ error: 'Invalid order ID format.' });
      return;
    }

    const store = await readStore();
    const idx = store.orders.findIndex((o) => o.orderId === orderId);
    if (idx < 0) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const order = store.orders[idx];
    if (!order.whatsappConfirmed || order.status === 'awaiting_whatsapp_confirmation') {
      res.status(400).json({
        error: 'Customer has not confirmed this order on WhatsApp yet.',
      });
      return;
    }

    const currentIdx = CONFIRMED_STAGE_SEQUENCE.indexOf(order.status);
    if (currentIdx < 0 || currentIdx >= CONFIRMED_STAGE_SEQUENCE.length - 1) {
      res.status(400).json({ error: 'Order is already delivered.' });
      return;
    }

    const nextStage = CONFIRMED_STAGE_SEQUENCE[currentIdx + 1];
    order.status = nextStage;
    order.updatedAt = new Date().toISOString();

    const trackingMsg = await dispatchWhatsAppMessage({
      recipientPhone: order.phoneE164,
      audience: 'customer',
      body: formatStageWhatsAppMessage(order, nextStage),
      eventType: nextStage === 'confirmed' ? 'order_confirmed' : nextStage,
    });
    order.whatsappMessages.push(trackingMsg);
    order.shopify = await updateShopifyOrderState(order);

    store.orders[idx] = order;
    await writeStore(store);

    res.json({ order });
  });

  app.post('/api/admin/orders/:orderId/shopify-sync', sensitiveRateLimit, requireAdmin, async (req: AdminRequest, res: Response) => {
    const orderId = String(req.params.orderId ?? '').trim().toUpperCase();
    if (!ORDER_ID_REGEX.test(orderId)) {
      res.status(400).json({ error: 'Invalid order ID format.' });
      return;
    }

    const store = await readStore();
    const idx = store.orders.findIndex((o) => o.orderId === orderId);
    if (idx < 0) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const order = store.orders[idx];
    order.shopify = order.shopify?.shopifyOrderId
      ? await updateShopifyOrderState(order)
      : await syncOrderToShopify(order);
    order.updatedAt = new Date().toISOString();

    store.orders[idx] = order;
    await writeStore(store);

    res.json({ order });
  });

  app.post('/api/address/verify-pincode', (req: Request, res: Response) => {
    const pinCode = typeof req.body?.pinCode === 'string' ? req.body.pinCode.trim() : '';
    if (!PIN_REGEX.test(pinCode)) {
      res.status(400).json({
        valid: false,
        error: 'Enter a valid 6-digit Indian PIN code (e.g. 400001 or 110001).',
      });
      return;
    }

    const zone = PIN_ZONES[pinCode[0]] ?? {
      region: 'Pan-India Serviceable Zone',
      eta: '3–5 business days',
    };

    res.json({
      valid: true,
      pinCode,
      postalRegion: zone.region,
      estimatedDelivery: zone.eta,
      codEligible: true,
      expressCourier: 'BlueDart / Delhivery Air Express',
    });
  });

  app.post('/api/payments/create-intent', sensitiveRateLimit, async (req: Request, res: Response) => {
    const paymentMethod = req.body?.paymentMethod as PaymentMethod;
    if (!['cod', 'card', 'online'].includes(paymentMethod)) {
      res.status(400).json({ error: 'Select COD, Card, or Online payment.' });
      return;
    }
    const demoPaymentsEnabled = envValue('PAYMENTS_DEMO_MODE') === 'true';
    if (paymentMethod !== 'cod' && !demoPaymentsEnabled) {
      res.status(503).json({
        error: 'Online payments are not configured yet. Please choose Cash on Delivery.',
      });
      return;
    }
    const totals = calculateTotals(req.body?.items);
    if (!totals) {
      res.status(400).json({ error: 'Your bag is empty or contains invalid items.' });
      return;
    }
    res.json({
      intentId: paymentMethod === 'cod'
        ? `COD-${crypto.randomBytes(6).toString('hex').toUpperCase()}`
        : `DEMO-${crypto.randomBytes(12).toString('hex').toUpperCase()}`,
      gateway: paymentMethod === 'cod' ? 'Cash on Delivery (India)' : 'Demo mode — no gateway connected',
      amount: totals.total,
      subtotal: totals.subtotal,
      shippingFee: totals.shippingFee,
      currency: 'INR',
    });
  });

  app.post('/api/payments/confirm-order', sensitiveRateLimit, async (req: Request, res: Response) => {
    const paymentMethod = req.body?.paymentMethod as PaymentMethod;
    if (!['cod', 'card', 'online'].includes(paymentMethod)) {
      res.status(400).json({ error: 'Select COD, Card, or Online payment.' });
      return;
    }

    // Demo card/online orders are explicitly unpaid. They never accept or store card
    // credentials and are enabled only by the server-side demo-mode switch.
    const isDemoPayment = paymentMethod !== 'cod';
    if (isDemoPayment && (
      envValue('PAYMENTS_DEMO_MODE') !== 'true' ||
      typeof req.body?.intentId !== 'string' ||
      !/^DEMO-[A-F0-9]{24}$/.test(req.body.intentId)
    )) {
      res.status(503).json({
        error: 'Demo checkout is disabled or its demo intent is invalid. Please choose Cash on Delivery.',
      });
      return;
    }
    if (!isDemoPayment && (
      typeof req.body?.intentId !== 'string' ||
      !/^COD-[A-F0-9]{12}$/.test(req.body.intentId)
    )) {
      res.status(400).json({ error: 'Invalid COD checkout reference. Please retry checkout.' });
      return;
    }

    const addressInput =
      req.body?.address && typeof req.body.address === 'object'
        ? (req.body.address as Record<string, unknown>)
        : {};

    const fullName =
      typeof addressInput.fullName === 'string' ? addressInput.fullName.trim().slice(0, 100) : '';
    const rawPhone =
      typeof addressInput.phone === 'string' ? addressInput.phone.trim() : '';
    const phoneE164 = normalizeIndianPhone(rawPhone);
    const streetLine =
      typeof addressInput.streetLine === 'string'
        ? addressInput.streetLine.trim().slice(0, 140)
        : '';
    const landmark =
      typeof addressInput.landmark === 'string'
        ? addressInput.landmark.trim().slice(0, 80)
        : '';
    const city =
      typeof addressInput.city === 'string' ? addressInput.city.trim().slice(0, 60) : '';
    const state =
      typeof addressInput.state === 'string' ? addressInput.state.trim().slice(0, 60) : '';
    const pinCode =
      typeof addressInput.pinCode === 'string' ? addressInput.pinCode.trim() : '';

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Enter the recipient full name.' });
      return;
    }
    if (!phoneE164) {
      res.status(400).json({
        error: 'A valid 10-digit WhatsApp mobile number is required to confirm and track your order.',
      });
      return;
    }
    if (streetLine.length < 6 || city.length < 2 || state.length < 2) {
      res.status(400).json({ error: 'Complete your house/street address, city, and state.' });
      return;
    }
    if (!PIN_REGEX.test(pinCode)) {
      res.status(400).json({ error: 'Enter a valid 6-digit Indian PIN code.' });
      return;
    }

    const requestedOnlineChannel = req.body?.paymentDetail?.onlineChannel;
    const onlineChannelLabel = requestedOnlineChannel === 'netbanking'
      ? 'NetBanking'
      : requestedOnlineChannel === 'wallet'
        ? 'Digital Wallet'
        : 'UPI';
    const paymentChannelLabel = isDemoPayment
      ? paymentMethod === 'card'
        ? 'Card · Demo (not charged)'
        : `${onlineChannelLabel} · Demo (not charged)`
      : 'Cash on Delivery (COD)';

    const totals = calculateTotals(req.body?.items);
    if (!totals) {
      res.status(400).json({ error: 'Your bag is empty or contains invalid items.' });
      return;
    }

    const zone = PIN_ZONES[pinCode[0]] ?? {
      region: 'Pan-India Serviceable Zone',
      eta: '3–5 business days',
    };

    const verifiedAddress: VerifiedAddress = {
      fullName,
      phoneE164,
      streetLine,
      landmark,
      city,
      state,
      pinCode,
      postalRegion: zone.region,
      estimatedDelivery: zone.eta,
    };

    const formattedAddress = [streetLine, landmark, `${city}, ${state} - ${pinCode}`]
      .filter(Boolean)
      .join(', ');

    const orderId = `SL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const trackingNumber = `BD-${crypto.randomInt(10000000, 99999999)}`;
    const nowIso = new Date().toISOString();

    const gatewayLabel = isDemoPayment ? 'Demo mode (gateway pending)' : 'Cash on Delivery';
    const paymentReference = isDemoPayment ? `DEMO-${orderId}` : `COD-${orderId}`;

    const order: OrderRecord = {
      orderId,
      trackingNumber,
      phoneE164,
      customerName: fullName,
      address: verifiedAddress,
      shippingAddress: formattedAddress,
      paymentMethod,
      paymentChannelLabel,
      paymentGateway: gatewayLabel,
      paymentStatus: isDemoPayment ? 'pending_demo' : 'pending_cod',
      paymentReference,
      subtotal: totals.subtotal,
      shippingFee: totals.shippingFee,
      total: totals.total,
      status: 'awaiting_whatsapp_confirmation',
      whatsappConfirmed: false,
      whatsappConfirmedAt: null,
      items: totals.items,
      whatsappMessages: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (isDemoPayment) {
      order.shopify = {
        status: 'queued_preview',
        lastSyncedAt: nowIso,
        note: 'Demo payment order — not sent to Shopify or fulfilment.',
      };
    } else {
      // Only real COD orders are synced or sent to live WhatsApp integrations.
      order.shopify = await syncOrderToShopify(order);
      const configuredAdminPhone = envValue('ADMIN_WHATSAPP_NUMBER') || '';
      const adminPhone = E164_REGEX.test(configuredAdminPhone) ? configuredAdminPhone : '';
      const adminAlertMsg = await dispatchWhatsAppMessage({
        recipientPhone: adminPhone || 'ADMIN_WHATSAPP',
        audience: 'admin',
        body: formatAdminOrderMessage(order),
        eventType: 'admin_alert',
      });
      const customerPromptMsg = await dispatchWhatsAppMessage({
        recipientPhone: order.phoneE164,
        audience: 'customer',
        body: formatCustomerAwaitingConfirmMessage(order),
        eventType: 'awaiting_confirmation',
      });
      order.whatsappMessages.push(adminAlertMsg, customerPromptMsg);
    }

    const store = await readStore();
    store.orders.unshift(order);
    await writeStore(store);

    const trackingToken = signOrderTrackingToken(order.orderId, order.phoneE164);

    // Sanitize: Customer response NEVER includes admin WhatsApp alert or Shopify admin links
    res.status(201).json({
      order: sanitizeOrderForCustomer(order, trackingToken),
      trackingToken,
    });
  });

  app.get('/api/orders/track', sensitiveRateLimit, async (req: Request, res: Response) => {
    const orderId =
      typeof req.query.orderId === 'string' ? req.query.orderId.trim().toUpperCase() : '';
    const rawPhone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
    const phoneE164 = normalizeIndianPhone(rawPhone);

    if (!ORDER_ID_REGEX.test(orderId)) {
      res.status(400).json({ error: 'Enter a valid Order ID (e.g. SL-A1B2C3).' });
      return;
    }
    if (!phoneE164) {
      res.status(400).json({ error: 'Enter the 10-digit WhatsApp mobile number used at checkout.' });
      return;
    }

    const store = await readStore();
    const order = store.orders.find(
      (o) => o.orderId === orderId && o.phoneE164 === phoneE164
    );
    if (!order) {
      res.status(404).json({
        error: 'No order found matching that Order ID and mobile number.',
      });
      return;
    }

    const trackingToken = signOrderTrackingToken(order.orderId, order.phoneE164);
    res.json({
      order: sanitizeOrderForCustomer(order, trackingToken),
      trackingToken,
    });
  });

  // Meta webhook handshake. The verify token is independent of the outbound API token.
  app.get('/api/whatsapp/webhook', sensitiveRateLimit, (req: Request, res: Response) => {
    const verifyToken = envValue('WHATSAPP_VERIFY_TOKEN') || '';
    const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : '';
    const suppliedToken = typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : '';
    const challenge = typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : '';
    if (verifyToken && mode === 'subscribe' && safeSignatureEqual(suppliedToken, verifyToken) && challenge) {
      res.type('text/plain').status(200).send(challenge);
      return;
    }
    res.status(403).send('Webhook verification failed.');
  });

  // Inbound WhatsApp webhook. Never trust sender/body fields without provider authentication.
  app.post('/api/whatsapp/webhook', sensitiveRateLimit, async (req: Request, res: Response) => {
    const { provider } = getWhatsAppConfig();
    const signatureValid =
      provider === 'meta_cloud'
        ? verifyMetaWhatsAppSignature(req)
        : provider === 'twilio'
          ? verifyTwilioWhatsAppSignature(req)
          : false;
    if (!signatureValid) {
      res.status(provider === 'sandbox_preview' ? 503 : 401).json({
        error: 'WhatsApp webhook is not configured or its signature is invalid.',
      });
      return;
    }

    let rawFrom =
      typeof req.body?.From === 'string'
        ? req.body.From.replace(/^whatsapp:/, '')
        : typeof req.body?.from === 'string'
          ? req.body.from
          : '';
    let rawText =
      typeof req.body?.Body === 'string'
        ? req.body.Body
        : typeof req.body?.text === 'string'
          ? req.body.text
          : '';

    // Meta Cloud API delivers messages inside entry[].changes[].value.messages[].
    if (Array.isArray(req.body?.entry)) {
      for (const entry of req.body.entry) {
        for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
          const message = Array.isArray(change?.value?.messages) ? change.value.messages[0] : null;
          if (message?.from && message?.type === 'text' && message?.text?.body) {
            rawFrom = String(message.from);
            rawText = String(message.text.body);
            break;
          }
        }
        if (rawFrom && rawText) break;
      }
    }

    const phoneE164 = normalizeIndianPhone(rawFrom);
    const match = rawText.toUpperCase().match(/\bCONFIRM\s+(SL-[A-Z0-9]{4,12})\b/);
    if (!phoneE164 || !match) {
      res.status(200).json({ ignored: true });
      return;
    }

    const orderId = match[1];
    const store = await readStore();
    const idx = store.orders.findIndex(
      (o) => o.orderId === orderId && o.phoneE164 === phoneE164
    );
    if (idx >= 0 && !store.orders[idx].whatsappConfirmed) {
      const order = store.orders[idx];
      const nowIso = new Date().toISOString();
      order.whatsappConfirmed = true;
      order.whatsappConfirmedAt = nowIso;
      order.status = 'confirmed';
      order.updatedAt = nowIso;
      const confirmedMsg = await dispatchWhatsAppMessage({
        recipientPhone: order.phoneE164,
        audience: 'customer',
        body: formatStageWhatsAppMessage(order, 'confirmed'),
        eventType: 'order_confirmed',
      });
      order.whatsappMessages.push(confirmedMsg);
      order.shopify = await updateShopifyOrderState(order);
      store.orders[idx] = order;
      await writeStore(store);
    }

    res.status(200).json({ ok: true });
  });

  // Inbound Shopify webhook. Require the dedicated webhook signing secret and verify raw bytes.
  app.post('/api/shopify/webhook', sensitiveRateLimit, async (req: Request, res: Response) => {
    const signature = req.get('x-shopify-hmac-sha256') || '';
    const secret = envValue('SHOPIFY_WEBHOOK_SECRET') || '';
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    if (!secret || !rawBody || !signature) {
      res.status(503).json({ error: 'Shopify webhook signing is not configured.' });
      return;
    }
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');
    if (!safeSignatureEqual(signature, expected)) {
      res.status(401).json({ error: 'Invalid Shopify webhook signature.' });
      return;
    }

    const orderName = typeof req.body?.name === 'string' ? req.body.name.trim().toUpperCase() : '';
    const fulfillmentStatus =
      typeof req.body?.fulfillment_status === 'string' ? req.body.fulfillment_status : '';

    if (!ORDER_ID_REGEX.test(orderName)) {
      res.status(200).json({ ignored: true });
      return;
    }

    const store = await readStore();
    const idx = store.orders.findIndex((o) => o.orderId === orderName);
    if (idx >= 0) {
      const order = store.orders[idx];
      if (fulfillmentStatus === 'fulfilled' && order.status !== 'shipped' && order.status !== 'delivered') {
        order.status = 'shipped';
        order.updatedAt = new Date().toISOString();
        const msg = await dispatchWhatsAppMessage({
          recipientPhone: order.phoneE164,
          audience: 'customer',
          body: formatStageWhatsAppMessage(order, 'shipped'),
          eventType: 'shipped',
        });
        order.whatsappMessages.push(msg);
        store.orders[idx] = order;
        await writeStore(store);
      }
    }

    res.status(200).json({ ok: true });
  });

  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      if (workerMode && !orderDatabase) throw new Error('D1 binding is missing');
      if (workerMode && (!envValue('SESSION_SECRET') || !envValue('FIREBASE_API_KEY'))) {
        throw new Error('A required runtime secret is missing');
      }
      if (orderDatabase) await orderDatabase.prepare('SELECT COUNT(*) AS order_count FROM orders').all();
      res.json({
        ok: true,
        service: 'sora-loom-api',
        storage: orderDatabase ? 'cloudflare-d1' : 'local-file',
        database: orderDatabase ? 'connected' : 'local',
        requiredSecrets: workerMode ? 'configured' : 'not-checked',
      });
    } catch {
      res.status(503).json({ ok: false, service: 'sora-loom-api', database: 'unavailable' });
    }
  });

  if (!workerMode) {
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      app.use(express.static(distDir));
      app.get('/{*splat}', (_req: Request, res: Response) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  }
  return app;
}
