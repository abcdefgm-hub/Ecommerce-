export type ProductCategory = 'jewellery' | 'clothing';

// Resolve product photography through Vite's asset graph so production builds
// emit fingerprinted URLs instead of broken /src/... development paths.
const productImageFiles = import.meta.glob('../assets/images/*.jpg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

function productImage(filename: string): string {
  return productImageFiles[`../assets/images/${filename}`] ?? '/images/product-image-unavailable.svg';
}

export interface ProductVariant {
  id: string;
  label: string;
  swatchHex?: string;
}

export interface ProductItem {
  id: string;
  sku: string;
  category: ProductCategory;
  name: string;
  subtitle: string;
  price: number;
  material: string;
  craftDetail: string;
  leadTime: string;
  image: string;
  alt: string;
  finishes: ProductVariant[];
  sizes: string[];
  badge?: string;
}

export const FREE_SHIPPING_THRESHOLD_INR = 15000;
export const SHIPPING_FEE_INR = 299;

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Delhi NCR',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu & Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

export const CATALOG: ProductItem[] = [
  {
    id: 'solstice-signet',
    sku: 'JW-SOL-01',
    category: 'jewellery',
    name: 'Solstice 22k Vermeil Signet Ring',
    subtitle: 'Architectural brushed face in 22k gold vermeil over hallmarked 925 sterling silver',
    price: 14900,
    material: '2.5-micron 22k gold over BIS 925 silver',
    craftDetail: 'Hand-satin brushed bezel crafted in Jaipur with comfort-fit interior shank.',
    leadTime: 'Dispatches in 24 hours',
    image: productImage('jewellery_signet_ring_1797513699801.jpg'),
    alt: '22k brushed gold vermeil signet ring resting on pale limestone',
    finishes: [
      { id: '22k-gold', label: '22k Brushed Gold', swatchHex: '#C5A059' },
      { id: 'sterling', label: '925 Sterling Silver', swatchHex: '#C6C9CC' },
    ],
    sizes: ['IND 12', 'IND 14', 'IND 16', 'IND 18'],
    badge: 'BIS Hallmarked',
  },
  {
    id: 'kintsugi-pearl-drops',
    sku: 'JW-KIN-02',
    category: 'jewellery',
    name: 'Kintsugi Baroque Pearl Drops',
    subtitle: 'Sculptural 18k gold ear wires cradling luminous freshwater baroque pearls',
    price: 19500,
    material: 'Solid 18k gold & AAA freshwater pearl',
    craftDetail: 'Each organic pearl is individually bezel-cupped to preserve natural lustre.',
    leadTime: 'Dispatches in 24 hours',
    image: productImage('jewellery_pearl_earrings_1797513699593.jpg'),
    alt: 'Sculptural 18k gold drop earrings with luminous freshwater baroque pearls on travertine',
    finishes: [
      { id: 'warm-gold', label: '18k Warm Gold', swatchHex: '#D1AA66' },
      { id: 'white-gold', label: '18k White Gold', swatchHex: '#D9DCE0' },
    ],
    sizes: ['One Size'],
    badge: 'Limited Edition',
  },
  {
    id: 'aurelia-herringbone',
    sku: 'JW-AUR-03',
    category: 'jewellery',
    name: 'Aurelia Herringbone Collar',
    subtitle: 'Fluid diamond-cut flat snake chain engineered to drape smoothly at the collarbone',
    price: 24900,
    material: '22k gold vermeil over sterling silver',
    craftDetail: 'Micro-hinged flat links catch ambient light cleanly without kinking.',
    leadTime: 'Dispatches in 24 hours',
    image: productImage('jewellery_herringbone_chain_1797513701191.jpg'),
    alt: 'Fluid 22k gold herringbone flat collar chain necklace coiled on warm ivory stone',
    finishes: [
      { id: '22k-gold', label: '22k Gold', swatchHex: '#C5A059' },
      { id: 'rose-gold', label: '18k Rose Gold', swatchHex: '#C98E7B' },
    ],
    sizes: ['16 in', '18 in', '20 in'],
  },
  {
    id: 'atelier-silk-trench',
    sku: 'CL-TRN-04',
    category: 'clothing',
    name: 'Atelier Raw Silk Trench',
    subtitle: 'Double-breasted tailored coat woven in heavyweight Mysuru mulberry silk and linen',
    price: 34500,
    material: '62% Mulberry silk, 38% Handloom flax',
    craftDetail: 'Horn buttons, French-seamed interior lining, and removable waist belt.',
    leadTime: 'Ships within 48 hours',
    image: productImage('clothing_silk_trench_1797513700571.jpg'),
    alt: 'Tailored stone-beige heavyweight mulberry silk-linen trench coat on walnut hanger',
    finishes: [
      { id: 'warm-stone', label: 'Warm Stone', swatchHex: '#C8BFA8' },
      { id: 'obsidian', label: 'Obsidian', swatchHex: '#232422' },
      { id: 'moss', label: 'Deep Moss', swatchHex: '#465242' },
    ],
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
    badge: 'Atelier Tailored',
  },
  {
    id: 'merino-boucle-cardigan',
    sku: 'CL-MRN-05',
    category: 'clothing',
    name: 'Merino Bouclé Knit Cardigan',
    subtitle: 'Lofty double-faced extrafine merino knit with tortoiseshell corozo buttons',
    price: 21500,
    material: '100% RWS Extrafine Merino Wool',
    craftDetail: '5-gauge textured bouclé yarn for effortless Indian evening layering.',
    leadTime: 'Ships within 24 hours',
    image: productImage('clothing_merino_cardigan_1797513701141.jpg'),
    alt: 'Textured oat-ivory extrafine merino wool boucle knit cardigan folded on limestone',
    finishes: [
      { id: 'oat-ivory', label: 'Oat Ivory', swatchHex: '#E5DFD2' },
      { id: 'charcoal', label: 'Charcoal', swatchHex: '#353736' },
    ],
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
  },
  {
    id: 'pleated-linen-trouser',
    sku: 'CL-LNT-06',
    category: 'clothing',
    name: 'Tailored Pleated Linen Trouser',
    subtitle: 'High-rise double-pleat wide trouser tailored for breathable all-season wear',
    price: 16900,
    material: '100% Heavyweight Pure Flax Linen',
    craftDetail: 'Extended tab waistband, corozo closures, and breathable bemberg half-lining.',
    leadTime: 'Ships within 24 hours',
    image: productImage('clothing_linen_trouser_1797513702384.jpg'),
    alt: 'Tailored wide-leg pleated flax linen trousers in slate-taupe in daylight studio',
    finishes: [
      { id: 'slate-taupe', label: 'Slate Taupe', swatchHex: '#7A746E' },
      { id: 'sand', label: 'Raw Sand', swatchHex: '#D1C7B7' },
    ],
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
  },
];

export type OrderStage =
  | 'awaiting_whatsapp_confirmation'
  | 'confirmed'
  | 'crafted'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered';

export const TRACKING_STAGES: {
  id: Exclude<OrderStage, 'awaiting_whatsapp_confirmation'>;
  label: string;
  detail: string;
}[] = [
  {
    id: 'confirmed',
    label: 'WhatsApp Confirmed',
    detail: 'Customer confirmed on WhatsApp & order locked for dispatch',
  },
  {
    id: 'crafted',
    label: 'Atelier Inspection',
    detail: 'BIS hallmarking, steam-press & linen dust-bag packing',
  },
  {
    id: 'shipped',
    label: 'Shipped (BlueDart Air)',
    detail: 'Dispatched with insured pan-India airwaybill',
  },
  {
    id: 'out_for_delivery',
    label: 'Out for Delivery',
    detail: 'Courier partner en route to your PIN code today',
  },
  {
    id: 'delivered',
    label: 'Delivered',
    detail: 'Received & verified at delivery address',
  },
];
