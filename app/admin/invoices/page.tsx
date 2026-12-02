'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { askConfirm } from '@/components/admin/confirm';
import { Badge, Button, Help, Loading, PageTitle } from '@/components/admin/ui';
import { adminFetch } from '@/lib/admin-client';
import { formatDate, formatPrice } from '@/lib/format';
import type { ManualCreditNote } from '@/lib/manual-credit-notes';
import type { ManualInvoice } from '@/lib/manual-invoices';
import type { OnfactInvoiceSummary } from '@/lib/onfact';
import type { ImportedInvoice } from '@/lib/onfact-invoice-import';
import { getAdminDb } from '@/lib/supabase';

/** A website order as the invoice list needs it. */
interface WebInvoice {
  id: string;
  number: number;
  invoice_number: string | null;
  invoiced_at: string | null;
  paid_at: string;
  name: string | null;
  email: string;
  total: number;
  currency: string;
  onfact_error: string | null;
}

type Row = { kind: 'web'; inv: WebInvoice } | { kind: 'manual'; inv: ManualInvoice };

/** A website order's credit note (a refund from Admin > Orders). */
interface WebCredit {
  id: string;
  number: number;
  name: string | null;
  email: string;
  invoice_number: string | null;
  credit_note_number: string;
  credit_note_date: string | null;
  refunded_at: string | null;
  refunded_amount: number | null;
  currency: string;
}

/** A credit note: non-web (Admin > Invoices) or a website refund (Admin > Orders). */
type CreditRow = { kind: 'manual'; cn: ManualCreditNote; inv: ManualInvoice | undefined } | { kind: 'web'; order: WebCredit };

/** Read straight from onFact: made there, not on the website (read only). */
type OnfactRow = { kind: 'onfact'; doc: OnfactInvoiceSummary };

const numberOf = (r: Row) => r.inv.invoice_number;
/** Newest number first (F27... after F26...); ones with no number yet on top. */
const byNumber = (na: string | null | undefined, nb: string | null | undefined) => (!na || !nb ? (na === nb ? 0 : na ? 1 : -1) : nb.localeCompare(na));
const dateOf = (r: Row) => (r.kind === 'web' ? (r.inv.invoiced_at ?? r.inv.paid_at) : r.inv.issue_date);

/**
 * Admin > Invoices: every invoice, website orders and non-web invoices
 * together, newest number first. All numbers come from onFact (one series).
 * Ones still waiting for their number are listed first.
 */
