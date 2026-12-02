import { describe, expect, it } from 'vitest';
import { alpha2 } from './country-codes';
import { invoiceFromOnfact } from './onfact-invoice-import';

describe('invoices read back from onFact', () => {
  it('turns onFact’s invoice into the website’s shape, prices VAT included', () => {
    const inv = invoiceFromOnfact({
      id: 41,
      number_formatted: 'F260002',
      date: '2026-11-12',
      vattype: 'excl',
      customer_name: 'Bijoux SA',
      customer_email: 'compta@example.com',
      customer_street: 'Rue Neuve 1',
      customer_citycode: '1000',
      customer_city: 'Bruxelles',
      country_id: 'BEL',
      customer_vat: 'BE0999999999',
      invoice_lines: [
        { name: 'Ring', text: '18k gold', quantity: 1, price: 1000, vat: 21 },
        { name: 'Engraving', quantity: '2', price: { _: 50, EUR: 50 }, vat: 21 },
      ],
      total_amount_incl: { _: 1331, EUR: 1331 },
      total_amount_excl: 1100,
    });
    expect(inv).toEqual({
      onfact_invoice_id: 41,
      invoice_number: 'F260002',
      issue_date: '2026-11-12',
      name: 'Bijoux SA',
      email: 'compta@example.com',
      address: { line1: 'Rue Neuve 1', postal_code: '1000', city: 'Bruxelles', country: 'BE' },
      buyer_vat: 'BE0999999999',
      vat_scheme: 'belgium',
      vat_rate: 21,
      lines: [
        { title: 'Ring', detail: '18k gold', quantity: 1, unit_price: 1210 },
        { title: 'Engraving', quantity: 2, unit_price: 60.5 },
      ],
      total: 1331,
      tax: 231,
    });
  });

  it('reads the VAT box, and falls back to one line when the lines do not add up', () => {
    const exp = invoiceFromOnfact({ id: 2, number_formatted: 'F260001', vat_exception: '47/EX', customer_name: 'X', total_amount_incl: 500, invoice_lines: [{ name: 'A', quantity: 1, price: 400, vat: 0 }] });
    expect(exp?.vat_scheme).toBe('export');
    expect(exp?.tax).toBe(0);
    expect(exp?.lines).toEqual([{ title: 'Invoice F260001', quantity: 1, unit_price: 500 }]);
    expect(invoiceFromOnfact({ id: 3, number_formatted: 'F260003', vat_exception: '46', total_amount_incl: 10 })?.vat_scheme).toBe('intra');
    expect(invoiceFromOnfact({ id: 4 })).toBeNull();
  });

  it('turns three-letter countries back into two', () => {
    expect(alpha2('BEL')).toBe('BE');
    expect(alpha2('che')).toBe('CH');
    expect(alpha2('NL')).toBe('NL');
    expect(alpha2('XXX')).toBeUndefined();
  });
});

describe('reading onFact lists', () => {
  it('reads page after page, and stops when onFact ignores the offset', async () => {
    const { listOnfact } = await import('./onfact');
    process.env.ONFACT_API_KEY = 'k';
    process.env.ONFACT_COMPANY_UUID = 'u';
    const all = Array.from({ length: 150 }, (_, i) => ({ id: 150 - i, number_formatted: `F26${String(150 - i).padStart(4, '0')}`, customer_name: 'X', total_amount_incl: 10 }));
    const urls: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      urls.push(url);
      const offset = Number(new URL(url).searchParams.get('offset'));
      return new Response(JSON.stringify({ count: 150, items: all.slice(offset, offset + 100) }));
    }) as typeof fetch;
    try {
      const list = await listOnfact('creditnotes', 1000);
      expect(list).toHaveLength(150);
      expect(list[0].number).toBe('F260150');
      expect(urls).toHaveLength(2);
      globalThis.fetch = (async () => new Response(JSON.stringify({ items: all.slice(0, 100) }))) as typeof fetch;
      expect(await listOnfact('invoices', 1000)).toHaveLength(100);
    } finally {
      globalThis.fetch = real;
    }
  });
});
