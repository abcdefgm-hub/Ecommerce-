import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowUpRight,
  Check,
  Gem,
  Moon,
  ShoppingBag,
  Sun,
} from 'lucide-react';
import {
  CATALOG,
  formatINR,
  type ProductCategory,
  type ProductItem,
} from './lib/catalog';
import {
  signInWithGoogleCloud,
  signOutGoogleCloud,
  subscribeFirebaseAuth,
  syncOrderStatusToFirestore,
  syncOrderToFirestore,
  testConnection,
} from './lib/firebase';
import { initHeroCanvas } from './webgl/heroCanvas';
import type { BagItem, OrderRecord } from './types/store';
import { CheckoutDrawer } from './components/CheckoutDrawer';
import { OrderTrackerSection } from './components/OrderTrackerSection';
import { AdminOrdersPanel } from './components/AdminOrdersPanel';

function ProductImage({
  src,
  alt,
  className = '',
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center bg-[var(--surface)] text-[var(--text-secondary)] p-6 text-center ${className}`}
      >
        <Gem className="w-7 h-7 mb-2 opacity-60" />
        <span className="text-xs font-medium">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductCategory>('all');
  const [spotlightIdx, setSpotlightIdx] = useState<number>(0);

  const [selectedProduct, setSelectedProduct] = useState<ProductItem>(CATALOG[0]);
  const [selectedFinish, setSelectedFinish] = useState<string>(CATALOG[0].finishes[0].label);
  const [selectedSize, setSelectedSize] = useState<string>(
    CATALOG[0].sizes[1] ?? CATALOG[0].sizes[0]
  );
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const [bag, setBag] = useState<BagItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminOrders, setAdminOrders] = useState<OrderRecord[]>([]);
  const [loadingAdminOrders, setLoadingAdminOrders] = useState(false);

  const heroCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const addedTimerRef = useRef<number | null>(null);

  const spotlightPieces = [CATALOG[0], CATALOG[3]];
  const activeSpotlight = spotlightPieces[spotlightIdx] ?? CATALOG[0];

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const fetchAdminOrders = useCallback(async (user: User) => {
    setLoadingAdminOrders(true);
    try {
      const idToken = await user.getIdToken();
      const resp = await fetch('/api/admin/orders', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as { orders?: OrderRecord[] };
      if (Array.isArray(data.orders)) {
        setAdminOrders(data.orders);
      }
    } finally {
      setLoadingAdminOrders(false);
    }
  }, []);

  useEffect(() => {
    const cleanupGl = initHeroCanvas(heroCanvasRef.current);
    void testConnection();

    const unsubAuth = subscribeFirebaseAuth(async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setIsAdmin(false);
        setAdminEmail('');
        setAdminOrders([]);
        return;
      }

      try {
        const idToken = await user.getIdToken();
        const resp = await fetch('/api/admin/session', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data = (await resp.json()) as { isAdmin?: boolean; email?: string };
        if (data.isAdmin && data.email) {
          setIsAdmin(true);
          setAdminEmail(data.email);
          void fetchAdminOrders(user);
        } else {
          setIsAdmin(false);
          setAdminEmail('');
          setAdminOrders([]);
        }
      } catch {
        setIsAdmin(false);
        setAdminEmail('');
        setAdminOrders([]);
      }
    });

    return () => {
      cleanupGl();
      unsubAuth();
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
    };
  }, [fetchAdminOrders]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && drawerOpen) {
        setDrawerOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const handleSelectProduct = (product: ProductItem, scrollToAtelier = true) => {
    setSelectedProduct(product);
    setSelectedFinish(product.finishes[0].label);
    setSelectedSize(product.sizes[0]);
    if (scrollToAtelier) {
      document.getElementById('atelier')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const addItemToBag = (
    product: ProductItem,
    finishLabel: string,
    sizeLabel: string,
    openDrawer: boolean
  ) => {
    setBag((prev) => {
      const idx = prev.findIndex(
        (item) =>
          item.productId === product.id &&
          item.finish === finishLabel &&
          item.size === sizeLabel
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [
        ...prev,
        {
          productId: product.id,
          sku: product.sku,
          name: product.name,
          category: product.category,
          finish: finishLabel,
          size: sizeLabel,
          unitPrice: product.price,
          qty: 1,
          image: product.image,
        },
      ];
    });

    if (openDrawer) {
      setDrawerOpen(true);
    } else {
      setJustAddedId(product.id);
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
      addedTimerRef.current = window.setTimeout(() => {
        setJustAddedId(null);
      }, 1500);
    }
  };

  const updateBagQty = (idx: number, delta: number) => {
    setBag((prev) => {
      const next = [...prev];
      const nextQty = next[idx].qty + delta;
      if (nextQty <= 0) {
        next.splice(idx, 1);
      } else {
        next[idx] = { ...next[idx], qty: nextQty };
      }
      return next;
    });
  };

  const upsertOrder = (ord: OrderRecord) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.orderId === ord.orderId);
      if (exists) {
        return prev.map((o) => (o.orderId === ord.orderId ? ord : o));
      }
      return [ord, ...prev];
    });
    setSelectedOrderId(ord.orderId);
  };

  const handleOrderCreated = (newOrder: OrderRecord) => {
    upsertOrder(newOrder);
    if (isAdmin && firebaseUser) {
      void fetchAdminOrders(firebaseUser);
    }

    if (firebaseUser) {
      const latestMsg = newOrder.whatsappMessages[newOrder.whatsappMessages.length - 1];
      void syncOrderToFirestore({
        orderId: newOrder.orderId,
        customerName: newOrder.customerName,
        phoneE164: newOrder.phoneE164,
        shippingAddress: newOrder.shippingAddress,
        paymentMethod: newOrder.paymentMethod,
        paymentStatus: newOrder.paymentStatus,
        paymentReference: newOrder.paymentReference,
        subtotal: newOrder.subtotal,
        total: newOrder.total,
        status: newOrder.status,
        trackingNumber: newOrder.trackingNumber,
        itemsSummary: newOrder.items
          .map((i) => `${i.qty}x ${i.name} (${i.finish}, ${i.size})`)
          .join(', '),
        latestMessage: latestMsg
          ? {
              messageId: latestMsg.messageId,
              eventType: latestMsg.eventType,
              body: latestMsg.body,
              provider: latestMsg.provider,
              deliveryStatus: latestMsg.deliveryStatus,
            }
          : undefined,
      }).catch(() => {});
    }
  };

  const handleLookupOrder = async (orderId: string, phone: string) => {
    const params = new URLSearchParams({ orderId, phone });
    const resp = await fetch(`/api/orders/track?${params.toString()}`);
    const data = (await resp.json()) as { order?: OrderRecord; error?: string };
    if (!resp.ok || !data.order) {
      throw new Error(data.error || 'Order not found.');
    }
    upsertOrder(data.order);
  };

  const handleConfirmWhatsApp = async (orderId: string) => {
    const target = orders.find((o) => o.orderId === orderId);
    if (!target) return;

    const resp = await fetch(`/api/orders/${encodeURIComponent(orderId)}/confirm-whatsapp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(target.trackingToken ? { 'x-order-token': target.trackingToken } : {}),
      },
      body: JSON.stringify({ phone: target.phoneE164 }),
    });
    const data = (await resp.json()) as { order?: OrderRecord; error?: string };
    if (!resp.ok || !data.order) {
      throw new Error(data.error || 'Unable to confirm order on WhatsApp.');
    }
    upsertOrder(data.order);
    if (isAdmin && firebaseUser) {
      void fetchAdminOrders(firebaseUser);
    }

    if (firebaseUser) {
      const latestMsg = data.order.whatsappMessages[data.order.whatsappMessages.length - 1];
      void syncOrderStatusToFirestore({
        orderId: data.order.orderId,
        phoneE164: data.order.phoneE164,
        status: data.order.status,
        latestMessage: latestMsg
          ? {
              messageId: latestMsg.messageId,
              eventType: latestMsg.eventType,
              body: latestMsg.body,
              provider: latestMsg.provider,
              deliveryStatus: latestMsg.deliveryStatus,
            }
          : undefined,
      }).catch(() => {});
    }
  };

  const handleAdminAdvanceOrder = async (orderId: string) => {
    if (!firebaseUser) return;
    const idToken = await firebaseUser.getIdToken();
    const resp = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/advance`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const data = (await resp.json()) as { order?: OrderRecord; error?: string };
    if (!resp.ok || !data.order) {
      throw new Error(data.error || 'Could not update delivery milestone.');
    }
    const updated = data.order;
    setAdminOrders((prev) => prev.map((o) => (o.orderId === orderId ? updated : o)));
    setOrders((prev) =>
      prev.map((o) =>
        o.orderId === orderId
          ? {
              ...updated,
              shopify: undefined,
              whatsappMessages: updated.whatsappMessages.filter((m) => m.audience !== 'admin'),
            }
          : o
      )
    );
  };

  const handleAdminShopifySync = async (orderId: string) => {
    if (!firebaseUser) return;
    const idToken = await firebaseUser.getIdToken();
    const resp = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/shopify-sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const data = (await resp.json()) as { order?: OrderRecord; error?: string };
    if (!resp.ok || !data.order) {
      throw new Error(data.error || 'Could not sync to Shopify.');
    }
    const updated = data.order;
    setAdminOrders((prev) => prev.map((o) => (o.orderId === orderId ? updated : o)));
  };

  const handleAdminDownloadZip = async () => {
    if (!firebaseUser) return;
    const idToken = await firebaseUser.getIdToken();
    const resp = await fetch('/api/admin/download-zip', {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!resp.ok) {
      let message = 'Could not download project zip.';
      try {
        const errJson = (await resp.json()) as { error?: string };
        if (errJson.error) message = errJson.error;
      } catch {
        // Ignore non-JSON body
      }
      throw new Error(message);
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sora-and-loom-india.zip';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleSignInGoogle = async () => {
    await signInWithGoogleCloud();
  };

  const handleSignOutGoogle = async () => {
    await signOutGoogleCloud();
    setFirebaseUser(null);
    setIsAdmin(false);
    setAdminEmail('');
    setAdminOrders([]);
  };

  const filteredCatalog =
    categoryFilter === 'all'
      ? CATALOG
      : CATALOG.filter((item) => item.category === categoryFilter);

  const totalBagCount = bag.reduce((sum, item) => sum + item.qty, 0);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text-primary)]">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 border-b border-[var(--border)] bg-[var(--glass-bg)] backdrop-blur-md">
        <div className="max-w-[1280px] h-full mx-auto px-5 sm:px-8 lg:px-12 flex items-center justify-between gap-8">
          <a
            href="#hero"
            className="font-editorial text-2xl font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            Sora &amp; Loom
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--text-secondary)]"
          >
            <a
              href="#collection"
              onClick={() => setCategoryFilter('jewellery')}
              className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              Jewellery
            </a>
            <a
              href="#collection"
              onClick={() => setCategoryFilter('clothing')}
              className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              Clothing
            </a>
            <a
              href="#atelier"
              className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              Atelier
            </a>
            <a
              href="#track"
              className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              Track Order
            </a>
          </nav>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="h-10 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span className="font-tabular">Bag · {totalBagCount}</span>
          </button>
        </div>
      </header>

      <main className="flex-1">
        {/* SECTION 1: Storefront Hero */}
        <section
          id="hero"
          className="relative overflow-hidden border-b border-[var(--border)]"
        >
          <canvas
            ref={heroCanvasRef}
            aria-hidden="true"
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          <div className="relative z-10 max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="text-xs font-medium tracking-[0.14em] uppercase text-[var(--text-secondary)]">
                India Atelier · Fine Jewellery &amp; Ready-to-Wear
              </p>

              <h1
                className="font-editorial text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight leading-[1.04] text-[var(--text-primary)]"
                style={{ textWrap: 'balance' }}
              >
                Hallmarked gold vermeil and architectural tailoring, delivered across India.
              </h1>

              <p className="text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed max-w-xl">
                Add pieces straight to your bag with zero login friction. Pay via COD, Card, or
                Online UPI &amp; NetBanking, verify your PIN code, and confirm on WhatsApp to
                unlock live courier tracking.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#collection"
                  className="h-12 px-6 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] text-sm font-medium inline-flex items-center justify-center transition-colors whitespace-nowrap"
                >
                  Shop Collection
                </a>
                <a
                  href="#track"
                  className="h-12 px-6 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--surface)] text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <span>Track Order</span>
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                </a>
              </div>

              <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
                <span>COD, RuPay / Card &amp; UPI</span>
                <span aria-hidden="true">·</span>
                <span>PIN Verified Delivery</span>
                <span aria-hidden="true">·</span>
                <span>WhatsApp Confirmation &amp; Tracking</span>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-4">
              <div className="aspect-[4/3] w-full rounded-xl overflow-hidden border border-[var(--border)] bg-[var(--surface)]">
                <ProductImage
                  src={activeSpotlight.image}
                  alt={activeSpotlight.alt}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                <div>
                  <p className="text-xs uppercase tracking-wider text-[var(--text-secondary)]">
                    {activeSpotlight.category === 'jewellery' ? 'Fine Jewellery' : 'Tailored Apparel'}{' '}
                    · {activeSpotlight.sku}
                  </p>
                  <p className="text-base font-semibold text-[var(--text-primary)] mt-0.5">
                    {activeSpotlight.name} —{' '}
                    <span className="font-tabular">{formatINR(activeSpotlight.price)}</span>
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Hero spotlight pieces"
                  className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] shrink-0"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={spotlightIdx === 0}
                    onClick={() => setSpotlightIdx(0)}
                    className={`h-8 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      spotlightIdx === 0
                        ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Signet Ring
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={spotlightIdx === 1}
                    onClick={() => setSpotlightIdx(1)}
                    className={`h-8 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      spotlightIdx === 1
                        ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Silk Trench
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: Featured Jewellery & Clothing Collection */}
        <section id="collection" className="py-20 lg:py-24">
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-8 border-b border-[var(--border)]">
              <div>
                <p className="text-xs font-medium tracking-[0.14em] uppercase text-[var(--text-secondary)] mb-2">
                  Curated Collection · {filteredCatalog.length} pieces
                </p>
                <h2 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--text-primary)]">
                  Jewellery &amp; Ready-to-Wear
                </h2>
              </div>

              <div
                role="tablist"
                aria-label="Filter collection by category"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] self-start sm:self-auto"
              >
                {(
                  [
                    { id: 'all', label: 'All Pieces' },
                    { id: 'jewellery', label: 'Fine Jewellery' },
                    { id: 'clothing', label: 'Clothing' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={categoryFilter === tab.id}
                    onClick={() => setCategoryFilter(tab.id)}
                    className={`h-9 px-3.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      categoryFilter === tab.id
                        ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7 pt-10">
              {filteredCatalog.map((item) => {
                const isRecentlyAdded = justAddedId === item.id;
                return (
                  <article
                    key={item.id}
                    className="group flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-card)] overflow-hidden transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => handleSelectProduct(item, true)}
                        className="block w-full aspect-[4/3] overflow-hidden bg-[var(--surface)] cursor-pointer"
                      >
                        <ProductImage
                          src={item.image}
                          alt={item.alt}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                      </button>

                      <div className="p-5 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                          <span className="uppercase tracking-wider">
                            {item.category === 'jewellery' ? 'Fine Jewellery' : 'Ready-to-Wear'} ·{' '}
                            {item.sku}
                          </span>
                          {item.badge && (
                            <span className="text-[var(--accent-warm)] font-medium shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </div>

                        <div className="flex items-baseline justify-between gap-3">
                          <h3 className="text-base font-semibold text-[var(--text-primary)] leading-snug">
                            {item.name}
                          </h3>
                          <span className="text-sm font-semibold font-tabular text-[var(--text-primary)] shrink-0">
                            {formatINR(item.price)}
                          </span>
                        </div>

                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          {item.material}
                        </p>
                      </div>
                    </div>

                    <div className="px-5 pb-5 pt-2 flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleSelectProduct(item, true)}
                        className="flex-1 h-10 px-3 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--surface)] text-xs font-medium text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Configure
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          addItemToBag(item, item.finishes[0].label, item.sizes[0], false)
                        }
                        className="flex-1 h-10 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {isRecentlyAdded ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Added</span>
                          </>
                        ) : (
                          <span>Add to Bag</span>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 3: Contiguous Purchase Module (PDP Configurator) */}
        <section
          id="atelier"
          className="py-20 lg:py-24 border-t border-[var(--border)]"
        >
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
              <div className="lg:col-span-7 lg:sticky lg:top-24">
                <div className="aspect-[4/3] w-full rounded-xl overflow-hidden border border-[var(--border)] bg-[var(--surface)]">
                  <ProductImage
                    src={selectedProduct.image}
                    alt={selectedProduct.alt}
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>

              <div className="lg:col-span-5 space-y-6">
                <div>
                  <p className="text-xs font-medium tracking-[0.12em] uppercase text-[var(--text-secondary)]">
                    {selectedProduct.category === 'jewellery' ? 'Fine Jewellery' : 'Ready-to-Wear'}{' '}
                    · {selectedProduct.sku}
                  </p>
                  <h2 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--text-primary)] mt-1">
                    {selectedProduct.name}
                  </h2>
                  <p className="text-xl font-semibold font-tabular text-[var(--text-primary)] mt-2">
                    {formatINR(selectedProduct.price)}
                  </p>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed mt-3">
                    {selectedProduct.subtitle}
                  </p>
                </div>

                {/* Finish / Color Selector */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text-secondary)]">
                      Finish / Color
                    </span>
                    <span className="text-[var(--text-primary)] font-medium">
                      {selectedFinish}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedProduct.finishes.map((variant) => {
                      const active = selectedFinish === variant.label;
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => setSelectedFinish(variant.label)}
                          className={`h-10 px-3.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--surface)] text-[var(--text-primary)]'
                              : 'border-[var(--border)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {variant.swatchHex && (
                            <span
                              className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: variant.swatchHex }}
                            />
                          )}
                          <span>{variant.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Size / Length Selector */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text-secondary)]">
                      {selectedProduct.category === 'jewellery'
                        ? 'Indian Ring / Chain Size'
                        : 'Garment Size'}
                    </span>
                    <span className="font-tabular text-[var(--text-primary)] font-medium">
                      {selectedSize}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedProduct.sizes.map((sizeOption) => {
                      const active = selectedSize === sizeOption;
                      return (
                        <button
                          key={sizeOption}
                          type="button"
                          onClick={() => setSelectedSize(sizeOption)}
                          className={`h-10 min-w-[58px] px-3.5 rounded-lg border text-xs font-medium font-tabular transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--surface)] text-[var(--text-primary)]'
                              : 'border-[var(--border)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {sizeOption}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-[var(--border)] divide-y divide-[var(--border)] text-xs">
                  <div className="py-3 flex justify-between gap-4">
                    <span className="text-[var(--text-secondary)]">Material</span>
                    <span className="text-right font-medium text-[var(--text-primary)]">
                      {selectedProduct.material}
                    </span>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <span className="text-[var(--text-secondary)]">Craftsmanship</span>
                    <span className="text-right text-[var(--text-primary)] max-w-[260px]">
                      {selectedProduct.craftDetail}
                    </span>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <span className="text-[var(--text-secondary)]">Checkout &amp; Alerts</span>
                    <span className="text-right font-medium text-[var(--text-primary)]">
                      COD, Card, UPI · WhatsApp confirmed
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    addItemToBag(selectedProduct, selectedFinish, selectedSize, true)
                  }
                  className="w-full h-12 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  <span className="font-tabular">
                    Add to Bag — {formatINR(selectedProduct.price)}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: Customer WhatsApp Confirmation & Tracking */}
        <OrderTrackerSection
          orders={orders}
          selectedOrderId={selectedOrderId}
          onSelectOrder={setSelectedOrderId}
          onLookupOrder={handleLookupOrder}
          onConfirmWhatsApp={handleConfirmWhatsApp}
          firebaseUser={firebaseUser}
          onSignInGoogle={handleSignInGoogle}
          onSignOutGoogle={handleSignOutGoogle}
        />

        {/* Automatic Admin Console: rendered ONLY when verified admin Gmail is signed in */}
        {isAdmin && firebaseUser && (
          <AdminOrdersPanel
            adminEmail={adminEmail}
            orders={adminOrders}
            loading={loadingAdminOrders}
            onRefresh={() => fetchAdminOrders(firebaseUser)}
            onAdvanceOrder={handleAdminAdvanceOrder}
            onShopifySync={handleAdminShopifySync}
            onDownloadZip={handleAdminDownloadZip}
            onSignOut={handleSignOutGoogle}
          />
        )}
      </main>

      <footer className="border-t border-[var(--border)] py-7">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center gap-3">
            <span className="font-editorial text-lg font-semibold text-[var(--text-primary)]">
              Sora &amp; Loom
            </span>
            <span aria-hidden="true">·</span>
            <span>Jaipur &amp; Mumbai · Fine Jewellery &amp; Apparel</span>
          </div>

          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              className="h-9 px-3 rounded-lg border border-[var(--border)] hover:border-[var(--border-strong)] inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
            >
              {theme === 'light' ? (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  <span>Dark Mode</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  <span>Light Mode</span>
                </>
              )}
            </button>
            <span>© 2026 Sora &amp; Loom India</span>
          </div>
        </div>
      </footer>

      <CheckoutDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        bag={bag}
        onUpdateQty={updateBagQty}
        onClearBag={() => setBag([])}
        onOrderCreated={handleOrderCreated}
        onOrderUpdated={upsertOrder}
        onJumpToTracker={(orderId) => {
          setSelectedOrderId(orderId);
          document.getElementById('track')?.scrollIntoView({ behavior: 'smooth' });
        }}
      />
    </div>
  );
}
