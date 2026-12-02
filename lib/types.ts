import type { ShippingRates } from './shipping';
import type { L10n } from './i18n';

/** Row shapes of the database (supabase/migrations/0001_init.sql). */

export type HomeBlock = 'tiles' | 'featured' | 'sections' | 'house' | 'story' | 'events' | 'instagram' | 'newsletter' | 'contact';

/** One square under the homepage photo: a photo that opens a piece (named under the photo) or a collection section. */
export interface HomeTile {
  image_url: string | null;
  section_id: string | null;
  piece_id?: string | null;
}

/** Colour of the header logo: as drawn (dark brown), black, or gold (diamond and letters). */
export type HeaderLogo = 'ink' | 'black' | 'brown-gold';

export interface Settings {
  whatsapp_number: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  instagram_handle: string;
  currency: string;
  shop_enabled: boolean;
  press_enabled: boolean;
  events_enabled: boolean;
  shipping_flat: number;
  free_shipping_from: number | null;
  ship_to: string[];
  /** Shipping per country (lib/shipping.ts); empty: the flat price for every country in ship_to. */
  shipping_rates: ShippingRates;
  gift_wrap_enabled: boolean;
  gift_wrap_price: number;
  /** The bag offers pickup in Antwerp next to shipping (free). */
  pickup_enabled?: boolean;
  wishlist_enabled: boolean;
  newsletter_enabled: boolean;
  company_name: string | null;
  /** Registered name behind the trade name, e.g. Farah De Roeck (sole trader). */
  legal_name: string | null;
  company_address: string | null;
  vat_number: string | null;
  vat_rate: number;
  /** Registered for OSS: other EU buyers always pay their own country's VAT. */
  oss_registered: boolean;
  /** Admin overrides of the built-in EU rates (lib/vat.ts), per country code. */
  eu_vat_rates: Record<string, number>;
  invoice_footer: string | null;
  hero_image_url: string | null;
  /** The public site shows only the logo; the preview link shows everything. */
  site_hidden: boolean;
  /** 'cover' crops to a fixed frame, 'whole' shows the photo uncropped. */
  hero_fit: 'cover' | 'whole';
  /** Spot kept in view when the photo is cropped, CSS "x% y%". */
  hero_focus: string;
  about_image_url: string | null;
  og_image_url: string | null;
  home_blocks: HomeBlock[];
  home_tiles: HomeTile[];
  header_logo: HeaderLogo;
  /** Show PRIVATE JEWELLER under the header logo. */
  private_jeweller: boolean;
}

export interface Page {
  id: string;
  slug: string;
  title: L10n;
  body: L10n;
  image_url: string | null;
  seo_title: L10n;
  seo_description: L10n;
  published: boolean;
  updated_at?: string;
}

export type MenuTarget = 'home' | 'shop' | 'events' | 'press' | 'contact' | 'account';

export interface MenuItem {
  id: string;
  menu: 'header' | 'footer';
  kind: 'builtin' | 'page' | 'section' | 'link';
  target: MenuTarget | null;
  page_id: string | null;
  section_id: string | null;
  url: string | null;
  label: L10n;
  position: number;
  visible: boolean;
}

export interface Section {
  id: string;
  slug: string;
  name: L10n;
  description: L10n;
  cover_url: string | null;
  position: number;
  visible: boolean;
  show_prices: boolean;
}

export interface Attribute {
  id: string;
  kind: 'metal' | 'stone';
  slug: string;
  /** The name in the filter, e.g. "LG Diamond". */
  label: L10n;
  /** Optional longer name on the piece page, e.g. "Laboratory Grown Diamond". */
  full_label: L10n;
  position: number;
}

export interface PieceImage {
  id: string;
  piece_id: string;
  url: string;
  alt: L10n;
  position: number;
  /** Photo on a model: the homepage squares and the collection hover use it. */
  worn: boolean;
  /** Gold colour this photo shows, if the piece comes in several. */
  metal_id: string | null;
}

export interface PieceVariant {
  id: string;
  piece_id: string;
  /** Size (may be empty when the option is only a gold colour). */
  label: string;
  /** Gold colour of this option (an attribute of kind metal), if any. */
  metal_id: string | null;
  /** Own price in euro, VAT included; null = the piece's price. */
  price: number | null;
  stock: number;
  /** Made to order: how many can still be sold once stock is 0 (used while the piece's made_to_order is on). */
  order_stock?: number;
  position: number;
}

