'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { askConfirm } from '@/components/admin/confirm';
import { Button, Card, Help, PageTitle, SelectField, TextField, inputCls } from '@/components/admin/ui';
import { adminFetch } from '@/lib/admin-client';
import { formatPrice } from '@/lib/format';
import { MANUAL_VAT_LABEL, type ManualInvoiceInput, type ManualLine, type ManualVat, checkManualInvoice, totalsOf } from '@/lib/manual-invoices';
import { COUNTRY_NAMES } from '@/lib/shipping';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date());
const emptyLine = (): ManualLine => ({ title: '', detail: '', quantity: 1, unit_price: 0 });

/** Admin > Invoices > Non web invoice: the form. */
export default function NewInvoice() {
  const router = useRouter();
  const [inv, setInv] = useState<ManualInvoiceInput>({
    locale: 'nl',
    issue_date: today(),
    name: '',
    email: '',
    address: { country: 'BE' },
    buyer_vat: '',
    vat_scheme: 'belgium',
    vat_rate: 21,
    lines: [emptyLine()],
    note: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<ManualInvoiceInput>) => setInv((v) => ({ ...v, ...patch }));
  const setAddress = (patch: Partial<ManualInvoiceInput['address']>) => setInv((v) => ({ ...v, address: { ...v.address, ...patch } }));
  const setLine = (i: number, patch: Partial<ManualLine>) => setInv((v) => ({ ...v, lines: v.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  const { total, tax } = totalsOf(inv);
  const priceLabel = inv.vat_scheme === 'belgium' ? 'Price each, VAT included (€)' : 'Price each (€)';

  async function save() {
    const problem = checkManualInvoice(inv);
    if (problem) return setError(problem);
    setError(null);
    if (!(await askConfirm(`Make invoice for ${inv.name}, ${formatPrice(total, 'EUR')}? This takes the next invoice number in onFact. An invoice can't be deleted afterwards, only cancelled with a credit note in onFact.`))) return;
    setBusy(true);
    const res = await adminFetch('/api/admin/manual-invoice', { action: 'create', invoice: inv }).catch((e: Error): Record<string, unknown> => ({ error: e.message }));
    setBusy(false);
    if (res.error) return setError(String(res.error));
    router.push('/invoices');
  }

  return (
    <div className="max-w-3xl">
      <PageTitle title="Non web invoice" back={{ href: '/invoices', label: 'Invoices' }} />
      <Help>For a sale outside the website. It gets the next number from onFact and the same design as the website invoices. Afterwards, download the PDF or email it from the Invoices list.</Help>
      <div className="space-y-6">
        <Card title="Invoice">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Language of the invoice"
              value={inv.locale}
              onChange={(v) => set({ locale: v })}
              options={[
                { value: 'nl', label: 'Dutch' },
                { value: 'fr', label: 'French' },
                { value: 'en', label: 'English' },
              ]}
            />
            <TextField label="Date" type="date" value={inv.issue_date ?? ''} onChange={(v) => set({ issue_date: v })} />
          </div>
        </Card>
        <Card title="Client">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Name or company" value={inv.name} onChange={(v) => set({ name: v })} required />
            <TextField label="Email (to send the invoice)" type="email" value={inv.email ?? ''} onChange={(v) => set({ email: v })} />
            <TextField label="Street and number" value={inv.address.line1 ?? ''} onChange={(v) => setAddress({ line1: v })} />
            <TextField label="Address line 2" value={inv.address.line2 ?? ''} onChange={(v) => setAddress({ line2: v })} />
            <TextField label="Postal code" value={inv.address.postal_code ?? ''} onChange={(v) => setAddress({ postal_code: v })} />
            <TextField label="City" value={inv.address.city ?? ''} onChange={(v) => setAddress({ city: v })} />
            <SelectField
              label="Country"
              value={inv.address.country ?? 'BE'}
              onChange={(v) => setAddress({ country: v })}
              options={Object.entries(COUNTRY_NAMES).map(([value, label]) => ({ value, label }))}
            />
            <TextField label="VAT number (businesses)" value={inv.buyer_vat ?? ''} onChange={(v) => set({ buyer_vat: v })} placeholder="BE0123456789" />
          </div>
        </Card>
        <Card title="VAT">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="VAT"
              value={inv.vat_scheme}
              onChange={(v: ManualVat) => set({ vat_scheme: v })}
              options={(Object.keys(MANUAL_VAT_LABEL) as ManualVat[]).map((value) => ({ value, label: MANUAL_VAT_LABEL[value] }))}
              hint="Not sure for a trade sale? Check with the accountant before making the invoice."
            />
            {inv.vat_scheme === 'belgium' && (
              <label className="block">
                <span className="text-sm">VAT rate (%)</span>
                <input type="number" min={0} step="0.01" value={inv.vat_rate} onChange={(e) => set({ vat_rate: Number(e.target.value) })} className={inputCls} />
              </label>
            )}
          </div>
        </Card>
        <Card title="Lines">
          <div className="space-y-5">
            {inv.lines.map((l, i) => (
              <div key={i} className="grid gap-3 border-b border-[var(--color-line)] pb-5 sm:grid-cols-[1fr_6rem_9rem_auto]">
                <div className="space-y-2">
                  <TextField label={`Line ${i + 1}`} value={l.title} onChange={(v) => setLine(i, { title: v })} placeholder="Pear diamond halo ring" />
                  <TextField label="Details (optional)" value={l.detail ?? ''} onChange={(v) => setLine(i, { detail: v })} placeholder="18k white gold, 1.02 ct F VS1, GIA 1234567890" />
                </div>
                <label className="block">
                  <span className="text-sm">Quantity</span>
                  <input type="number" min={1} step={1} value={l.quantity} onChange={(e) => setLine(i, { quantity: Number(e.target.value) })} className={inputCls} />
                </label>
                <label className="block">
                  <span className="text-sm">{priceLabel}</span>
                  <input type="number" min={0} step="0.01" value={l.unit_price || ''} onChange={(e) => setLine(i, { unit_price: Number(e.target.value) })} className={inputCls} />
                </label>
                <div className="self-end">
                  {inv.lines.length > 1 && (
                    <Button tone="danger" onClick={() => set({ lines: inv.lines.filter((_, j) => j !== i) })}>
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {inv.lines.length < 8 && <Button onClick={() => set({ lines: [...inv.lines, emptyLine()] })}>Add a line</Button>}
          </div>
        </Card>
        <Card title="Note on the invoice">
          <TextField
            label="Note (optional)"
            multiline
            rows={3}
            value={inv.note ?? ''}
            onChange={(v) => set({ note: v })}
            hint="Printed under the total, for example payment terms and bank account, or “Paid in full on 30 November”."
          />
        </Card>
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-lg">
            Total {formatPrice(total, 'EUR')}
            {tax > 0 && <span className="text-sm text-[var(--color-stone)]"> (of which VAT {formatPrice(tax, 'EUR')})</span>}
          </p>
          <Button tone="dark" onClick={save} disabled={busy}>
            {busy ? 'Making…' : 'Make invoice'}
          </Button>
        </div>
        {error && <p className="text-sm text-red-800">{error}</p>}
      </div>
    </div>
  );
}
