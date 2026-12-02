import { alpha3 } from './country-codes';
import { brusselsDate } from './onfact';
import type { Address } from './types';
import { isEu } from './vat';

/**
 * Non-web invoices (Admin > Invoices > "Non web invoice"): sales made in
 * person or to the trade, on the same invoice design as the website's, with
 * the number from onFact. Prices are typed with VAT included, like the shop's.
 */

export type ManualVat = 'belgium' | 'intra' | 'export';

export interface ManualLine {
  title: string;
  detail?: string;
  quantity: number;
  unit_price: number;
}

export interface ManualInvoiceInput {
  locale: 'en' | 'nl' | 'fr';
  issue_date?: string;
  name: string;
  email?: string;
  address: Address;
  buyer_vat?: string;
  vat_scheme: ManualVat;
  vat_rate: number;
  lines: ManualLine[];
  note?: string;
}

export interface ManualInvoice extends ManualInvoiceInput {
  id: string;
  /** 'onfact': made directly in onFact and read back to be credited (lib/onfact-invoice-import.ts). */
  source?: 'admin' | 'onfact';
  invoice_number: string | null;
  issue_date: string;
  total: number;
  tax: number;
  onfact_invoice_id: number | null;
  onfact_started_at: string | null;
  onfact_error: string | null;
  emailed_at: string | null;
  created_at: string;
}

export const MANUAL_VAT_LABEL: Record<ManualVat, string> = {
  belgium: 'Belgian VAT (private client or Belgian business)',
  intra: '0%: business in another EU country (intra-Community supply)',
  export: '0%: client outside the EU (export)',
};

const round = (n: number) => Math.round(n * 100) / 100;

/** The rate that applies: 0 for intra-Community supplies and exports. */
export const rateOf = (inv: Pick<ManualInvoiceInput, 'vat_scheme' | 'vat_rate'>) => (inv.vat_scheme === 'belgium' ? Number(inv.vat_rate) : 0);

export function totalsOf(inv: Pick<ManualInvoiceInput, 'vat_scheme' | 'vat_rate' | 'lines'>): { total: number; tax: number } {
  const rate = rateOf(inv);
  const total = round(inv.lines.reduce((s, l) => s + Number(l.unit_price) * Number(l.quantity), 0));
  const tax = rate > 0 ? round(total - total / (1 + rate / 100)) : 0;
  return { total, tax };
}

/** What is wrong with the form, in words for the admin, or null when it can be invoiced. */
export function checkManualInvoice(inv: ManualInvoiceInput): string | null {
  if (!inv.name?.trim()) return 'Fill in the client’s name.';
  if (!['en', 'nl', 'fr'].includes(inv.locale)) return 'Choose the language.';
  if (inv.issue_date && !/^\d{4}-\d{2}-\d{2}$/.test(inv.issue_date)) return 'The date is not valid.';
  const lines = inv.lines ?? [];
  if (lines.length === 0) return 'Add at least one line.';
  for (const [i, l] of lines.entries()) {
    if (!l.title?.trim()) return `Line ${i + 1} has no description.`;
    if (!Number.isFinite(Number(l.quantity)) || Number(l.quantity) <= 0) return `Line ${i + 1}: the quantity must be more than 0.`;
    if (!Number.isFinite(Number(l.unit_price)) || Number(l.unit_price) < 0) return `Line ${i + 1}: the price is not valid.`;
  }
  if (totalsOf(inv).total <= 0) return 'The total is 0.';
  const country = inv.address?.country;
  if (inv.vat_scheme === 'belgium' && !(Number(inv.vat_rate) > 0)) return 'Fill in the VAT rate.';
  if (inv.vat_scheme === 'intra') {
    if (!inv.buyer_vat?.trim()) return 'An intra-Community supply needs the client’s VAT number.';
    if (!country || country === 'BE' || !isEu(country)) return 'An intra-Community supply goes to a business in another EU country: check the country.';
  }
  if (inv.vat_scheme === 'export' && (!country || isEu(country))) return 'Export without VAT is only for clients outside the EU: check the country.';
  return null;
}

/** The invoice as onFact wants it (same shape as the website orders, lib/onfact.ts). */
export function manualOnfactInvoice(inv: Pick<ManualInvoice, 'id' | 'issue_date' | 'locale' | 'name' | 'email' | 'address' | 'buyer_vat' | 'vat_scheme' | 'vat_rate' | 'lines'>) {
  const vat = rateOf(inv);
  const a = inv.address ?? {};
  const street = [a.line1, a.line2].filter(Boolean).join(', ');
  return {
    date: inv.issue_date || brusselsDate(new Date().toISOString()),
    currency_id: 'EUR',
    vattype: 'incl',
    ...(inv.vat_scheme === 'intra' ? { vat_exception: '46' } : inv.vat_scheme === 'export' ? { vat_exception: '47/EX' } : {}),
    customer_name: inv.name,
    ...(inv.email ? { customer_email: inv.email } : {}),
    ...(street ? { customer_street: street } : {}),
    ...(a.postal_code ? { customer_citycode: a.postal_code } : {}),
    ...(a.city ? { customer_city: a.city } : {}),
    ...(alpha3(a.country) ? { country_id: alpha3(a.country) } : {}),
    ...(inv.buyer_vat ? { customer_vat: inv.buyer_vat } : {}),
    nota: `Non-web invoice from the website admin (${inv.id})`,
    invoice_lines: inv.lines.map((l) => ({
      name: l.title,
      ...(l.detail ? { text: l.detail } : {}),
      quantity: Number(l.quantity),
      price: round(Number(l.unit_price)),
      vat,
    })),
  };
}
