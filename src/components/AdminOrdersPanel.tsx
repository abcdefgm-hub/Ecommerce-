import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  MessageCircle,
  Package,
  RefreshCw,
  Store,
  Truck,
} from 'lucide-react';
import { formatINR } from '../lib/catalog';
import type { OrderRecord } from '../types/store';

interface AdminOrdersPanelProps {
  adminEmail: string;
  orders: OrderRecord[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onAdvanceOrder: (orderId: string) => Promise<void>;
  onShopifySync: (orderId: string) => Promise<void>;
  onDownloadZip: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function AdminOrdersPanel({
  adminEmail,
  orders,
  loading,
  onRefresh,
  onAdvanceOrder,
  onShopifySync,
  onDownloadZip,
  onSignOut,
}: AdminOrdersPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'awaiting' | 'active' | 'delivered'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filteredOrders = orders.filter((ord) => {
    if (filter === 'awaiting') return !ord.whatsappConfirmed;
    if (filter === 'active') return ord.whatsappConfirmed && ord.status !== 'delivered';
    if (filter === 'delivered') return ord.status === 'delivered';
    return true;
  });

  const activeOrder =
    filteredOrders.find((o) => o.orderId === selectedId) ?? filteredOrders[0] ?? null;

  const adminAlertMsg = activeOrder?.whatsappMessages.find((m) => m.audience === 'admin');

  const handleAdvance = async (orderId: string) => {
    setBusyId(`advance:${orderId}`);
    setError(null);
    setNotice(null);
    try {
      await onAdvanceOrder(orderId);
      setNotice('Fulfillment milestone updated, Shopify synced, and WhatsApp alert sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to advance order.');
    } finally {
      setBusyId(null);
    }
  };

  const handleShopifySync = async (orderId: string) => {
    setBusyId(`shopify:${orderId}`);
    setError(null);
    setNotice(null);
    try {
      await onShopifySync(orderId);
      setNotice('Order pushed to Shopify Admin.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sync to Shopify.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadZip = async () => {
    setBusyId('download-zip');
    setError(null);
    setNotice(null);
    try {
      await onDownloadZip();
      setNotice('Downloading sora-and-loom-india.zip...');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download project archive.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      id="admin-operations"
      className="py-16 lg:py-20 border-t border-[var(--border)] bg-[var(--bg)]"
    >
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[var(--border)]">
          <div>
            <p className="text-xs font-medium tracking-[0.14em] uppercase text-[var(--accent-warm)] mb-1.5">
              Store Operations · {adminEmail}
            </p>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--text-primary)]">
              Admin Order Dispatch &amp; Shopify Console
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleDownloadZip()}
              disabled={busyId === 'download-zip'}
              className="h-9 px-3.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[var(--surface)] cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{busyId === 'download-zip' ? 'Preparing Zip...' : 'Download Project (.zip)'}</span>
            </button>
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loading}
              className="h-9 px-3.5 rounded-lg border border-[var(--border-strong)] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[var(--surface)] cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh Orders</span>
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="h-9 px-3.5 rounded-lg border border-[var(--border)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
            >
              Sign Out
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--surface)] border border-[var(--border)]">
            {(
              [
                { id: 'all', label: `All (${orders.length})` },
                {
                  id: 'awaiting',
                  label: `Awaiting WhatsApp (${orders.filter((o) => !o.whatsappConfirmed).length})`,
                },
                {
                  id: 'active',
                  label: `In Fulfillment (${orders.filter((o) => o.whatsappConfirmed && o.status !== 'delivered').length})`,
                },
                {
                  id: 'delivered',
                  label: `Delivered (${orders.filter((o) => o.status === 'delivered').length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`h-8 px-3 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {notice && <span className="text-xs text-[var(--accent)]">{notice}</span>}
          {error && <span className="text-xs text-red-700 dark:text-red-400">{error}</span>}
        </div>

        {filteredOrders.length === 0 ? (
          <div className="p-10 rounded-xl border border-[var(--border)] bg-[var(--surface-card)] text-sm text-[var(--text-secondary)] flex items-center gap-3">
            <Package className="w-5 h-5" />
            <span>No orders in this filter yet.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Order Queue */}
            <div className="lg:col-span-4 space-y-2.5">
              {filteredOrders.map((ord) => {
                const isSelected = activeOrder?.orderId === ord.orderId;
                return (
                  <button
                    key={ord.orderId}
                    type="button"
                    onClick={() => setSelectedId(ord.orderId)}
                    className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[var(--accent)] bg-[var(--surface)]'
                        : 'border-[var(--border)] bg-[var(--surface-card)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-sm font-semibold">
                      <span className="font-tabular">{ord.orderId}</span>
                      <span className="font-tabular">{formatINR(ord.total)}</span>
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] mt-1">
                      {ord.customerName} · {ord.phoneE164}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] mt-2 pt-2 border-t border-[var(--border)]">
                      <span className="uppercase">{ord.paymentMethod}{ord.paymentStatus === 'pending_demo' ? ' · DEMO / UNPAID' : ''}</span>
                      <span>{ord.status.replace(/_/g, ' ')}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Order Admin Actions */}
            {activeOrder && (
              <div className="lg:col-span-8 p-6 sm:p-8 rounded-xl border border-[var(--border)] bg-[var(--surface-card)] space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--border)]">
                  <div>
                    <div className="text-xs font-tabular text-[var(--text-secondary)]">
                      {activeOrder.orderId} · {activeOrder.trackingNumber} ·{' '}
                      {activeOrder.paymentChannelLabel}
                      {activeOrder.paymentStatus === 'pending_demo' && (
                        <span className="ml-2 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">No payment collected</span>
                      )}
                    </div>
                    <h3 className="font-editorial text-2xl font-semibold mt-1">
                      {activeOrder.customerName} ({activeOrder.phoneE164})
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-1">
                      {activeOrder.shippingAddress}
                    </p>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <div className="text-xl font-semibold font-tabular">
                      {formatINR(activeOrder.total)}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {activeOrder.whatsappConfirmed
                        ? 'Customer Confirmed on WhatsApp'
                        : 'Waiting Customer WhatsApp Reply'}
                    </div>
                  </div>
                </div>

                {/* Shopify Admin Integration Status & Controls */}
                <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                      <Store className="w-4 h-4 text-[var(--accent)]" />
                      <span>
                        Shopify Order Sync:{' '}
                        {activeOrder.shopify?.status === 'synced'
                          ? `Synced (${activeOrder.shopify.shopifyOrderName || activeOrder.orderId})`
                          : activeOrder.shopify?.status === 'failed'
                            ? 'Sync Needs Attention'
                            : 'Ready (Configure SHOPIFY_STORE_DOMAIN)'}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {activeOrder.shopify?.note}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === `shopify:${activeOrder.orderId}`}
                      onClick={() => void handleShopifySync(activeOrder.orderId)}
                      className="h-9 px-3.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] text-xs font-medium hover:bg-[var(--bg)] cursor-pointer whitespace-nowrap"
                    >
                      {busyId === `shopify:${activeOrder.orderId}`
                        ? 'Syncing...'
                        : 'Sync to Shopify'}
                    </button>
                    {activeOrder.shopify?.shopifyAdminUrl && (
                      <a
                        href={activeOrder.shopify.shopifyAdminUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-text)] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <span>Open in Shopify</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Fulfillment Control */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <Truck className="w-4 h-4 text-[var(--accent)]" />
                    <span>
                      Current Stage:{' '}
                      <strong className="text-[var(--text-primary)] capitalize">
                        {activeOrder.status.replace(/_/g, ' ')}
                      </strong>
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={
                      !activeOrder.whatsappConfirmed ||
                      activeOrder.status === 'delivered' ||
                      busyId === `advance:${activeOrder.orderId}`
                    }
                    onClick={() => void handleAdvance(activeOrder.orderId)}
                    className="h-10 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {!activeOrder.whatsappConfirmed
                        ? 'Waiting Customer WhatsApp Confirmation'
                        : activeOrder.status === 'delivered'
                          ? 'Order Delivered'
                          : busyId === `advance:${activeOrder.orderId}`
                            ? 'Updating...'
                            : 'Advance Fulfillment & Notify Customer'}
                    </span>
                  </button>
                </div>

                {/* Private Admin WhatsApp Dispatch */}
                {adminAlertMsg && (
                  <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        <MessageCircle className="w-4 h-4 text-[var(--accent-warm)]" />
                        <span>Admin WhatsApp Order Notification</span>
                      </span>
                      <span className="font-tabular text-[var(--text-secondary)]">
                        {new Date(adminAlertMsg.sentAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-xs text-[var(--text-secondary)] leading-relaxed">
                      {adminAlertMsg.body}
                    </pre>
                    <div className="flex justify-end">
                      <a
                        href={adminAlertMsg.waDeepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:underline"
                      >
                        <span>Open in WhatsApp</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
