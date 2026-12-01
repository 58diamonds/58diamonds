import { afterEach, describe, expect, it, vi } from 'vitest';
import { alpha3 } from './country-codes';
import { brusselsDate, checkOnfact, createOnfactInvoice, markOnfactPaid, onfactInvoice, OnfactRefused, onfactCreditNote, totalMismatch, validationDetails } from './onfact';
import type { Order, OrderItem } from './types';

const order = {
  id: 'o1', number: 1003, customer_id: null, email: 'zoe@example.com', name: 'Zoë Lefèvre', phone: null,
  shipping_address: { line1: 'Rue de l’Été 5', postal_code: '1000', city: 'Bruxelles', country: 'BE' },
  billing_address: {}, locale: 'fr', status: 'paid', currency: 'EUR', subtotal: 6800, shipping: 25, tax: 1189.17, total: 6845,
  vat_rate: 21, vat_country: 'BE', vat_scheme: 'belgium', payment_method: 'bancontact', paid_at: '2026-12-31T23:30:00Z',
  carrier: null, tracking_number: null, tracking_url: null, shipped_at: null, delivered_at: null, gift_wrap: true,
  gift_message: null, note: null, invoice_number: null, invoiced_at: null, created_at: '2026-12-31T23:20:00Z',
} satisfies Order;
const items: OrderItem[] = [
  { id: 'i1', order_id: 'o1', piece_id: 'p', variant_id: 'v', title: 'Bague poire halo', variant: '52', image_url: null, unit_price: 3400, quantity: 2 },
];
const labels = { shipping: 'Shipping', giftWrap: 'Gift wrap' };

