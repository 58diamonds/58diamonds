import { alpha2 } from './country-codes';
import type { ManualLine, ManualVat } from './manual-invoices';
import { amountOf } from './onfact';

/**
 * An invoice made directly in onFact (not on the website), read back so it
 * can get a non-web credit note. The client, lines and VAT come from onFact;
 * the website keeps a copy in manual_invoices (source 'onfact').
 */
export interface ImportedInvoice {
  onfact_invoice_id: number;
  invoice_number: string;
  issue_date: string;
  name: string;
  email: string | null;
  address: { line1?: string; postal_code?: string; city?: string; country?: string };
  buyer_vat: string | null;
  vat_scheme: ManualVat;
  vat_rate: number;
  lines: ManualLine[];
  total: number;
  tax: number;
}

const round = (n: number) => Math.round(n * 100) / 100;
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const num = (v: unknown) => amountOf(v) ?? 0;

/** The invoice's lines, under whichever key onFact uses. */
function rawLines(raw: Record<string, unknown>): Record<string, unknown>[] {
  for (const key of ['invoice_lines', 'creditnote_lines', 'lines', 'InvoiceLine', 'CreditnoteLine', 'invoicelines', 'creditnotelines']) {
    const v = raw[key];
    if (Array.isArray(v)) return v as Record<string, unknown>[];
    if (v && typeof v === 'object' && Array.isArray((v as Record<string, unknown>).items)) return (v as Record<string, unknown>).items as Record<string, unknown>[];
  }
  return [];
}

/** onFact's invoice in the website's shape, prices VAT included. Null when it has no number. */
export function invoiceFromOnfact(raw: Record<string, unknown>): ImportedInvoice | null {
  const id = Number(raw.id);
  const number = text(raw.number_formatted);
  if (!id || !number) return null;
  const exception = String(raw.vat_exception ?? '').trim();
  const vat_scheme: ManualVat = exception === '46' ? 'intra' : exception.startsWith('47') ? 'export' : 'belgium';
  const excl = String(raw.vattype ?? 'incl').toLowerCase() === 'excl';
  const customer = (raw.customer && typeof raw.customer === 'object' ? raw.customer : {}) as Record<string, unknown>;

  const parsed = rawLines(raw)
    .map((l) => {
      const vat = num(l.vat);
      const price = num(l.price);
      return {
        vat,
        line: {
          title: text(l.name) ?? text(l.text) ?? '',
          ...(text(l.name) && text(l.text) ? { detail: text(l.text) } : {}),
          quantity: num(l.quantity) || 1,
          unit_price: round(excl ? price * (1 + vat / 100) : price),
        } as ManualLine,
      };
    })
    .filter((l) => l.line.title);
  const vat_rate = vat_scheme === 'belgium' ? Math.max(0, ...parsed.map((l) => l.vat)) : 0;
  const lineTotal = round(parsed.reduce((s, l) => s + l.line.unit_price * l.line.quantity, 0));
  const total = round(amountOf(raw.total_amount_incl) ?? lineTotal);
  const exclTotal = amountOf(raw.total_amount_excl);
  const tax = vat_rate > 0 ? round(exclTotal != null ? total - exclTotal : total - total / (1 + vat_rate / 100)) : 0;
  // Lines that don't add up to onFact's total (or none could be read): one line for the whole invoice.
  const lines = parsed.length && Math.abs(lineTotal - total) < 0.02 ? parsed.map((l) => l.line) : [{ title: `Invoice ${number}`, quantity: 1, unit_price: total }];

  const street = text(raw.customer_street) ?? text(customer.street);
  const postal = text(raw.customer_citycode) ?? text(customer.citycode);
  const city = text(raw.customer_city) ?? text(customer.city);
  const country = alpha2(text(raw.country_id) ?? text(customer.country_id));
  return {
    onfact_invoice_id: id,
    invoice_number: number,
    issue_date: (text(raw.date) ?? new Date().toISOString()).slice(0, 10),
    name: text(raw.customer_name) ?? text(customer.name) ?? number,
    email: text(raw.customer_email) ?? text(customer.email) ?? null,
    address: { ...(street ? { line1: street } : {}), ...(postal ? { postal_code: postal } : {}), ...(city ? { city } : {}), ...(country ? { country } : {}) },
    buyer_vat: text(raw.customer_vat) ?? text(customer.vat) ?? null,
    vat_scheme,
    vat_rate,
    lines,
    total,
    tax,
  };
}
