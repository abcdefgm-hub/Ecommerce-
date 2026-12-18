import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Lock,
  MessageCircle,
  Package,
  Search,
  Truck,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { TRACKING_STAGES, formatINR } from '../lib/catalog';
import type { OrderRecord } from '../types/store';

interface OrderTrackerSectionProps {
  orders: OrderRecord[];
  selectedOrderId: string | null;
  onSelectOrder: (orderId: string) => void;
  onLookupOrder: (orderId: string, phone: string) => Promise<void>;
  onConfirmWhatsApp: (orderId: string) => Promise<void>;
  firebaseUser: User | null;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
}

export function OrderTrackerSection({
  orders,
  selectedOrderId,
  onSelectOrder,
  onLookupOrder,
  onConfirmWhatsApp,
  firebaseUser,
  onSignInGoogle,
  onSignOutGoogle,
}: OrderTrackerSectionProps) {
  const [lookupOrderId, setLookupOrderId] = useState('');
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<'confirm' | 'cloud' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeOrder =
    orders.find((o) => o.orderId === selectedOrderId) ?? orders[0] ?? null;

  const activeTrackingIdx =
    activeOrder && activeOrder.whatsappConfirmed
      ? TRACKING_STAGES.findIndex((s) => s.id === activeOrder.status)
      : -1;

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLookupLoading(true);
    try {
      await onLookupOrder(lookupOrderId.trim().toUpperCase(), lookupPhone.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to locate order.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleConfirmWa = async () => {
    if (!activeOrder) return;
    setBusyAction('confirm');
    setError(null);
    setNotice(null);
    try {
      await onConfirmWhatsApp(activeOrder.orderId);
      setNotice('WhatsApp order confirmation verified. Live courier tracking is now active.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm order.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleGoogleAccount = async () => {
    setBusyAction('cloud');
    try {
      if (firebaseUser) {
        await onSignOutGoogle();
      } else {
        await onSignInGoogle();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const customerMessages =
    activeOrder?.whatsappMessages.filter((m) => m.audience === 'customer') ?? [];
  const customerPromptMsg = customerMessages.find(
    (m) => m.eventType === 'awaiting_confirmation'
  );

  return (
    <section
      id="track"
      className="py-20 lg:py-28 border-t border-[var(--border)] bg-[var(--surface)]"
    >
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-10 border-b border-[var(--border)]">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-[0.14em] uppercase text-[var(--text-secondary)] mb-2">
              WhatsApp Order Confirmation · Pan-India Tracking
            </p>
            <h2
              className="font-editorial text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-[var(--text-primary)]"
              style={{ textWrap: 'balance' }}
            >
              Confirm on WhatsApp and track your order live
            </h2>
          </div>

          <div className="text-xs text-[var(--text-secondary)] flex flex-wrap items-center gap-2">
            <span>Razorpay · UPI · COD</span>
            <span aria-hidden="true">·</span>
            <span>BlueDart Insured Delivery</span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 pt-10 items-start">
          {/* Left Column: Customer Order Lookup */}
          <div className="lg:col-span-4 space-y-6">
            <div className="p-6 rounded-xl border border-[var(--border)] bg-[var(--surface-card)] space-y-4">
              <div>
                <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                  Track Your Order
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                  Enter your Order ID and the 10-digit WhatsApp mobile number used at checkout.
                </p>
              </div>

              <form onSubmit={handleLookup} className="space-y-3">
                <input
                  type="text"
                  required
                  value={lookupOrderId}
                  onChange={(e) => setLookupOrderId(e.target.value.toUpperCase())}
                  placeholder="Order ID (e.g. SL-A1B2C3)"
                  className="w-full h-11 px-3.5 text-sm font-tabular rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                />
                <div className="flex gap-2">
                  <span className="h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm font-tabular flex items-center shrink-0">
                    +91
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={10}
                    value={lookupPhone}
                    onChange={(e) =>
                      setLookupPhone(e.target.value.replace(/[^\d]/g, '').slice(0, 10))
                    }
                    placeholder="10-digit WhatsApp Mobile"
                    className="flex-1 min-w-0 h-11 px-3.5 text-sm font-tabular rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="w-full h-11 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{lookupLoading ? 'Searching...' : 'Find My Order'}</span>
                </button>
              </form>

              {orders.length > 0 && (
                <div className="pt-4 border-t border-[var(--border)] space-y-2.5">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Your Orders ({orders.length})
                  </p>
                  <div className="space-y-2">
                    {orders.map((ord) => {
                      const isSelected = activeOrder?.orderId === ord.orderId;
                      return (
                        <button
                          key={ord.orderId}
                          type="button"
                          onClick={() => onSelectOrder(ord.orderId)}
                          className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-[var(--accent)] bg-[var(--surface)]'
                              : 'border-[var(--border)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-sm font-medium">
                            <span className="font-tabular">{ord.orderId}</span>
                            <span className="font-tabular">{formatINR(ord.total)}</span>
                          </div>
                          <div className="text-xs text-[var(--text-secondary)] mt-1 flex items-center justify-between gap-2">
                            <span className="truncate">
                              {ord.items.map((i) => i.name).join(', ')}
                            </span>
                            <span className="shrink-0">
                              {ord.paymentStatus === 'pending_demo'
                                ? 'Demo · Unpaid'
                                : ord.whatsappConfirmed ? 'Tracking Active' : 'Confirm WhatsApp'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-[var(--border)] space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">Google Account</span>
                  <span className="font-medium text-[var(--text-primary)] truncate max-w-[170px]">
                    {firebaseUser ? firebaseUser.email : 'Guest'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busyAction === 'cloud'}
                  onClick={handleGoogleAccount}
                  className="w-full h-9 px-3 rounded-lg border border-[var(--border)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface)] cursor-pointer whitespace-nowrap"
                >
                  {firebaseUser ? 'Sign Out Google' : 'Sign In with Google'}
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Customer WhatsApp Confirmation -> Read-only Live Tracking */}
          <div className="lg:col-span-8 space-y-6">
            {error && (
              <div
                role="alert"
                className="p-4 rounded-xl border border-red-300 dark:border-red-800 bg-[var(--surface-card)] text-xs text-red-700 dark:text-red-400"
              >
                {error}
              </div>
            )}

            {!activeOrder ? (
              <div className="p-8 sm:p-10 rounded-xl border border-[var(--border)] bg-[var(--surface-card)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                <div className="space-y-2 max-w-lg">
                  <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                    <Package className="w-4 h-4 text-[var(--accent-warm)]" />
                    <span>Place an order or look up your Order ID</span>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    Add pieces to your bag, select COD, Card, or Online payment, and verify your
                    PIN code with your WhatsApp number. Once you confirm on WhatsApp, your live
                    delivery milestones appear here.
                  </p>
                </div>
                <a
                  href="#collection"
                  className="h-11 px-5 rounded-lg bg-[var(--accent)] text-[var(--accent-text)] text-sm font-medium inline-flex items-center justify-center whitespace-nowrap shrink-0"
                >
                  Shop Collection
                </a>
              </div>
            ) : (
              <div className="p-6 sm:p-8 rounded-xl border border-[var(--border)] bg-[var(--surface-card)] space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[var(--border)]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)] font-tabular">
                      <span>Order {activeOrder.orderId}</span>
                      <span aria-hidden="true">·</span>
                      <span>{activeOrder.paymentChannelLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>PIN {activeOrder.address.pinCode}</span>
                    </div>
                    <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] mt-1">
                      {activeOrder.whatsappConfirmed
                        ? TRACKING_STAGES[activeTrackingIdx]?.label ?? 'WhatsApp Confirmed'
                        : 'Awaiting WhatsApp Confirmation'}
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-1">
                      {activeOrder.customerName} ({activeOrder.phoneE164}) —{' '}
                      {activeOrder.shippingAddress}
                    </p>
                  </div>

                  <div className="text-left sm:text-right shrink-0">
                    <div className="text-xl font-semibold font-tabular text-[var(--text-primary)]">
                      {formatINR(activeOrder.total)}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] font-tabular mt-0.5">
                      {activeOrder.paymentStatus === 'paid' ? 'Paid' : 'Cash on Delivery'} · Ref{' '}
                      {activeOrder.paymentReference}
                    </div>
                  </div>
                </div>

                {!activeOrder.whatsappConfirmed ? (
                  <div className="p-6 rounded-xl border border-[var(--accent)] bg-[var(--surface)] space-y-4">
                    <div className="flex items-start gap-3">
                      <Lock className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                          Confirm your order on WhatsApp to unlock live tracking
                        </h4>
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          We sent a confirmation message to {activeOrder.phoneE164}. Reply{' '}
                          <strong className="font-tabular">CONFIRM {activeOrder.orderId}</strong>{' '}
                          on WhatsApp or confirm below to begin dispatch tracking.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3">
                      {customerPromptMsg && (
                        <a
                          href={customerPromptMsg.waDeepLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-10 px-4 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] text-xs font-medium inline-flex items-center gap-2 hover:bg-[var(--bg)] whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Open WhatsApp to Confirm</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={busyAction === 'confirm'}
                        onClick={handleConfirmWa}
                        className="h-10 px-5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {busyAction === 'confirm'
                            ? 'Confirming...'
                            : 'I Confirmed in WhatsApp — Unlock Tracking'}
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)] font-tabular">
                      <span>BlueDart Airwaybill: {activeOrder.trackingNumber}</span>
                      <span>ETA: {activeOrder.address.estimatedDelivery}</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                      {TRACKING_STAGES.map((stage, idx) => {
                        const reached = idx <= activeTrackingIdx;
                        const isCurrent = idx === activeTrackingIdx;
                        return (
                          <div
                            key={stage.id}
                            className={`p-3.5 rounded-lg border transition-colors ${
                              isCurrent
                                ? 'border-[var(--accent)] bg-[var(--surface)]'
                                : reached
                                  ? 'border-[var(--border-strong)]'
                                  : 'border-[var(--border)] opacity-55'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <span className="text-xs font-tabular text-[var(--text-secondary)]">
                                0{idx + 1}
                              </span>
                              {reached && (
                                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                              )}
                            </div>
                            <div className="text-xs font-semibold text-[var(--text-primary)]">
                              {stage.label}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)] mt-1 leading-snug">
                              {stage.detail}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {notice && (
                      <p className="text-xs text-[var(--accent)]">{notice}</p>
                    )}
                  </div>
                )}

                {/* Customer WhatsApp Updates Only (Admin alerts never rendered here) */}
                {customerMessages.length > 0 && (
                  <div className="pt-6 border-t border-[var(--border)] space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                      <Truck className="w-4 h-4 text-[var(--accent)]" />
                      <span>Your WhatsApp Updates ({activeOrder.phoneE164})</span>
                    </div>

                    <div className="space-y-3">
                      {customerMessages.map((msg) => (
                        <div
                          key={msg.messageId}
                          className="p-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)] font-tabular">
                            <span>{msg.eventType.replace(/_/g, ' ').toUpperCase()}</span>
                            <span>{new Date(msg.sentAt).toLocaleString('en-IN')}</span>
                          </div>
                          <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed">
                            {msg.body}
                          </pre>
                          <div className="pt-1 flex justify-end">
                            <a
                              href={msg.waDeepLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap"
                            >
                              <span>Open in WhatsApp</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