describe('onFact invoice', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('dates the invoice on the Brussels day', () => {
    expect(brusselsDate('2026-12-31T23:30:00Z')).toBe('2027-01-01');
    expect(brusselsDate('2026-12-31T22:30:00Z')).toBe('2026-12-31');
  });

  it('has lines that add up to what the client paid, VAT included', () => {
    const inv = onfactInvoice(order, items, labels);
    expect(inv.vattype).toBe('incl');
    expect(inv.date).toBe('2027-01-01');
    expect(inv.invoice_lines).toEqual([
      { name: 'Bague poire halo', text: '52', quantity: 2, price: 3400, vat: 21 },
      { name: 'Shipping', quantity: 1, price: 25, vat: 21 },
      { name: 'Gift wrap', quantity: 1, price: 20, vat: 21 },
    ]);
    expect(inv.invoice_lines.reduce((s, l) => s + l.price * l.quantity, 0)).toBe(order.total);
    expect(inv).toMatchObject({ customer_name: 'Zoë Lefèvre', customer_street: 'Rue de l’Été 5', customer_citycode: '1000', country_id: 'BEL' });
    expect(inv).not.toHaveProperty('language_id');
    expect(inv).not.toHaveProperty('vat_exception');
    expect(inv.nota).toContain('1003');
  });

  it('marks exports outside the EU and bills the billing address with the VAT number', () => {
    const inv = onfactInvoice(
      { ...order, vat_rate: 0, vat_scheme: 'export', shipping: 0, total: 6800, gift_wrap: false, buyer_vat: 'CHE-123', billing_address: { line1: 'Bahnhofstrasse 1', country: 'CH' } },
      items,
      labels,
    );
    expect(inv.vat_exception).toBe('47/EX');
    expect(inv.invoice_lines).toHaveLength(1);
    expect(inv.invoice_lines[0].vat).toBe(0);
    expect(inv).toMatchObject({ customer_street: 'Bahnhofstrasse 1', country_id: 'CHE', customer_vat: 'CHE-123' });
  });

  it('creates the invoice, then reads the number onFact gave it', async () => {
    vi.stubEnv('ONFACT_API_KEY', 'key');
    vi.stubEnv('ONFACT_COMPANY_UUID', 'company');
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const body = init.method === 'POST' ? { id: 77, code: 'Created' } : { id: 77, number: 6, number_formatted: 'F260006', total_amount_incl: { _: 6845, EUR: 6845 } };
      return new Response(JSON.stringify(body), { status: init.method === 'POST' ? 201 : 200 });
    });
    expect(await createOnfactInvoice(onfactInvoice(order, items, labels))).toEqual({ id: 77, number: 'F260006', total: 6845 });
    expect(calls[0].url).toBe('https://api5.onfact.be/v1/invoices.json');
    expect(calls[0].init.headers).toMatchObject({ 'x-session-key': 'key', 'x-company-uuid': 'company', 'x-actions': 'FIND-OR-CREATE-CUSTOMER' });
    expect(calls[1].url).toBe('https://api5.onfact.be/v1/invoices/77.json');
  });

  it('warns when onFact\'s total is not what the client paid', () => {
    expect(totalMismatch(6845, 6845, 'EUR')).toBeNull();
    expect(totalMismatch(null, 6845, 'EUR')).toBeNull();
    expect(totalMismatch(6844.99, 6845, 'EUR')).toContain('6844.99');
  });

  it('sends a pickup order (no delivery address) with the billing country in three letters', () => {
    const inv = onfactInvoice(
      { ...order, shipping_address: {}, billing_address: { country: 'BE' }, shipping: 0, gift_wrap: false, total: 6800, locale: 'en' },
      items,
      labels,
    );
    expect(inv).toMatchObject({ country_id: 'BEL', customer_email: 'zoe@example.com' });
    expect(inv).not.toHaveProperty('customer_street');
    expect(inv).not.toHaveProperty('language_id');
  });

  it('turns two-letter countries into the three letters onFact wants', () => {
    expect(alpha3('BE')).toBe('BEL');
    expect(alpha3('nl')).toBe('NLD');
    expect(alpha3('GB')).toBe('GBR');
    expect(alpha3('CHE')).toBe('CHE');
    expect(alpha3('')).toBeUndefined();
    expect(alpha3('ZZ')).toBeUndefined();
  });

  it('shows which fields onFact rejected', async () => {
    expect(validationDetails({ message: 'x', errors: { country_id: { inList: 'Invalid country' } } })).toBe('country_id: Invalid country');
    expect(validationDetails({ message: 'x' })).toBe('');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ message: 'The resource could not be validated', errors: { language_id: ['Unknown language'] } }), { status: 422 }));
    await expect(createOnfactInvoice(onfactInvoice(order, items, labels))).rejects.toThrow('onFact: The resource could not be validated (language_id: Unknown language)');
  });

  it('makes the credit note with the invoice lines, or one line for a partial refund', () => {
    const paid = { ...order, invoice_number: 'F260006' };
    const lbl = { ...labels, partial: 'Partial refund (F260006)' };
    const full = onfactCreditNote(paid, items, lbl, 6845);
    expect(full.creditnote_lines).toEqual(onfactInvoice(paid, items, labels).invoice_lines);
    expect(full).toMatchObject({ customer_name: 'Zoë Lefèvre', country_id: 'BEL', vattype: 'incl' });
    expect(full.text).toContain('F260006');
    expect(full).not.toHaveProperty('invoice_lines');
    const part = onfactCreditNote(paid, items, lbl, 100);
    expect(part.creditnote_lines).toEqual([{ name: 'Partial refund (F260006)', quantity: 1, price: 100, vat: 21 }]);
    const exp = onfactCreditNote({ ...paid, vat_scheme: 'export', vat_rate: 0 }, items, lbl, 100);
    expect(exp.vat_exception).toBe('47');
  });

  it('says clearly when onFact refuses', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ code: 'Bad Request', message: 'customer_name is required' }), { status: 400 }));
    await expect(createOnfactInvoice(onfactInvoice(order, items, labels))).rejects.toThrow(OnfactRefused);
  });

  it('records the payment only when a payment account is set', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: 1 }), { status: 201 }));
    vi.stubGlobal('fetch', fetch);
    expect(await markOnfactPaid(77, 6845, 'EUR', '2026-11-30T10:00:00Z')).toBe(false);
    vi.stubEnv('ONFACT_PAYMENT_ACCOUNT_ID', 'acc');
    expect(await markOnfactPaid(77, 6845, 'EUR', '2026-11-30T10:00:00Z')).toBe(true);
    expect(JSON.parse(String((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ payment_account_id: 'acc', date: '2026-11-30', amount: 6845, currency_id: 'EUR' });
  });

  it('checks the connection by reading only', async () => {
    expect((await checkOnfact()).ok).toBe(false);
    vi.stubEnv('ONFACT_API_KEY', 'key');
    vi.stubEnv('ONFACT_COMPANY_UUID', 'company');
    const fetch = vi.fn(async () => new Response(JSON.stringify({ count: 5, items: [{ id: 9, number_formatted: 'F260005' }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    expect(await checkOnfact()).toEqual({ ok: true, count: 5, latest: 'F260005', error: null });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/invoices.json?limit=1');
    expect(init.method).toBeUndefined();
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ message: 'Invalid session key' }), { status: 401 }));
    expect(await checkOnfact()).toMatchObject({ ok: false, error: 'onFact: Invalid session key' });
  });
});