export interface Piece {
  id: string;
  section_id: string | null;
  slug: string;
  title: L10n;
  description: L10n;
  details: L10n;
  price: number | null;
  show_price: boolean;
  for_sale: boolean;
  /** While the price is hidden: show "From €price" instead of "Price on request". */
  price_from?: boolean;
  /** Sale price in euro, VAT included; used only while on_sale is on. */
  sale_price?: number | null;
  /** "On sale" switch in Admin > Pieces. */
  on_sale?: boolean;
  /** Set by onSale() on the public site: the normal price, shown crossed out. */
  old_price?: number | null;
  stock: number;
  /** "Still sell when out of stock" in Admin > Pieces: made to order, delivery 7-14 days. */
  made_to_order?: boolean;
  /** Delivery time shown for made-to-order sales, in days (default 7 to 14). */
  delivery_min_days?: number;
  delivery_max_days?: number;
  /** How many can be sold made to order once stock is 0 (pieces without sizes; sizes have their own). */
  order_stock?: number;
  metal_id: string | null;
  /** First of stone_ids, kept for older readers. */
  stone_id: string | null;
  stone_ids: string[];
  /** Gold only: 18, 14 or 10. */
  karat: number | null;
  weight_g: number | null;
  /** Total carats per stone, by attribute id. */
  stone_carats: Record<string, number>;
  visible: boolean;
  featured: boolean;
  position: number;
  seo_title: L10n;
  seo_description: L10n;
  published_at: string;
  updated_at?: string;
  piece_images: PieceImage[];
  piece_variants: PieceVariant[];
}

export interface EventItem {
  id: string;
  slug: string;
  title: L10n;
  starts_at: string;
  ends_at: string | null;
  location: string;
  summary: L10n;
  body: L10n;
  image_url: string | null;
  link_url: string | null;
  published: boolean;
}

export interface PressArticle {
  id: string;
  title: L10n;
  publication: string;
  published_on: string | null;
  image_url: string | null;
  url: string | null;
  file_url: string | null;
  position: number;
  published: boolean;
}

export interface InstagramPost {
  id: string;
  instagram_id: string;
  image_url: string;
  caption: string;
  permalink: string;
  media_type: string;
  taken_at: string | null;
  visible: boolean;
}

export interface Address {
  line1?: string;
  line2?: string;
  postal_code?: string;
  city?: string;
  country?: string;
}

export interface Customer {
  user_id: string;
  email: string;
  name: string;
  phone: string | null;
  address: Address;
  locale: string;
}

export type OrderStatus = 'pending' | 'paid' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | 'refunded';

export interface OrderItem {
  id: string;
  order_id: string;
  piece_id: string | null;
  variant_id: string | null;
  title: string;
  variant: string | null;
  image_url: string | null;
  unit_price: number;
  quantity: number;
  /** Sold while out of stock: made to order, delivery 7-14 days. */
  made_to_order?: boolean;
  /** How many of this line went back in stock after a refund (migration 0027). */
  restocked?: number;
}

export type Delivery = 'ship' | 'pickup';

export interface Order {
  id: string;
  number: number;
  customer_id: string | null;
  email: string;
  name: string;
  phone: string | null;
  shipping_address: Address;
  /** Shipped, or picked up in Antwerp (no shipping address then). */
  delivery?: Delivery;
  locale: string;
  status: OrderStatus;
  currency: string;
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
  /** The VAT the order was sold with, set when it is paid. */
  vat_rate: number | null;
  vat_country: string | null;
  /** 'intra' only on non-web invoices (lib/manual-invoices.ts). */
  vat_scheme: 'belgium' | 'oss' | 'export' | 'intra' | null;
  payment_method: string | null;
  paid_at: string | null;
  carrier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  gift_wrap: boolean;
  gift_message: string | null;
  note: string | null;
  invoice_number: string | null;
  invoiced_at: string | null;
  /** The invoice in onFact, which gives the invoice numbers (lib/onfact.ts). */
  onfact_invoice_id?: number | null;
  /** Why making the invoice in onFact failed; Admin > Orders can try again. */
  onfact_error?: string | null;
  /** Refund made from Admin > Orders (Stripe), with its credit note from onFact (lib/refunds.ts). */
  refunded_amount?: number | null;
  refunded_at?: string | null;
  stripe_refund_id?: string | null;
  credit_note_number?: string | null;
  credit_note_date?: string | null;
  onfact_creditnote_id?: number | null;
  credit_note_error?: string | null;
  created_at: string;
  /** When the buyer ticked "I accept the terms" in the bag. */
  terms_accepted_at?: string | null;
  /** The invoice goes here; empty on orders from before it was stored. */
  billing_address?: Address;
  /** A business buyer's VAT number, typed on the Stripe page. */
  buyer_vat?: string | null;
  order_items?: OrderItem[];
}

export interface AppointmentRequest {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  preferred_date: string | null;
  message: string;
  piece_id: string | null;
  locale: string;
  handled: boolean;
  created_at: string;
  /** Set when the client picked a time in the booking calendar. */
  starts_at?: string | null;
  ends_at?: string | null;
  status?: 'pending' | 'confirmed' | 'declined' | 'cancelled' | null;
  decided_at?: string | null;
  decision_note?: string | null;
}
