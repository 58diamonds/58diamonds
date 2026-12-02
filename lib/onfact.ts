import { alpha3 } from './country-codes';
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
    // Box 47 (47/EX in onFact): export outside the EU (0%). Belgian and OSS sales use the line rates.
    ...(order.vat_scheme === 'export' ? { vat_exception: '47/EX' } : {}),
    customer_name: order.name || order.email,
    customer_email: order.email,
    ...(street ? { customer_street: street } : {}),
    ...(billing.postal_code ? { customer_citycode: billing.postal_code } : {}),
    ...(billing.city ? { customer_city: billing.city } : {}),
    // onFact wants three letters (BEL); empty means the company's own country.
    ...(alpha3(billing.country) ? { country_id: alpha3(billing.country) } : {}),
    ...(order.buyer_vat ? { customer_vat: order.buyer_vat } : {}),
    // No language_id: onFact's own code list is not documented, and the client
    // gets the website's invoice PDF in their language anyway.
    nota: `Website order ${order.number} (${order.id}), paid by ${order.payment_method ?? 'Stripe'}`,
    invoice_lines: lines,
  };
}

/**
 * The credit note for a refunded order: the same client as the invoice, and
 * either the invoice's lines (whole refund) or one line for the amount (part).
 * onFact numbers it in its own credit note series.
 */
export function onfactCreditNote(order: Order, items: OrderItem[], labels: { shipping: string; giftWrap: string; partial: string }, amount: number) {
  const { invoice_lines, nota: _nota, date: _date, vat_exception, ...head } = onfactInvoice(order, items, labels) as ReturnType<typeof onfactInvoice> & { vat_exception?: string };
  const full = Math.abs(amount - Number(order.total)) < 0.005;
  const lines: OnfactLine[] = full ? invoice_lines : [{ name: labels.partial, quantity: 1, price: round(amount), vat: Number(order.vat_rate ?? 0) }];
  return {
    ...head,
    date: brusselsDate(new Date().toISOString()),
    // Credit notes only take the plain box 47 for exports.
    ...(vat_exception ? { vat_exception: '47' } : {}),
    text: `Credit note for invoice ${order.invoice_number} (website order ${order.number})`,
    nota: `Refund of website order ${order.number} (${order.id}) through Stripe`,
    creditnote_lines: lines,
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
    const details = validationDetails(body);
    // The whole answer goes to the Vercel logs, for when the short reason is not enough.
    console.error(`onFact refused ${init.method ?? 'GET'} ${path} (${res.status}):`, JSON.stringify(body));
    throw new OnfactRefused(`onFact: ${msg}${details ? ` (${details})` : ''}`);
  }
  return body ?? {};
}

/** Which fields onFact rejected, from the usual shapes of a validation answer ("country_id: ..."). */
export function validationDetails(body: Record<string, unknown> | null): string {
  if (!body) return '';
  const source = body.errors ?? body.validation_messages ?? body.validationErrors ?? body.data;
  if (!source || typeof source !== 'object') return '';
  const out: string[] = [];
  const walk = (v: unknown, key: string) => {
    if (out.length >= 5) return;
    if (typeof v === 'string' || typeof v === 'number') out.push(key ? `${key}: ${v}` : String(v));
    else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, key || k);
  };
  walk(source, '');
  return out.join('; ').slice(0, 300);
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

/** Creates the credit note in onFact and returns its id, number and total. */
export async function createOnfactCreditNote(body: Record<string, unknown>): Promise<{ id: number; number: string | null; total: number | null }> {
  const created = await call('/creditnotes.json', { method: 'POST', body: JSON.stringify(body), actions: ['FIND-OR-CREATE-CUSTOMER'] });
  const id = Number(created.id);
  if (!id) throw new OnfactRefused('onFact: no credit note id in the answer');
  return { id, ...(await readOnfactCreditNote(id)) };
}

export async function readOnfactCreditNote(id: number): Promise<{ number: string | null; total: number | null }> {
  const read = await call(`/creditnotes/${id}.json`);
  const n = read.number_formatted;
  return { number: typeof n === 'string' && n.trim() ? n.trim() : null, total: amountOf(read.total_amount_incl) };
}

/** The number onFact gave the invoice, and its total with VAT (to check it equals the order's). */
export async function readOnfactInvoice(id: number): Promise<{ number: string | null; total: number | null }> {
  const read = await call(`/invoices/${id}.json`);
  const n = read.number_formatted;
  const total = amountOf(read.total_amount_incl);
  return { number: typeof n === 'string' && n.trim() ? n.trim() : null, total };
}

/** onFact amounts come as a number or as { _: amount, EUR: amount }. */
export function amountOf(v: unknown): number | null {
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

/** One invoice or credit note in onFact's list. */
export interface OnfactInvoiceSummary {
  id: number;
  number: string;
  name: string;
  date: string | null;
  total: number | null;
  /** Credit notes: onFact's free text, usually "Credit note for invoice F26...". */
  text?: string | null;
}

const summaryOf = (i: Record<string, unknown>): OnfactInvoiceSummary => ({
  id: Number(i.id),
  number: typeof i.number_formatted === 'string' ? i.number_formatted.trim() : '',
  name: String(i.customer_name ?? (i.customer as Record<string, unknown> | undefined)?.name ?? i.name ?? ''),
  date: typeof i.date === 'string' ? i.date.slice(0, 10) : typeof i.created === 'string' ? i.created.slice(0, 10) : null,
  total: amountOf(i.total_amount_incl) ?? amountOf(i.total_incl) ?? amountOf(i.total),
  text: typeof i.text === 'string' && i.text.trim() ? i.text.trim().slice(0, 200) : null,
});

/**
 * The invoices or credit notes in onFact (read only), newest first, with a
 * number. Reads up to `max` in pages of 100; stops when onFact has no more
 * (or ignores the offset and sends the same page again).
 */
export async function listOnfact(kind: 'invoices' | 'creditnotes', max = 100): Promise<OnfactInvoiceSummary[]> {
  const out: OnfactInvoiceSummary[] = [];
  const seen = new Set<number>();
  const size = Math.min(100, max);
  for (let offset = 0; offset < max; offset += size) {
    const q = `limit=${size}&offset=${offset}`;
    const list = await call(`/${kind}.json?${q}&order_by=id:descend`).catch(() => call(`/${kind}.json?${q}`));
    const items = (Array.isArray(list.items) ? (list.items as Record<string, unknown>[]) : []).map(summaryOf);
    const fresh = items.filter((i) => i.id && !seen.has(i.id));
    for (const i of fresh) seen.add(i.id);
    out.push(...fresh.filter((i) => i.number));
    const count = typeof list.count === 'number' ? list.count : null;
    if (items.length < size || !fresh.length || (count != null && seen.size >= count)) break;
  }
  return out.sort((a, b) => b.number.localeCompare(a.number));
}

/** The newest invoices in onFact (read only), with a number. */
export const listOnfactInvoices = (max = 100) => listOnfact('invoices', max);

/** The whole invoice as onFact has it (read only). */
export async function readOnfactInvoiceFull(id: number): Promise<Record<string, unknown>> {
  return call(`/invoices/${id}.json`);
}

/** The whole invoice or credit note as onFact has it (read only). */
export async function readOnfactFull(kind: 'invoices' | 'creditnotes', id: number): Promise<Record<string, unknown>> {
  return call(`/${kind}/${id}.json`);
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
