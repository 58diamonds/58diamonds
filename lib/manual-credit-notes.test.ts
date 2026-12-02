import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { DEMO_SETTINGS } from './demo';
import { invoicePdf } from './invoice';
import { checkManualCreditNote, creditLines, leftToCredit, manualOnfactCreditNote } from './manual-credit-notes';
import type { ManualInvoice } from './manual-invoices';
import type { Order } from './types';

const inv: ManualInvoice = {
  id: '11111111-1111-1111-1111-111111111111',
  invoice_number: 'F260007',
  issue_date: '2026-12-01',
  locale: 'nl',
  name: 'Diamant BV',
  email: 'info@example.com',
  address: { line1: 'Hoveniersstraat 2', postal_code: '2018', city: 'Antwerpen', country: 'BE' },
  buyer_vat: 'BE0123456789',
  vat_scheme: 'belgium',
  vat_rate: 21,
  lines: [
    { title: 'Pear halo ring', detail: '1.02 ct F VS1', quantity: 1, unit_price: 12100 },
    { title: 'Resizing', quantity: 2, unit_price: 60.5 },
  ],
  total: 12221,
  tax: 2121,
  onfact_invoice_id: 9,
  onfact_started_at: null,
  onfact_error: null,
  emailed_at: null,
  created_at: '2026-12-01T10:00:00Z',
};

describe('non-web credit notes', () => {
  it('checks what can still be credited', () => {
    expect(checkManualCreditNote({ invoice_id: inv.id, full: true }, inv, [])).toBeNull();
    expect(checkManualCreditNote({ invoice_id: inv.id, full: true }, null, [])).toMatch(/Choose/);
    expect(checkManualCreditNote({ invoice_id: inv.id, full: true }, { ...inv, invoice_number: null }, [])).toMatch(/no number/);
    expect(checkManualCreditNote({ invoice_id: inv.id, full: true }, inv, [{ total: 121 }])).toMatch(/rest \(12100.00\)/);
    expect(checkManualCreditNote({ invoice_id: inv.id, full: false, amount: 12100 }, inv, [{ total: 121 }])).toBeNull();
    expect(checkManualCreditNote({ invoice_id: inv.id, full: false, amount: 12100.01 }, inv, [{ total: 121 }])).toMatch(/at most/);
    expect(checkManualCreditNote({ invoice_id: inv.id, full: false }, inv, [])).toMatch(/amount/);
    expect(checkManualCreditNote({ invoice_id: inv.id, full: false, amount: 5 }, inv, [{ total: 12221 }])).toMatch(/fully credited/);
    expect(checkManualCreditNote({ invoice_id: inv.id, full: true, issue_date: '2026-11-30' }, inv, [])).toMatch(/before its invoice/);
    expect(leftToCredit(inv, [{ total: 100.1 }, { total: 0.2 }])).toBe(12120.7);
  });

  it('copies the lines for the whole invoice, one line at the invoice rate for a part', () => {
    expect(creditLines({ invoice_id: inv.id, full: true }, inv, 'Partial refund')).toEqual({ lines: inv.lines, total: 12221, tax: 2121 });
    expect(creditLines({ invoice_id: inv.id, full: false, amount: 121 }, inv, 'Gedeeltelijke terugbetaling')).toEqual({
      lines: [{ title: 'Gedeeltelijke terugbetaling', quantity: 1, unit_price: 121 }],
      total: 121,
      tax: 21,
    });
    expect(creditLines({ invoice_id: inv.id, full: false, amount: 100, title: 'Discount' }, { ...inv, vat_scheme: 'export' }, 'x').tax).toBe(0);
  });

  it('sends onFact the invoice client, the plain VAT box and the credit lines', () => {
    const cn = { id: '22222222-2222-2222-2222-222222222222', issue_date: '2026-12-02', lines: [{ title: 'Partial refund', quantity: 1, unit_price: 121 }] };
    const body = manualOnfactCreditNote(cn, inv);
    expect(body).toMatchObject({ date: '2026-12-02', customer_name: 'Diamant BV', country_id: 'BEL', customer_vat: 'BE0123456789', text: 'Credit note for invoice F260007' });
    expect(body.creditnote_lines).toEqual([{ name: 'Partial refund', quantity: 1, price: 121, vat: 21 }]);
    expect(body).not.toHaveProperty('invoice_lines');
    expect(body).not.toHaveProperty('vat_exception');
    const exp = manualOnfactCreditNote(cn, { ...inv, vat_scheme: 'export', address: { country: 'CH' } });
    expect(exp.vat_exception).toBe('47');
    expect(exp.creditnote_lines[0].vat).toBe(0);
    expect(manualOnfactCreditNote(cn, { ...inv, vat_scheme: 'intra', address: { country: 'NL' } }).vat_exception).toBe('46');
  });

  it('prints a credit note without a website order number', async () => {
    const order = { id: inv.id, number: 0, invoice_number: 'F260007', currency: 'EUR', total: 121, subtotal: 121, tax: 21, shipping: 0, vat_rate: 21, vat_scheme: 'belgium', vat_country: 'BE', name: 'Diamant BV', email: '', billing_address: {}, shipping_address: {}, created_at: '2026-12-01T10:00:00Z', locale: 'nl' } as unknown as Order;
    const t = (k: string) => k;
    const pdf = await invoicePdf(order, [{ id: '0', order_id: inv.id, piece_id: null, variant_id: null, title: 'Partial refund', variant: null, image_url: null, unit_price: 121, quantity: 1 }], DEMO_SETTINGS, t as never, 'nl', { note: 'Paid back by transfer' }, { number: 'C260002', date: '2026-12-02T12:00:00Z', amount: 121 });
    expect(pdf.byteLength).toBeGreaterThan(1000);
  });
});
