import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Globe,
  Lock,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import {
  FREE_SHIPPING_THRESHOLD_INR,
  INDIAN_STATES,
  SHIPPING_FEE_INR,
  formatINR,
} from '../lib/catalog';
import type {
  BagItem,
  OnlineChannel,
  OrderRecord,
  PaymentMethod,
} from '../types/store';

interface CheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
  bag: BagItem[];
  onUpdateQty: (idx: number, delta: number) => void;
  onClearBag: () => void;
  onOrderCreated: (order: OrderRecord) => void;
  onOrderUpdated: (order: OrderRecord) => void;
  onJumpToTracker: (orderId: string) => void;
}

const PAYMENT_OPTIONS: {
  id: PaymentMethod;
  title: string;
  subtitle: string;
}[] = [
  { id: 'cod', title: 'COD', subtitle: 'Cash or UPI QR on delivery' },
  { id: 'card', title: 'Card', subtitle: 'RuPay, Visa, Mastercard' },
  { id: 'online', title: 'Online', subtitle: 'UPI, GPay, PhonePe, NetBanking' },
];

const INDIAN_BANKS = ['HDFC Bank', 'ICICI Bank', 'State Bank of India', 'Axis Bank', 'Kotak Mahindra'];
const ONLINE_WALLETS = ['PhonePe', 'Google Pay', 'Paytm', 'Amazon Pay'];