export default function InvoicesAdmin() {
  const router = useRouter();
  const db = getAdminDb();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [credits, setCredits] = useState<CreditRow[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Details of an onFact row, read when opened: key "inv-<id>" or "cn-<id>".
  const [details, setDetails] = useState<Record<string, { doc?: ImportedInvoice; text?: string | null; error?: string } | 'loading'>>({});
  async function toggleDetails(key: string, kind: 'invoices' | 'creditnotes', onfactId: number) {
    if (details[key]) return setDetails(({ [key]: _gone, ...rest }) => rest);
    setDetails((d) => ({ ...d, [key]: 'loading' }));
    const res = await adminFetch('/api/admin/manual-credit-note', { action: 'onfact-details', kind, onfactId }).catch((e: Error): Record<string, unknown> => ({ error: e.message }));
    setDetails((d) => ({ ...d, [key]: res as { doc?: ImportedInvoice; text?: string | null; error?: string } }));
  }
  /** Rows the website has itself: their details are already here. */
  function toggleLocal(key: string, doc: ImportedInvoice, text: string | null = null) {
    setDetails(({ [key]: open, ...rest }) => (open ? rest : { ...rest, [key]: { doc, text } }));
  }
  const asDoc = (inv: ManualInvoice, over: Partial<ImportedInvoice> = {}): ImportedInvoice => ({
    onfact_invoice_id: Number(inv.onfact_invoice_id ?? 0),
    invoice_number: inv.invoice_number ?? '',
    issue_date: inv.issue_date,
    name: inv.name,
    email: inv.email ?? null,
    address: inv.address ?? {},
    buyer_vat: inv.buyer_vat ?? null,
    vat_scheme: inv.vat_scheme,
    vat_rate: Number(inv.vat_rate),
    lines: inv.lines,
    total: Number(inv.total),
    tax: Number(inv.tax),
    ...over,
  });
  // A click on the row opens or closes its details; buttons and links in it keep their own job.
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  const [onfact, setOnfact] = useState<{ invoices: OnfactInvoiceSummary[]; creditNotes: OnfactInvoiceSummary[]; error: string | null } | null>(null);

  // Everything in onFact, read once: what was made there directly is listed with the website's own.
  useEffect(() => {
    adminFetch('/api/admin/manual-credit-note', { action: 'onfact-all' })
      .then((res) => setOnfact({ invoices: (res.invoices as OnfactInvoiceSummary[]) ?? [], creditNotes: (res.creditNotes as OnfactInvoiceSummary[]) ?? [], error: (res.error as string) ?? null }))
      .catch((e: Error) => setOnfact({ invoices: [], creditNotes: [], error: e.message }));
  }, []);

  const load = useCallback(async () => {
    const [manual, web, manualCredits, webCredits] = await Promise.all([
      db.from('manual_invoices').select('*').order('created_at', { ascending: false }).limit(1000),
      db
        .from('orders')
        .select('id, number, invoice_number, invoiced_at, paid_at, name, email, total, currency, onfact_error')
        .not('paid_at', 'is', null)
        .order('paid_at', { ascending: false })
        .limit(1000),
      db.from('manual_credit_notes').select('*').order('created_at', { ascending: false }).limit(1000),
      db
        .from('orders')
        .select('id, number, name, email, invoice_number, credit_note_number, credit_note_date, refunded_at, refunded_amount, currency')
        .not('credit_note_number', 'is', null)
        .limit(1000),
    ]);
    const all: Row[] = [
      ...((web.data ?? []) as WebInvoice[]).map((inv) => ({
        kind: 'web' as const,
        inv,
      })),
      ...((manual.data ?? []) as ManualInvoice[]).map((inv) => ({
        kind: 'manual' as const,
        inv,
      })),
    ];
    // No number yet first, then by number, newest first (F27... after F26...).
    all.sort((a, b) => {
      const na = numberOf(a);
      const nb = numberOf(b);
      if (!na || !nb) return na === nb ? String(dateOf(b)).localeCompare(String(dateOf(a))) : na ? 1 : -1;
      return nb.localeCompare(na);
    });
    setRows(all);
    const byId = Object.fromEntries(((manual.data ?? []) as ManualInvoice[]).map((i) => [i.id, i]));
    const cr: CreditRow[] = [
      ...((manualCredits.data ?? []) as ManualCreditNote[]).map((cn) => ({ kind: 'manual' as const, cn: { ...cn, total: Number(cn.total) }, inv: byId[cn.manual_invoice_id] })),
      ...((webCredits.data ?? []) as WebCredit[]).map((order) => ({ kind: 'web' as const, order })),
    ];
    // No number yet first, then newest number first.
    const cnNumber = (c: CreditRow) => (c.kind === 'manual' ? c.cn.credit_note_number : c.order.credit_note_number);
    cr.sort((a, b) => {
      const na = cnNumber(a);
      const nb = cnNumber(b);
      if (!na || !nb) return na === nb ? 0 : na ? 1 : -1;
      return nb.localeCompare(na);
    });
    setCredits(cr);
  }, [db]);
  useEffect(() => {
    load();
  }, [load]);

  async function act(inv: ManualInvoice, action: 'retry' | 'email') {
    if (
      action === 'retry' &&
      !(await askConfirm(
        `Make this invoice in onFact now? If the last try said onFact did not answer, first check in onFact that there is no invoice for ${inv.name} yet.`,
      ))
    )
      return;
    if (action === 'email' && !(await askConfirm(`Email invoice ${inv.invoice_number} to ${inv.email}?`))) return;
    setBusy(inv.id);
    const res = await adminFetch('/api/admin/manual-invoice', {
      action,
      id: inv.id,
    }).catch((e: Error): Record<string, unknown> => ({ error: e.message }));
    setBusy(null);
    if (action === 'retry') setMessage(res.number ? `Invoice ${res.number} made in onFact.` : `No number yet: ${String(res.error ?? 'unknown error')}`);
    else setMessage(res.sent ? `Emailed to ${inv.email}.` : String(res.error ?? 'Not sent.'));
    await load();
  }

  async function actCredit(cn: ManualCreditNote, inv: ManualInvoice | undefined, action: 'retry' | 'email') {
    if (
      action === 'retry' &&
      !(await askConfirm(
        `Make this credit note in onFact now? If the last try said onFact did not answer, first check in onFact that there is no credit note for invoice ${inv?.invoice_number ?? ''} yet.`,
      ))
    )
      return;
    if (action === 'email' && !(await askConfirm(`Email credit note ${cn.credit_note_number} to ${inv?.email}?`))) return;
    setBusy(cn.id);
    const res = await adminFetch('/api/admin/manual-credit-note', { action, id: cn.id }).catch((e: Error): Record<string, unknown> => ({ error: e.message }));
    setBusy(null);
    if (action === 'retry') setMessage(res.number ? `Credit note ${res.number} made in onFact.` : `No number yet: ${String(res.error ?? 'unknown error')}`);
    else setMessage(res.sent ? `Emailed to ${inv?.email}.` : String(res.error ?? 'Not sent.'));
    await load();
  }

  async function download(url: string, number: string, prefix = 'invoice') {
    const { data } = await db.auth.getSession();
    const res = await fetch(url, {
      headers: { authorization: `Bearer ${data.session?.access_token ?? ''}` },
    });
    if (!res.ok) return setMessage('Could not make the PDF.');
    const href = URL.createObjectURL(await res.blob());
    const link = document.createElement('a');
    link.href = href;
    link.download = `${prefix}-${number}.pdf`;
    link.click();
  }

  // What the non-web credit notes took off each non-web invoice.
  const credited: Record<string, number> = {};
  for (const c of credits) if (c.kind === 'manual') credited[c.cn.manual_invoice_id] = (credited[c.cn.manual_invoice_id] ?? 0) + Number(c.cn.total);
  const fullyCredited = (inv: ManualInvoice) => (credited[inv.id] ?? 0) >= Number(inv.total) - 0.005;

  if (!rows) return <Loading />;
  const siteInvoices = new Set(rows.map(numberOf).filter(Boolean));
  const siteCredits = new Set(credits.map((c) => (c.kind === 'manual' ? c.cn.credit_note_number : c.order.credit_note_number)).filter(Boolean));
  const invoiceList: (Row | OnfactRow)[] = [...rows, ...(onfact?.invoices ?? []).filter((d) => !siteInvoices.has(d.number)).map((doc) => ({ kind: 'onfact' as const, doc }))];
  invoiceList.sort((a, b) =>
    a.kind !== 'onfact' && b.kind !== 'onfact' && (!numberOf(a) || !numberOf(b))
      ? !numberOf(a) && !numberOf(b)
        ? String(dateOf(b)).localeCompare(String(dateOf(a)))
        : numberOf(a)
          ? 1
          : -1
      : byNumber(a.kind === 'onfact' ? a.doc.number : numberOf(a), b.kind === 'onfact' ? b.doc.number : numberOf(b)),
  );
  const creditList: (CreditRow | OnfactRow)[] = [...credits, ...(onfact?.creditNotes ?? []).filter((d) => !siteCredits.has(d.number)).map((doc) => ({ kind: 'onfact' as const, doc }))];
  const creditNumber = (c: CreditRow | OnfactRow) => (c.kind === 'onfact' ? c.doc.number : c.kind === 'manual' ? c.cn.credit_note_number : c.order.credit_note_number);
  creditList.sort((a, b) => byNumber(creditNumber(a), creditNumber(b)));
  const detailView = (key: string) => {
        const d = details[key];
        if (!d) return null;
        if (d === 'loading') return <p className="w-full text-sm text-[var(--color-stone)]">Reading from onFact…</p>;
        if (!d.doc) return <p className="w-full text-sm text-red-800">Could not read it from onFact: {d.error ?? 'unknown error'}</p>;
        const x = d.doc;
        const address = [x.address.line1, [x.address.postal_code, x.address.city].filter(Boolean).join(' '), x.address.country].filter(Boolean).join(', ');
        return (
          <div className="w-full border-t border-[var(--color-line)] pt-3 text-sm">
            <p>
              {x.name}
              {address ? ` · ${address}` : ''}
              {x.buyer_vat ? ` · ${x.buyer_vat}` : ''}
              {x.email ? ` · ${x.email}` : ''}
            </p>
            {d.text && <p className="mt-1 text-[var(--color-stone)]">{d.text}</p>}
            <ul className="mt-2 space-y-1">
              {x.lines.map((l, i) => (
                <li key={i} className="flex justify-between gap-4">
                  <span>
                    {l.quantity > 1 ? `${l.quantity} × ` : ''}
                    {l.title}
                    {l.detail ? <span className="text-[var(--color-stone)]"> · {l.detail}</span> : null}
                  </span>
                  <span>{formatPrice(Math.abs(l.unit_price * l.quantity), 'EUR')}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[var(--color-stone)]">
              {formatDate(x.issue_date, 'en')} ·{' '}
              {x.vat_scheme === 'belgium' ? `VAT ${x.vat_rate}% included: ${formatPrice(x.tax, 'EUR')}` : x.vat_scheme === 'intra' ? '0% VAT, intra-Community' : '0% VAT, export'} · Total{' '}
              {formatPrice(x.total, 'EUR')}
            </p>
          </div>
        );
      };
  const onfactLi = (doc: OnfactInvoiceSummary, credit: boolean) => (
    <li
      key={`onfact-${credit ? 'cn' : 'inv'}-${doc.id}`}
      className="flex cursor-pointer flex-wrap items-center gap-x-5 gap-y-2 p-4 hover:bg-[var(--color-ivory)]"
      onClick={() => toggleDetails(`${credit ? 'cn' : 'inv'}-${doc.id}`, credit ? 'creditnotes' : 'invoices', doc.id)}
    >
      <span className="font-display w-28 text-2xl">{doc.number}</span>
      <span className="min-w-[11rem] flex-1">
        <span className="block truncate">{doc.name}</span>
        <span className="block truncate text-xs text-[var(--color-stone)]">{credit ? (doc.text ?? 'Made in onFact') : 'Made in onFact'}</span>
      </span>
      <span className="text-xs text-[var(--color-stone)]">{doc.date ? formatDate(doc.date, 'en') : ''}</span>
      <Badge>onFact</Badge>
      <span className="ml-auto w-24 text-right">{doc.total != null ? `${credit ? '−' : ''}${formatPrice(Math.abs(doc.total), 'EUR')}` : ''}</span>
      <span className="flex gap-2" onClick={stop}>
        {!credit && <Button onClick={() => router.push(`/invoices/credit-note?onfact=${doc.id}`)}>Credit note</Button>}
      </span>
      {detailView(`${credit ? 'cn' : 'inv'}-${doc.id}`)}
    </li>
  );
  return (
    <div>
      <PageTitle title="Invoices">
        <Button tone="dark" onClick={() => router.push('/invoices/new')}>
          Non web invoice
        </Button>
        <Button onClick={() => router.push('/invoices/credit-note')}>Non web credit note</Button>
      </PageTitle>
      <Help>
        Tap a row for its details. All invoices, newest first, with their onFact number: website orders, non-web invoices, and what was made directly in onFact (marked onFact, read from onFact each time). Website orders get their invoice automatically when
        they are paid. Non-web invoices are for sales outside the website (in person, to the trade); a non-web credit note cancels one of them, in whole or in part. Credit notes are listed under the invoices.
      </Help>
      {message && <p className="mb-4 text-sm">{message}</p>}
      {onfact === null && <p className="mb-4 text-sm text-[var(--color-stone)]">Reading the invoices and credit notes made directly in onFact…</p>}
      {onfact?.error && <p className="mb-4 text-sm text-red-800">Could not read onFact, so only the website&apos;s own invoices are listed: {onfact.error}</p>}
      {invoiceList.length === 0 ? (
        <p className="text-sm text-[var(--color-stone)]">No invoices yet.</p>
      ) : (
        <ul className="divide-y divide-[var(--color-line)] border border-[var(--color-line)] bg-white">
          {invoiceList.map((r) => {
            if (r.kind === 'onfact') return onfactLi(r.doc, false);
            const inv = r.inv;
            const error = inv.onfact_error;
            return (
              <li
                key={`${r.kind}-${inv.id}`}
                className="flex cursor-pointer flex-wrap items-center gap-x-5 gap-y-2 p-4 hover:bg-[var(--color-ivory)]"
                onClick={() => (r.kind === 'web' ? router.push(`/orders/${inv.id}`) : toggleLocal(`m-${inv.id}`, asDoc(r.inv)))}
              >
                <span className="font-display w-28 text-2xl">{inv.invoice_number ?? '—'}</span>
                <span className="min-w-[11rem] flex-1">
                  <span className="block truncate">{inv.name || (r.kind === 'web' ? r.inv.email : '')}</span>
                  <span className="block truncate text-xs text-[var(--color-stone)]">
                    {r.kind === 'web' ? `Website order ${r.inv.number}` : `Non-web: ${r.inv.lines.map((l) => l.title).join(', ')}`}
                  </span>
                  {error && <span className="mt-1 block text-xs text-red-800">{error}</span>}
                </span>
                <span className="text-xs text-[var(--color-stone)]">{formatDate(String(dateOf(r)), 'en')}</span>
                {r.kind === 'web' ? <Badge>Website</Badge> : r.inv.source === 'onfact' ? <Badge tone="gold">Made in onFact</Badge> : <Badge tone="gold">Non-web</Badge>}
                {r.kind === 'manual' && r.inv.emailed_at && <Badge>Emailed</Badge>}
                {r.kind === 'manual' && credited[r.inv.id] ? <Badge>{fullyCredited(r.inv) ? 'Credited' : 'Part credited'}</Badge> : null}
                <span className="ml-auto w-24 text-right">{formatPrice(Number(inv.total), r.kind === 'web' ? r.inv.currency : 'EUR')}</span>
                <span className="flex gap-2" onClick={stop}>
                  {inv.invoice_number && !(r.kind === 'manual' && r.inv.source === 'onfact') && (
                    <Button
                      onClick={() =>
                        download(r.kind === 'web' ? `/api/invoice/${inv.id}` : `/api/admin/manual-invoice/${inv.id}`, inv.invoice_number as string)
                      }
                    >
                      PDF
                    </Button>
                  )}
                  {r.kind === 'web' ? (
                    <Link href={`/orders/${inv.id}`} className="self-center text-sm underline underline-offset-4">
                      {inv.invoice_number ? 'Order' : 'Open order to make it'}
                    </Link>
                  ) : inv.invoice_number ? (
                    <>
                      {r.inv.email && r.inv.source !== 'onfact' && (
                        <Button onClick={() => act(r.inv, 'email')} disabled={busy === inv.id}>
                          Email
                        </Button>
                      )}
                      {!fullyCredited(r.inv) && <Button onClick={() => router.push(`/invoices/credit-note?invoice=${inv.id}`)}>Credit note</Button>}
                    </>
                  ) : (
                    <Button tone="gold" onClick={() => act(r.inv, 'retry')} disabled={busy === inv.id}>
                      Make in onFact
                    </Button>
                  )}
                </span>
                {r.kind === 'manual' && detailView(`m-${inv.id}`)}
              </li>
            );
          })}
        </ul>
      )}
      {creditList.length > 0 && (
        <>
          <h2 className="font-display mb-3 mt-10 text-2xl">Credit notes</h2>
          <ul className="divide-y divide-[var(--color-line)] border border-[var(--color-line)] bg-white">
            {creditList.map((c) => {
              if (c.kind === 'onfact') return onfactLi(c.doc, true);
              const id = c.kind === 'manual' ? c.cn.id : c.order.id;
              const number = c.kind === 'manual' ? c.cn.credit_note_number : c.order.credit_note_number;
              const name = c.kind === 'manual' ? (c.inv?.name ?? '') : c.order.name || c.order.email;
              const invoice = c.kind === 'manual' ? c.inv?.invoice_number : c.order.invoice_number;
              const date = c.kind === 'manual' ? c.cn.issue_date : (c.order.credit_note_date ?? c.order.refunded_at);
              const amount = c.kind === 'manual' ? c.cn.total : Number(c.order.refunded_amount ?? 0);
              return (
                <li
                  key={`${c.kind}-${id}`}
                  className="flex cursor-pointer flex-wrap items-center gap-x-5 gap-y-2 p-4 hover:bg-[var(--color-ivory)]"
                  onClick={() =>
                    c.kind === 'web'
                      ? router.push(`/orders/${id}`)
                      : c.inv && toggleLocal(`mc-${id}`, asDoc(c.inv, { lines: c.cn.lines, total: Number(c.cn.total), tax: Number(c.cn.tax), issue_date: c.cn.issue_date }), c.cn.note)
                  }
                >
                  <span className="font-display w-28 text-2xl">{number ?? '—'}</span>
                  <span className="min-w-[11rem] flex-1">
                    <span className="block truncate">{name}</span>
                    <span className="block truncate text-xs text-[var(--color-stone)]">
                      For invoice {invoice ?? '—'}
                      {c.kind === 'manual'
                        ? c.cn.full_credit
                          ? ', whole invoice'
                          : `: ${c.cn.lines.map((l) => l.title).join(', ')}`
                        : `, refund of website order ${c.order.number}`}
                    </span>
                    {c.kind === 'manual' && c.cn.onfact_error && <span className="mt-1 block text-xs text-red-800">{c.cn.onfact_error}</span>}
                  </span>
                  <span className="text-xs text-[var(--color-stone)]">{date ? formatDate(String(date), 'en') : ''}</span>
                  {c.kind === 'web' ? <Badge>Website</Badge> : <Badge tone="gold">Non-web</Badge>}
                  {c.kind === 'manual' && c.cn.emailed_at && <Badge>Emailed</Badge>}
                  <span className="ml-auto w-24 text-right">−{formatPrice(amount, c.kind === 'web' ? c.order.currency : 'EUR')}</span>
                  <span className="flex gap-2" onClick={stop}>
                    {number && (
                      <Button onClick={() => download(c.kind === 'web' ? `/api/invoice/${id}?credit=1` : `/api/admin/manual-credit-note/${id}`, number, 'credit-note')}>
                        PDF
                      </Button>
                    )}
                    {c.kind === 'web' ? (
                      <Link href={`/orders/${id}`} className="self-center text-sm underline underline-offset-4">
                        Order
                      </Link>
                    ) : number ? (
                      c.inv?.email && (
                        <Button onClick={() => actCredit(c.cn, c.inv, 'email')} disabled={busy === id}>
                          Email
                        </Button>
                      )
                    ) : (
                      <Button tone="gold" onClick={() => actCredit(c.cn, c.inv, 'retry')} disabled={busy === id}>
                        Make in onFact
                      </Button>
                    )}
                  </span>
                  {c.kind === 'manual' && detailView(`mc-${id}`)}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
