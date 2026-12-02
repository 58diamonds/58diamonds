'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { askConfirm } from '@/components/admin/confirm';
import { Button, Card, Help, Loading, PageTitle, SelectField, TextField, inputCls } from '@/components/admin/ui';
import { adminFetch } from '@/lib/admin-client';
import { formatDate, formatPrice } from '@/lib/format';
import { type ManualCreditNote, type ManualCreditNoteInput, checkManualCreditNote, leftToCredit } from '@/lib/manual-credit-notes';
import type { ManualInvoice } from '@/lib/manual-invoices';
import type { OnfactInvoiceSummary } from '@/lib/onfact';
import type { ImportedInvoice } from '@/lib/onfact-invoice-import';
import { getAdminDb } from '@/lib/supabase';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date());

/**
 * Admin > Invoices > Non web credit note: cancels a non-web invoice in whole
 * or in part. The number comes from onFact. No payment goes through the
 * website: return the money the way it was paid.
 */
export default function NewCreditNote() {
  const router = useRouter();
  const db = getAdminDb();
  const [invoices, setInvoices] = useState<ManualInvoice[] | null>(null);
  const [notes, setNotes] = useState<Pick<ManualCreditNote, 'manual_invoice_id' | 'total'>[]>([]);
  const [cn, setCn] = useState<ManualCreditNoteInput>({ invoice_id: '', issue_date: today(), full: true, title: '', amount: undefined, note: '' });
  // Invoices made directly in onFact (value "onfact:<id>" in the list), read when chosen.
  const [fromOnfact, setFromOnfact] = useState<OnfactInvoiceSummary[] | null>(null);
  const [onfactNote, setOnfactNote] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportedInvoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<ManualCreditNoteInput>) => setCn((v) => ({ ...v, ...patch }));

  useEffect(() => {
    Promise.all([
      db.from('manual_invoices').select('*').not('invoice_number', 'is', null).order('invoice_number', { ascending: false }).limit(1000),
      db.from('manual_credit_notes').select('manual_invoice_id, total').limit(5000),
    ]).then(([inv, cns]) => {
      setInvoices((inv.data ?? []) as ManualInvoice[]);
      setNotes((cns.data ?? []) as never);
      const params = new URLSearchParams(window.location.search);
      const wanted = params.get('invoice');
      if (wanted) setCn((v) => ({ ...v, invoice_id: wanted }));
      // From Admin > Invoices: an invoice made directly in onFact.
      const fromList = Number(params.get('onfact'));
      if (Number.isInteger(fromList) && fromList > 0) choose(`onfact:${fromList}`);
    });
    adminFetch('/api/admin/manual-credit-note', { action: 'onfact-list' })
      .then((res: Record<string, unknown>) => {
        setFromOnfact((res.invoices as OnfactInvoiceSummary[]) ?? []);
        if (res.error) setOnfactNote(`Could not read the invoices in onFact: ${String(res.error)}`);
      })
      .catch((e: Error) => {
        setFromOnfact([]);
        setOnfactNote(`Could not read the invoices in onFact: ${e.message}`);
      });
  }, [db]);

  async function choose(value: string) {
    setError(null);
    setPreview(null);
    if (!value.startsWith('onfact:')) return set({ invoice_id: value, onfact_id: undefined });
    const onfactId = Number(value.slice('onfact:'.length));
    set({ invoice_id: '', onfact_id: onfactId, full: true, locale: cn.locale ?? 'nl' });
    const res = await adminFetch('/api/admin/manual-credit-note', { action: 'onfact-read', onfactId }).catch((e: Error): Record<string, unknown> => ({ error: e.message }));
    if (res.invoice) setPreview(res.invoice as ImportedInvoice);
    else setError(`Could not read this invoice from onFact: ${String(res.error ?? 'unknown error')}`);
  }

  if (!invoices) return <Loading />;
  const onfactChosen = Boolean(cn.onfact_id);
  const inv: (Pick<ManualInvoice, 'invoice_number' | 'total' | 'tax' | 'issue_date' | 'name' | 'lines' | 'vat_scheme'> & { id?: string }) | null = onfactChosen
    ? preview
    : (invoices.find((i) => i.id === cn.invoice_id) ?? null);
  const earlier = onfactChosen ? [] : notes.filter((n) => n.manual_invoice_id === cn.invoice_id);
  const left = inv ? leftToCredit(inv, earlier) : 0;
  const full = cn.full && earlier.length === 0;
  const amount = full ? Number(inv?.total ?? 0) : Number(cn.amount ?? 0);

  async function save() {
    const input = { ...cn, full };
    const problem = onfactChosen && !preview ? 'Wait until the invoice is read from onFact.' : checkManualCreditNote(input, inv, earlier);
    if (problem || !inv) return setError(problem);
    setError(null);
    if (
      !(await askConfirm(
        `Make a credit note of ${formatPrice(amount, 'EUR')} for invoice ${inv.invoice_number} (${inv.name})? This takes the next credit note number in onFact and can't be deleted afterwards.`,
      ))
    )
      return;
    setBusy(true);
    const res = await adminFetch('/api/admin/manual-credit-note', { action: 'create', note: input }).catch((e: Error): Record<string, unknown> => ({ error: e.message }));
    setBusy(false);
    if (res.error) return setError(String(res.error));
    router.push('/invoices');
  }

  return (
    <div className="max-w-3xl">
      <PageTitle title="Non web credit note" back={{ href: '/invoices', label: 'Invoices' }} />
      <Help>
        Cancels a non-web invoice, in whole or in part: one made here, or one made directly in onFact (the list shows onFact&apos;s newest 100). It gets the next
        credit note number from onFact and the same design as the invoices. Nothing is paid back through the website: return the money the way the client paid.
        Website orders are refunded from their order page instead.
      </Help>
      {invoices.length === 0 && fromOnfact?.length === 0 ? (
        <p className="text-sm text-[var(--color-stone)]">{onfactNote ?? 'No non-web invoices with a number yet.'}</p>
      ) : (
        <div className="space-y-6">
          <Card title="Invoice">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Invoice to credit"
                value={cn.onfact_id ? `onfact:${cn.onfact_id}` : cn.invoice_id}
                onChange={choose}
                options={[
                  { value: '', label: 'Choose…' },
                  ...invoices.map((i) => ({
                    value: i.id,
                    label: `${i.invoice_number} · ${i.name} · ${formatPrice(Number(i.total), 'EUR')}${i.source === 'onfact' ? ' (from onFact)' : ''}`,
                  })),
                  ...(preview && !(fromOnfact ?? []).some((i) => i.id === preview.onfact_invoice_id)
                    ? [{ value: `onfact:${preview.onfact_invoice_id}`, label: `${preview.invoice_number} · ${preview.name} · ${formatPrice(preview.total, 'EUR')} (onFact)` }]
                    : []),
                  ...(fromOnfact ?? []).map((i) => ({
                    value: `onfact:${i.id}`,
                    label: `${i.number} · ${i.name} · ${i.total != null ? formatPrice(i.total, 'EUR') : ''} (onFact)`,
                  })),
                ]}
                hint={fromOnfact === null ? 'Reading the invoices made in onFact…' : (onfactNote ?? undefined)}
              />
              <TextField label="Date" type="date" value={cn.issue_date ?? ''} onChange={(v) => set({ issue_date: v })} />
            </div>
            {onfactChosen && !preview && !error && <p className="mt-4 text-sm text-[var(--color-stone)]">Reading the invoice from onFact…</p>}
            {inv && (
              <p className="mt-4 text-sm text-[var(--color-stone)]">
                {formatDate(inv.issue_date, 'en')}: {inv.lines.map((l) => `${l.quantity > 1 ? `${l.quantity} × ` : ''}${l.title} ${formatPrice(l.unit_price, 'EUR')}`).join(', ')}.{' '}
                {earlier.length > 0 ? `Already credited ${formatPrice(Number(inv.total) - left, 'EUR')}, left ${formatPrice(left, 'EUR')}.` : ''}
              </p>
            )}
            {preview && (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <p className="text-sm text-[var(--color-stone)]">
                  Read from onFact: {preview.name}
                  {preview.address.city ? `, ${preview.address.city}` : ''}
                  {preview.buyer_vat ? `, ${preview.buyer_vat}` : ''}. {preview.vat_scheme === 'belgium' ? `VAT ${preview.vat_rate}%` : preview.vat_scheme === 'intra' ? '0% intra-Community' : '0% export'}. Credit notes
                  made directly in onFact for this invoice are not counted here.
                </p>
                <SelectField
                  label="Language of the credit note"
                  value={cn.locale ?? 'nl'}
                  onChange={(v) => set({ locale: v })}
                  options={[
                    { value: 'nl', label: 'Dutch' },
                    { value: 'fr', label: 'French' },
                    { value: 'en', label: 'English' },
                  ]}
                />
              </div>
            )}
          </Card>
          {inv && left > 0 && (
            <Card title="What to credit">
              <div className="space-y-4">
                {earlier.length === 0 && (
                  <label className="flex items-center gap-3 text-sm">
                    <input type="radio" name="what" checked={cn.full} onChange={() => set({ full: true })} />
                    The whole invoice ({formatPrice(Number(inv.total), 'EUR')}), with the same lines
                  </label>
                )}
                <label className="flex items-center gap-3 text-sm">
                  <input type="radio" name="what" checked={!full} onChange={() => set({ full: false })} />
                  Part of it
                </label>
                {!full && (
                  <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
                    <TextField
                      label="Line on the credit note (optional)"
                      value={cn.title ?? ''}
                      onChange={(v) => set({ title: v })}
                      placeholder="Partial refund"
                      hint="Empty: “Partial refund” in the invoice’s language."
                    />
                    <label className="block">
                      <span className="text-sm">{inv.vat_scheme === 'belgium' ? 'Amount, VAT included (€)' : 'Amount (€)'}</span>
                      <input
                        type="number"
                        min={0}
                        max={left}
                        step="0.01"
                        value={cn.amount ?? ''}
                        onChange={(e) => set({ amount: e.target.value === '' ? undefined : Number(e.target.value) })}
                        className={inputCls}
                      />
                    </label>
                  </div>
                )}
              </div>
            </Card>
          )}
          {inv && left > 0 && (
            <Card title="Note on the credit note">
              <TextField
                label="Note (optional)"
                multiline
                rows={3}
                value={cn.note ?? ''}
                onChange={(v) => set({ note: v })}
                hint="Printed under the total, for example “Ring returned on 2 December, refunded by bank transfer”."
              />
            </Card>
          )}
          {inv && left > 0 && (
            <div className="flex flex-wrap items-center gap-4">
              <p className="text-lg">Credit note {formatPrice(amount, 'EUR')}</p>
              <Button tone="dark" onClick={save} disabled={busy}>
                {busy ? 'Making…' : 'Make credit note'}
              </Button>
            </div>
          )}
          {inv && left <= 0 && <p className="text-sm">Invoice {inv.invoice_number} is already fully credited.</p>}
          {error && <p className="text-sm text-red-800">{error}</p>}
        </div>
      )}
    </div>
  );
}
