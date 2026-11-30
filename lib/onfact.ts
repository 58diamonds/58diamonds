import type { Address, Order, OrderItem } from './types';

/**
 * onFact (Farah's invoicing and accounting software) gives the invoice
 * numbers: F + two-digit year + counter (F260006, ...), starting again every
 * 1 January. When an order is paid the website creates the invoice there,
 * reads back the number onFact gave it and prints that number on its own
 * invoice PDF. onFact keeps the invoice for the accounts.
 *
 * API: https://api5.onfact.be/v1 (reference: https://onfact.stoplight.io).
 * Vercel environment variables:
 *   ONFACT_API_KEY       onFact > Personal settings > API keys (shown once)
 *   ONFACT_COMPANY_UUID  same page, bottom right
 *   ONFACT_PAYMENT_ACCOUNT_ID  optional: the payment account the Stripe money
 *                        arrives on; when set the invoice is marked paid
 */

const BASE = 'https://api5.onfact.be/v1';

export function onfactConfigured(): boolean {
  return Boolean(process.env.ONFACT_API_KEY && process.env.ONFACT_COMPANY_UUID);
}

/** An answer from onFact that says clearly it did not make the invoice (as opposed to no answer at all). */
export class OnfactRefused extends Error {}

const round = (n: number) => Math.round(n * 100) / 100;

/** The calendar day in Brussels, which is the invoice date. */
export function brusselsDate(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

export interface OnfactLine {
  name: string;
  text?: string;
  quantity: number;
  price: number;
  vat: number;
}

/**
 * The invoice as onFact wants it. Prices include VAT (vattype "incl"), at the
 * rate the website sold with, so onFact's totals equal the order's.
 */
export function onfactInvoice(order: Order, items: OrderItem[], labels: { shipping: string; giftWrap: string }) {
  const vat = Number(order.vat_rate ?? 0);
  const lines: OnfactLine[] = items.map((i) => ({
    name: i.title,
    ...(i.variant ? { text: i.variant } : {}),
    quantity: i.quantity,
    price: round(Number(i.unit_price)),
    vat,
  }));
  const shipping = round(Number(order.shipping ?? 0));
  if (shipping > 0) lines.push({ name: labels.shipping, quantity: 1, price: shipping, vat });
  // Gift wrap is charged in the total but not stored as an order line.
  const giftWrap = round(Number(order.total) - Number(order.subtotal) - shipping);
  if (giftWrap > 0) lines.push({ name: labels.giftWrap, quantity: 1, price: giftWrap, vat });

  const billing: Address = order.billing_address?.line1 || order.billing_address?.country ? order.billing_address : order.shipping_address ?? {};
  const street = [billing.line1, billing.line2].filter(Boolean).join(', ');
  return {
    date: brusselsDate(order.invoiced_at ?? order.paid_at ?? order.created_at),
    currency_id: order.currency,
    vattype: 'incl',
    // Box 47: export outside the EU (0%). Belgian and OSS sales use the line rates.
    ...(order.vat_scheme === 'export' ? { vat_exception: '47' } : {}),
    customer_name: order.name || order.email,
    customer_email: order.email,
    ...(street ? { customer_street: street } : {}),
    ...(billing.postal_code ? { customer_citycode: billing.postal_code } : {}),
    ...(billing.city ? { customer_city: billing.city } : {}),
    ...(billing.country ? { country_id: billing.country } : {}),
    ...(order.buyer_vat ? { customer_vat: order.buyer_vat } : {}),
    language_id: order.locale,
    nota: `Website order ${order.number} (${order.id}), paid by ${order.payment_method ?? 'Stripe'}`,
    invoice_lines: lines,
  };
}

async function call(path: string, init: RequestInit & { actions?: string[] } = {}) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json',
    'x-session-key': process.env.ONFACT_API_KEY ?? '',
    'x-company-uuid': process.env.ONFACT_COMPANY_UUID ?? '',
  };
  if (init.actions?.length) headers['x-actions'] = init.actions.join(',');
  const res = await fetch(`${BASE}${path}`, { ...init, headers, signal: AbortSignal.timeout(15000), cache: 'no-store' });
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    const msg = body?.message ? String(body.message) : `HTTP ${res.status}`;
    throw new OnfactRefused(`onFact: ${msg}`);
  }
  return body ?? {};
}

