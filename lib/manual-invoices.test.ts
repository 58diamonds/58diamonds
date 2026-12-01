import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { DEMO_SETTINGS } from './demo';
import { invoicePdf } from './invoice';
import { checkManualInvoice, manualOnfactInvoice, totalsOf, type ManualInvoiceInput } from './manual-invoices';
import type { Order } from './types';

const base: ManualInvoiceInput = {
  locale: 'nl',
  issue_date: '2026-12-02',
  name: 'Diamant BV',
  email: 'info@example.com',
  address: { line1: 'Hoveniersstraat 2', postal_code: '2018', city: 'Antwerpen', country: 'BE' },
  vat_scheme: 'belgium',
  vat_rate: 21,
  lines: [
    { title: 'Pear halo ring', detail: '1.02 ct F VS1', quantity: 1, unit_price: 12100 },
    { title: 'Resizing', quantity: 2, unit_price: 60.5 },
  ],
};

describe('non-web invoices', () => {
  it('adds up the lines, VAT included', () => {
    expect(totalsOf(base)).toEqual({ total: 12221, tax: 2121 });
    expect(totalsOf({ ...base, vat_scheme: 'export' })).toEqual({ total: 12221, tax: 0 });
  });

  it('checks the form before taking a number', () => {
    expect(checkManualInvoice(base)).toBeNull();
    expect(checkManualInvoice({ ...base, name: ' ' })).toMatch(/name/);
    expect(checkManualInvoice({ ...base, lines: [] })).toMatch(/line/);
    expect(checkManualInvoice({ ...base, lines: [{ title: 'x', quantity: 0, unit_price: 5 }] })).toMatch(/quantity/);
    expect(checkManualInvoice({ ...base, vat_scheme: 'intra' })).toMatch(/VAT number/);
    expect(checkManualInvoice({ ...base, vat_scheme: 'intra', buyer_vat: 'BE0123456789' })).toMatch(/another EU country/);
    expect(checkManualInvoice({ ...base, vat_scheme: 'intra', buyer_vat: 'NL123456789B01', address: { country: 'NL' } })).toBeNull();
    expect(checkManualInvoice({ ...base, vat_scheme: 'export' })).toMatch(/outside the EU/);
    expect(checkManualInvoice({ ...base, vat_scheme: 'export', address: { country: 'CH' } })).toBeNull();
  });

  it('sends onFact the right VAT box and 0% lines for intra-Community supplies', () => {
    const body = manualOnfactInvoice({ ...base, id: 'm1', issue_date: '2026-12-02', vat_scheme: 'intra', buyer_vat: 'NL123456789B01', address: { country: 'NL' } });
    expect(body).toMatchObject({ date: '2026-12-02', vat_exception: '46', customer_vat: 'NL123456789B01', country_id: 'NLD' });
    expect(body).not.toHaveProperty('language_id');
    expect(body.invoice_lines.every((l) => l.vat === 0)).toBe(true);
    const be = manualOnfactInvoice({ ...base, id: 'm1', issue_date: '2026-12-02' });
    expect(be).not.toHaveProperty('vat_exception');
    expect(be.invoice_lines[1]).toEqual({ name: 'Resizing', quantity: 2, price: 60.5, vat: 21 });
  });

  it('prints with the website design, without order and payment lines', async () => {
    const order = {
      id: 'm1', number: 0, customer_id: null, email: '', name: 'Diamant BV', phone: null, shipping_address: { country: 'NL' }, billing_address: { country: 'NL' },
      buyer_vat: 'NL123456789B01', locale: 'nl', status: 'paid', currency: 'EUR', subtotal: 12221, shipping: 0, tax: 0, total: 12221,
      vat_rate: 0, vat_country: 'NL', vat_scheme: 'intra', payment_method: null, paid_at: null, carrier: null, tracking_number: null, tracking_url: null,
      shipped_at: null, delivered_at: null, gift_wrap: false, gift_message: null, note: null, invoice_number: 'F260007', invoiced_at: '2026-12-02T12:00:00Z', created_at: '2026-12-02T10:00:00Z',
    } satisfies Order;
    const t = (k: string) => k;
    const bytes = await invoicePdf(order, [], DEMO_SETTINGS, t as never, 'nl', { note: 'Te betalen binnen 14 dagen.\nIBAN BE00 0000 0000 0000' });
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe('%PDF-');
  });
});
