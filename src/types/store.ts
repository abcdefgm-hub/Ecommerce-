import type { OrderStage } from '../lib/catalog';

export type PaymentMethod = 'cod' | 'card' | 'online';
export type OnlineChannel = 'upi' | 'netbanking' | 'wallet';
export type WhatsAppProvider = 'meta_cloud' | 'twilio' | 'sandbox_preview';

export interface BagItem {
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

export interface WhatsAppLogEntry {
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

export interface VerifiedAddress {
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

export interface ShopifyOrderSync {
  status: 'synced' | 'queued_preview' | 'failed';
  shopifyOrderId?: string;
  shopifyOrderName?: string;
  shopifyAdminUrl?: string;
  lastSyncedAt: string;
  note: string;
}

export interface OrderRecord {
  orderId: string;
  trackingNumber: string;
  trackingToken?: string;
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
  items: {
    productId: string;
    sku: string;
    name: string;
    category: 'jewellery' | 'clothing';
    finish: string;
    size: string;
    unitPrice: number;
    qty: number;
    image: string;
  }[];
  whatsappMessages: WhatsAppLogEntry[];
  shopify?: ShopifyOrderSync;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationStatus {
  razorpayConfigured: boolean;
  cashfreeConfigured: boolean;
  stripeConfigured: boolean;
  shopifyConfigured: boolean;
  adminWhatsappConfigured: boolean;
  whatsappProvider: WhatsAppProvider;
}