/**
 * Creates the invoice in onFact and returns its id and number. The customer
 * is found or created in onFact from the name and email.
 */
/** The fields the website sends; see onfactInvoice and manualOnfactInvoice (lib/manual-invoices.ts). */
export type OnfactInvoiceBody = { customer_name: string; invoice_lines: OnfactLine[] } & Record<string, unknown>;

export async function createOnfactInvoice(invoice: OnfactInvoiceBody): Promise<{ id: number; number: string | null; total: number | null }> {
  const created = await call('/invoices.json', { method: 'POST', body: JSON.stringify(invoice), actions: ['FIND-OR-CREATE-CUSTOMER'] });
  const id = Number(created.id);
  if (!id) throw new OnfactRefused('onFact: no invoice id in the answer');
  return { id, ...(await readOnfactInvoice(id)) };
}

/** The number onFact gave the invoice, and its total with VAT (to check it equals the order's). */
export async function readOnfactInvoice(id: number): Promise<{ number: string | null; total: number | null }> {
  const read = await call(`/invoices/${id}.json`);
  const n = read.number_formatted;
  const total = amountOf(read.total_amount_incl);
  return { number: typeof n === 'string' && n.trim() ? n.trim() : null, total };
}

/** onFact amounts come as a number or as { _: amount, EUR: amount }. */
function amountOf(v: unknown): number | null {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() && !Number.isNaN(Number(v))) return Number(v);
  if (v && typeof v === 'object' && '_' in v) return amountOf((v as Record<string, unknown>)._);
  return null;
}

/** A warning when onFact's total differs from what the client paid, or null when they match. */
export function totalMismatch(onfactTotal: number | null, paid: number, currency: string): string | null {
  if (onfactTotal == null || Math.abs(onfactTotal - paid) < 0.005) return null;
  return `onFact's invoice total (${onfactTotal.toFixed(2)} ${currency}) differs from what the client paid (${paid.toFixed(2)} ${currency}). Correct the invoice in onFact.`;
}

/** Records the Stripe payment on the invoice, when a payment account is set. */
export async function markOnfactPaid(id: number, amount: number, currency: string, paidAt: string): Promise<boolean> {
  const account = process.env.ONFACT_PAYMENT_ACCOUNT_ID;
  if (!account) return false;
  await call(`/invoices/${id}/payments.json`, {
    method: 'POST',
    body: JSON.stringify({ payment_account_id: account, date: brusselsDate(paidAt), amount: round(amount), currency_id: currency }),
  });
  return true;
}

/**
 * Checks the connection without creating anything: reads the invoice list
 * (one item) and returns how many invoices onFact has and the newest number.
 */
export async function checkOnfact(): Promise<{ ok: boolean; count: number | null; latest: string | null; error: string | null }> {
  if (!onfactConfigured()) return { ok: false, count: null, latest: null, error: 'onFact is not connected: ONFACT_API_KEY and ONFACT_COMPANY_UUID are missing in Vercel.' };
  try {
    // Newest first; if onFact does not accept the sort, read without it.
    let sorted = true;
    const list = await call('/invoices.json?limit=1&order_by=id:descend').catch(() => {
      sorted = false;
      return call('/invoices.json?limit=1');
    });
    const items = Array.isArray(list.items) ? (list.items as Record<string, unknown>[]) : [];
    const n = sorted ? items[0]?.number_formatted : null;
    return { ok: true, count: typeof list.count === 'number' ? list.count : null, latest: typeof n === 'string' && n.trim() ? n.trim() : null, error: null };
  } catch (e) {
    return { ok: false, count: null, latest: null, error: e instanceof Error ? e.message : String(e) };
  }
}