export function CheckoutDrawer({
  open,
  onClose,
  bag,
  onUpdateQty,
  onClearBag,
  onOrderCreated,
  onOrderUpdated,
  onJumpToTracker,
}: CheckoutDrawerProps) {
  const [step, setStep] = useState<'bag' | 'payment' | 'address' | 'placed'>('bag');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('online');
  const [cardNetwork, setCardNetwork] = useState<'RuPay' | 'Visa' | 'Mastercard'>('RuPay');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [onlineChannel, setOnlineChannel] = useState<OnlineChannel>('upi');
  const [upiId, setUpiId] = useState('');
  const [selectedBank, setSelectedBank] = useState(INDIAN_BANKS[0]);
  const [selectedWallet, setSelectedWallet] = useState(ONLINE_WALLETS[0]);

  const [fullName, setFullName] = useState('');
  const [mobile10, setMobile10] = useState('');
  const [streetLine, setStreetLine] = useState('');
  const [landmark, setLandmark] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('Maharashtra');
  const [pinCode, setPinCode] = useState('');
  const [pinVerification, setPinVerification] = useState<{
    pinCode: string;
    postalRegion: string;
    estimatedDelivery: string;
  } | null>(null);

  const [verifyingPin, setVerifyingPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingWa, setConfirmingWa] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placedOrder, setPlacedOrder] = useState<OrderRecord | null>(null);

  const subtotal = bag.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
  const shippingFee =
    subtotal >= FREE_SHIPPING_THRESHOLD_INR || subtotal === 0 ? 0 : SHIPPING_FEE_INR;
  const total = subtotal + shippingFee;

  const handleClose = () => {
    if (step === 'placed') {
      setStep('bag');
      setPlacedOrder(null);
    }
    setError(null);
    onClose();
  };

  const validatePaymentStep = (): boolean => {
    setError(null);
    if (paymentMethod === 'card') {
      const digits = cardNumber.replace(/\s+/g, '');
      if (!/^\d{12,19}$/.test(digits)) {
        setError('Enter a valid 12–19 digit RuPay, Visa, or Mastercard number.');
        return false;
      }
      if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(cardExpiry.trim())) {
        setError('Enter card expiry in MM/YY format.');
        return false;
      }
      if (!/^\d{3,4}$/.test(cardCvc.trim())) {
        setError('Enter a valid 3 or 4 digit CVV.');
        return false;
      }
    } else if (paymentMethod === 'online' && onlineChannel === 'upi') {
      if (!/^[\w.\-]{2,64}@[a-zA-Z]{2,32}$/.test(upiId.trim())) {
        setError('Enter a valid UPI ID (e.g. priya@okicici or 9876543210@ybl).');
        return false;
      }
    }
    return true;
  };

  const handleVerifyPin = async (pinValue: string) => {
    const cleanPin = pinValue.trim();
    setError(null);
    if (!/^[1-9][0-9]{5}$/.test(cleanPin)) {
      setPinVerification(null);
      setError('Enter a valid 6-digit Indian PIN code.');
      return null;
    }

    setVerifyingPin(true);
    try {
      const resp = await fetch('/api/address/verify-pincode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pinCode: cleanPin }),
      });
      const data = (await resp.json()) as {
        valid?: boolean;
        pinCode?: string;
        postalRegion?: string;
        estimatedDelivery?: string;
        error?: string;
      };
      if (!resp.ok || !data.valid || !data.pinCode) {
        setPinVerification(null);
        setError(data.error || 'Could not verify PIN code.');
        return null;
      }
      const verified = {
        pinCode: data.pinCode,
        postalRegion: data.postalRegion ?? 'Pan-India Serviceable',
        estimatedDelivery: data.estimatedDelivery ?? '2–4 business days',
      };
      setPinVerification(verified);
      return verified;
    } catch {
      setError('Network error while checking PIN serviceability.');
      return null;
    } finally {
      setVerifyingPin(false);
    }
  };

  const handlePlaceOrder = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Enter recipient full name.');
      return;
    }
    const cleanMobile = mobile10.replace(/[^\d]/g, '');
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setError('A valid 10-digit WhatsApp mobile number is required to confirm and track your order.');
      return;
    }
    if (streetLine.trim().length < 6 || city.trim().length < 2) {
      setError('Enter complete house/street address and city.');
      return;
    }

    let verifiedPin = pinVerification;
    if (!verifiedPin || verifiedPin.pinCode !== pinCode.trim()) {
      verifiedPin = await handleVerifyPin(pinCode);
      if (!verifiedPin) return;
    }

    setSubmitting(true);
    try {
      const payloadItems = bag.map((item) => ({
        productId: item.productId,
        finish: item.finish,
        size: item.size,
        qty: item.qty,
      }));

      const intentResp = await fetch('/api/payments/create-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentMethod,
          items: payloadItems,
        }),
      });
      const intentData = (await intentResp.json()) as { intentId?: string; error?: string };
      if (!intentResp.ok || !intentData.intentId) {
        setError(intentData.error || 'Could not initialize payment gateway.');
        return;
      }

      const cleanCard = cardNumber.replace(/\s+/g, '');
      const confirmResp = await fetch('/api/payments/confirm-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentMethod,
          intentId: intentData.intentId,
          paymentDetail:
            paymentMethod === 'card'
              ? {
                  network: cardNetwork,
                  last4: cleanCard.slice(-4),
                  expiry: cardExpiry.trim(),
                }
              : paymentMethod === 'online'
                ? {
                    onlineType: onlineChannel,
                    upiId: upiId.trim(),
                    bank: selectedBank,
                    wallet: selectedWallet,
                  }
                : {},
          address: {
            fullName: fullName.trim(),
            phone: cleanMobile,
            streetLine: streetLine.trim(),
            landmark: landmark.trim(),
            city: city.trim(),
            state: stateName,
            pinCode: verifiedPin.pinCode,
          },
          items: payloadItems,
        }),
      });

      const confirmData = (await confirmResp.json()) as {
        order?: OrderRecord;
        error?: string;
      };
      if (!confirmResp.ok || !confirmData.order) {
        setError(confirmData.error || 'Unable to complete order.');
        return;
      }

      setPlacedOrder(confirmData.order);
      onOrderCreated(confirmData.order);
      onClearBag();
      setStep('placed');
    } catch {
      setError('Network error while placing your order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmWhatsApp = async () => {
    if (!placedOrder) return;
    setConfirmingWa(true);
    setError(null);
    try {
      const resp = await fetch(
        `/api/orders/${encodeURIComponent(placedOrder.orderId)}/confirm-whatsapp`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(placedOrder.trackingToken
              ? { 'x-order-token': placedOrder.trackingToken }
              : {}),
          },
          body: JSON.stringify({ phone: placedOrder.phoneE164 }),
        }
      );
      const data = (await resp.json()) as { order?: OrderRecord; error?: string };
      if (!resp.ok || !data.order) {
        setError(data.error || 'Could not confirm order on WhatsApp.');
        return;
      }
      setPlacedOrder(data.order);
      onOrderUpdated(data.order);
    } catch {
      setError('Network error confirming WhatsApp status.');
    } finally {
      setConfirmingWa(false);
    }
  };

  if (!open) return null;

  const customerPromptMsg = placedOrder?.whatsappMessages.find(
    (m) => m.audience === 'customer' && m.eventType === 'awaiting_confirmation'
  );
  const customerConfirmedMsg = placedOrder?.whatsappMessages.find(
    (m) => m.audience === 'customer' && m.eventType === 'order_confirmed'
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
        onClick={handleClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Shopping Bag and Indian Checkout"
        className="relative z-10 w-full max-w-[480px] h-full bg-[var(--surface-card)] text-[var(--text-primary)] border-l border-[var(--border)] flex flex-col shadow-2xl"
      >
        <header className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
          <div>
            <h2 className="text-lg font-semibold">
              {step === 'bag'
                ? 'Your Bag'
                : step === 'payment'
                  ? '1. Payment Method'
                  : step === 'address'
                    ? '2. Address & WhatsApp Verification'
                    : placedOrder?.whatsappConfirmed
                      ? 'Order Confirmed'
                      : 'Confirm Order on WhatsApp'}
            </h2>
            {(step === 'payment' || step === 'address') && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(step === 'address' ? 'payment' : 'bag');
                }}
                className="text-xs text-[var(--text-secondary)] underline hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer mt-0.5"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>{step === 'address' ? 'Back to Payment' : 'Back to Bag'}</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close drawer"
            className="w-10 h-10 rounded-lg border border-[var(--border)] flex items-center justify-center hover:bg-[var(--surface)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-6">
          {step === 'placed' && placedOrder ? (
            <div className="space-y-5">
              <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] font-tabular">
                  <span>Order {placedOrder.orderId}</span>
                  <span>{placedOrder.paymentGateway}</span>
                </div>
                <div className="text-lg font-semibold font-tabular">
                  {formatINR(placedOrder.total)} · {placedOrder.paymentChannelLabel}
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Deliver to {placedOrder.customerName} ({placedOrder.phoneE164}) —{' '}
                  {placedOrder.shippingAddress}
                </p>
              </div>

              {/* Customer WhatsApp Confirmation Step (Admin alerts are private to Admin Mode) */}
              <div className="p-4 rounded-xl border border-[var(--accent)] bg-[var(--surface)] space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <span className="inline-flex items-center gap-1.5">
                    {placedOrder.whatsappConfirmed ? (
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                    ) : (
                      <MessageCircle className="w-4 h-4 text-[var(--accent)]" />
                    )}
                    <span>
                      {placedOrder.whatsappConfirmed
                        ? 'WhatsApp Confirmation Received'
                        : 'Confirm Your Order via WhatsApp'}
                    </span>
                  </span>
                  <span className="font-tabular text-[var(--text-secondary)]">
                    {placedOrder.phoneE164}
                  </span>
                </div>

                <pre className="whitespace-pre-wrap font-sans text-xs text-[var(--text-primary)] leading-relaxed bg-[var(--surface-card)] p-3 rounded-lg border border-[var(--border)]">
                  {(customerConfirmedMsg ?? customerPromptMsg)?.body}
                </pre>

                {error && (
                  <p className="text-xs text-red-700 dark:text-red-400" role="alert">
                    {error}
                  </p>
                )}

                {!placedOrder.whatsappConfirmed ? (
                  <div className="space-y-2.5 pt-1">
                    {customerPromptMsg && (
                      <a
                        href={customerPromptMsg.waDeepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full h-10 px-4 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] text-xs font-medium inline-flex items-center justify-center gap-2 hover:bg-[var(--bg)]"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Open WhatsApp &amp; Reply CONFIRM</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={confirmingWa}
                      onClick={handleConfirmWhatsApp}
                      className="w-full h-11 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {confirmingWa
                          ? 'Confirming WhatsApp Reply...'
                          : 'I Confirmed on WhatsApp — Track Order'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const id = placedOrder.orderId;
                      handleClose();
                      onJumpToTracker(id);
                    }}
                    className="w-full h-11 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Truck className="w-4 h-4" />
                    <span>Track Your Order Live</span>
                  </button>
                )}
              </div>
            </div>
          ) : bag.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-4 py-12">
              <p className="text-sm text-[var(--text-secondary)]">Your bag is currently empty.</p>
              <a
                href="#collection"
                onClick={handleClose}
                className="h-10 px-5 rounded-lg bg-[var(--accent)] text-[var(--accent-text)] text-sm font-medium inline-flex items-center"
              >
                Explore Jewellery &amp; Clothing
              </a>
            </div>
          ) : step === 'bag' ? (
            <div className="space-y-4">
              {bag.map((item, idx) => (
                <div
                  key={`${item.productId}-${item.finish}-${item.size}`}
                  className="flex gap-4 pb-4 border-b border-[var(--border)]"
                >
                  <img
                    src={item.image}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    className="w-20 h-16 object-cover rounded-lg border border-[var(--border)] shrink-0 bg-[var(--surface)]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold truncate">{item.name}</h3>
                      <span className="text-sm font-tabular shrink-0">
                        {formatINR(item.unitPrice * item.qty)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      {item.finish} · {item.size}
                    </p>
                    <div className="flex items-center gap-2.5 mt-3">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() => onUpdateQty(idx, -1)}
                        className="w-7 h-7 rounded-md border border-[var(--border)] flex items-center justify-center hover:bg-[var(--surface)] cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-tabular w-5 text-center">{item.qty}</span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() => onUpdateQty(idx, 1)}
                        className="w-7 h-7 rounded-md border border-[var(--border)] flex items-center justify-center hover:bg-[var(--surface)] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : step === 'payment' ? (
            <div className="space-y-5">
              <div>
                <p className="text-xs text-[var(--text-secondary)] mb-3">
                  Choose your Indian payment option. No login code required.
                </p>
                <div className="grid grid-cols-3 gap-2.5">
                  {PAYMENT_OPTIONS.map((opt) => {
                    const active = paymentMethod === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setPaymentMethod(opt.id);
                          setError(null);
                        }}
                        className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--surface)]'
                            : 'border-[var(--border)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          {opt.id === 'cod' && <Banknote className="w-3.5 h-3.5 shrink-0" />}
                          {opt.id === 'card' && <CreditCard className="w-3.5 h-3.5 shrink-0" />}
                          {opt.id === 'online' && <Globe className="w-3.5 h-3.5 shrink-0" />}
                          <span>{opt.title}</span>
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] mt-1 leading-snug">
                          {opt.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {paymentMethod === 'cod' && (
                <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] space-y-1.5 text-xs text-[var(--text-secondary)]">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Cash on Delivery (COD) — Zero Extra Fee
                  </p>
                  <p className="leading-relaxed">
                    Pay {formatINR(total)} by cash or doorstep UPI scan upon delivery. You will
                    enter your mandatory WhatsApp number next to confirm your order.
                  </p>
                </div>
              )}

              {paymentMethod === 'card' && (
                <div className="p-4 rounded-xl border border-[var(--border)] space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">Card Network</span>
                    <div className="flex gap-1.5">
                      {(['RuPay', 'Visa', 'Mastercard'] as const).map((net) => (
                        <button
                          key={net}
                          type="button"
                          onClick={() => setCardNetwork(net)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                            cardNetwork === net
                              ? 'border-[var(--accent)] bg-[var(--surface)] text-[var(--text-primary)]'
                              : 'border-[var(--border)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {net}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value.slice(0, 19))}
                    placeholder="Card Number (e.g. 4242 4242 4242 4242)"
                    className="w-full h-11 px-3.5 text-sm font-tabular rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(e.target.value.slice(0, 5))}
                      placeholder="MM/YY"
                      className="w-full h-11 px-3.5 text-sm font-tabular rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      value={cardCvc}
                      onChange={(e) =>
                        setCardCvc(e.target.value.replace(/[^\d]/g, '').slice(0, 4))
                      }
                      placeholder="CVV"
                      className="w-full h-11 px-3.5 text-sm font-tabular rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>
              )}

              {paymentMethod === 'online' && (
                <div className="p-4 rounded-xl border border-[var(--border)] space-y-3">
                  <div className="flex gap-1 p-1 rounded-lg bg-[var(--surface)] border border-[var(--border)]">
                    {(
                      [
                        { id: 'upi', label: 'UPI (GPay / PhonePe)' },
                        { id: 'netbanking', label: 'NetBanking' },
                        { id: 'wallet', label: 'Wallets' },
                      ] as const
                    ).map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          setOnlineChannel(ch.id);
                          setError(null);
                        }}
                        className={`flex-1 h-8 px-2 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                          onlineChannel === ch.id
                            ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-xs'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {ch.label}
                      </button>
                    ))}
                  </div>

                  {onlineChannel === 'upi' && (
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="Enter UPI ID (e.g. priya@okicici or 9876543210@ybl)"
                        className="w-full h-11 px-3.5 text-sm font-tabular rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                      />
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Supports BHIM UPI, Google Pay, PhonePe, and Paytm via Razorpay / Cashfree.
                      </p>
                    </div>
                  )}

                  {onlineChannel === 'netbanking' && (
                    <select
                      aria-label="Select Indian Bank"
                      value={selectedBank}
                      onChange={(e) => setSelectedBank(e.target.value)}
                      className="w-full h-11 px-3 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      {INDIAN_BANKS.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </select>
                  )}

                  {onlineChannel === 'wallet' && (
                    <select
                      aria-label="Select Indian Digital Wallet"
                      value={selectedWallet}
                      onChange={(e) => setSelectedWallet(e.target.value)}
                      className="w-full h-11 px-3 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      {ONLINE_WALLETS.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {error && (
                <p className="text-xs text-red-700 dark:text-red-400" role="alert">
                  {error}
                </p>
              )}
            </div>
          ) : (
            <form id="address-verify-form" onSubmit={handlePlaceOrder} className="space-y-4">
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center justify-between text-xs">
                <span className="text-[var(--text-secondary)]">Selected Payment</span>
                <span className="font-semibold uppercase">
                  {paymentMethod} · {formatINR(total)}
                </span>
              </div>

              <div className="space-y-3">
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Recipient Full Name"
                  maxLength={100}
                  className="w-full h-11 px-3.5 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                />

                <div>
                  <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                    WhatsApp Mobile Number (Required for Order Confirmation)
                  </label>
                  <div className="flex gap-2">
                    <span className="h-11 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm font-tabular flex items-center shrink-0">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      maxLength={10}
                      value={mobile10}
                      onChange={(e) => setMobile10(e.target.value.replace(/[^\d]/g, '').slice(0, 10))}
                      placeholder="10-digit WhatsApp Number"
                      className="flex-1 min-w-0 h-11 px-3.5 text-sm font-tabular rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-1">
                    Mandatory: you will receive a WhatsApp message to confirm your order and unlock tracking.
                  </p>
                </div>

                <input
                  type="text"
                  required
                  value={streetLine}
                  onChange={(e) => setStreetLine(e.target.value)}
                  placeholder="Flat / House No., Building, Street"
                  maxLength={140}
                  className="w-full h-11 px-3.5 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                />

                <input
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder="Landmark / Locality (Optional)"
                  maxLength={80}
                  className="w-full h-11 px-3.5 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                />

                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City / District"
                    maxLength={60}
                    className="w-full h-11 px-3.5 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <select
                    aria-label="Indian State"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="w-full h-11 px-3 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      maxLength={6}
                      value={pinCode}
                      onChange={(e) => {
                        const next = e.target.value.replace(/[^\d]/g, '').slice(0, 6);
                        setPinCode(next);
                        if (pinVerification && pinVerification.pinCode !== next) {
                          setPinVerification(null);
                        }
                      }}
                      placeholder="6-digit PIN Code (e.g. 400001)"
                      className="flex-1 min-w-0 h-11 px-3.5 text-sm font-tabular rounded-lg border border-[var(--border)] bg-[var(--surface-card)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      disabled={verifyingPin}
                      onClick={() => void handleVerifyPin(pinCode)}
                      className="h-11 px-4 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--surface)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>{verifyingPin ? 'Checking...' : 'Verify PIN'}</span>
                    </button>
                  </div>

                  {pinVerification && (
                    <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs space-y-0.5">
                      <div className="flex items-center gap-1.5 font-medium text-[var(--accent)]">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>PIN {pinVerification.pinCode} Verified · COD &amp; Express Eligible</span>
                      </div>
                      <p className="text-[var(--text-secondary)]">
                        {pinVerification.postalRegion} · ETA {pinVerification.estimatedDelivery}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {error && (
                <p className="text-xs text-red-700 dark:text-red-400" role="alert">
                  {error}
                </p>
              )}
            </form>
          )}
        </div>

        {bag.length > 0 && step !== 'placed' && (
          <footer className="p-6 border-t border-[var(--border)] space-y-4 bg-[var(--surface)]">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Subtotal</span>
                <span className="font-tabular">{formatINR(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Insured Pan-India Express</span>
                <span className="font-tabular">
                  {shippingFee === 0 ? 'Complimentary' : formatINR(shippingFee)}
                </span>
              </div>
              <div className="flex justify-between font-semibold text-base pt-2 border-t border-[var(--border)]">
                <span>Total (Incl. GST)</span>
                <span className="font-tabular">{formatINR(total)}</span>
              </div>
            </div>

            {step === 'bag' && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep('payment');
                }}
                className="w-full h-12 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Select Payment (COD / Card / Online)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {step === 'payment' && (
              <button
                type="button"
                onClick={() => {
                  if (validatePaymentStep()) {
                    setStep('address');
                  }
                }}
                className="w-full h-12 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Continue to Address &amp; WhatsApp</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {step === 'address' && (
              <button
                type="submit"
                form="address-verify-form"
                disabled={submitting}
                className="w-full h-12 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Processing Order...'
                    : paymentMethod === 'cod'
                      ? `Place COD Order — ${formatINR(total)}`
                      : `Pay ${formatINR(total)} & Place Order`}
                </span>
              </button>
            )}
          </footer>
        )}
      </aside>
    </div>
  );
}
