'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { askConfirm } from '@/components/admin/confirm';
import { Badge, Button, Help, Loading, PageTitle } from '@/components/admin/ui';
import { adminFetch } from '@/lib/admin-client';
import { formatDate, formatPrice } from '@/lib/format';
import type { ManualInvoice } from '@/lib/manual-invoices';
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

const numberOf = (r: Row) => r.inv.invoice_number;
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
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [manual, web] = await Promise.all([
      db.from('manual_invoices').select('*').order('created_at', { ascending: false }).limit(1000),
      db
        .from('orders')
        .select('id, number, invoice_number, invoiced_at, paid_at, name, email, total, currency, onfact_error')
        .not('paid_at', 'is', null)
        .order('paid_at', { ascending: false })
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

  async function checkConnection() {
    setBusy('check');
    const res = await adminFetch('/api/admin/onfact-check').catch((e: Error): Record<string, unknown> => ({ ok: false, error: e.message }));
    setBusy(null);
    if (!res.ok) return setMessage(`onFact is not reachable: ${String(res.error ?? 'unknown error')}`);
    const count = typeof res.count === 'number' ? ` It has ${res.count} invoice${res.count === 1 ? '' : 's'}` : '';
    const latest = res.latest ? `, the newest is ${String(res.latest)}` : '';
    setMessage(`onFact is connected.${count}${latest}${count ? '.' : ''} Nothing was created.`);
  }

  async function download(url: string, number: string) {
    const { data } = await db.auth.getSession();
    const res = await fetch(url, {
      headers: { authorization: `Bearer ${data.session?.access_token ?? ''}` },
    });
    if (!res.ok) return setMessage('Could not make the PDF.');
    const href = URL.createObjectURL(await res.blob());
    const link = document.createElement('a');
    link.href = href;
    link.download = `invoice-${number}.pdf`;
    link.click();
  }

  if (!rows) return <Loading />;
  return (
    <div>
      <PageTitle title="Invoices">
        <Button tone="dark" onClick={() => router.push('/invoices/new')}>
          Non web invoice
        </Button>
      </PageTitle>
      <Help>
        All invoices, website orders and non-web invoices together, with their onFact number, newest first. Website orders get their invoice automatically when
        they are paid. Non-web invoices are for sales outside the website (in person, to the trade).
      </Help>
      <div className="mb-4">
        <Button onClick={checkConnection} disabled={busy === 'check'}>
          {busy === 'check' ? 'Checking\u2026' : 'Check onFact connection'}
        </Button>
      </div>
      {message && <p className="mb-4 text-sm">{message}</p>}
      {rows.length === 0 ? (
        <p className="text-sm text-[var(--color-stone)]">No invoices yet.</p>
      ) : (
        <ul className="divide-y divide-[var(--color-line)] border border-[var(--color-line)] bg-white">
          {rows.map((r) => {
            const inv = r.inv;
            const error = inv.onfact_error;
            return (
              <li key={`${r.kind}-${inv.id}`} className="flex flex-wrap items-center gap-x-5 gap-y-2 p-4">
                <span className="font-display w-28 text-2xl">{inv.invoice_number ?? '—'}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{inv.name || (r.kind === 'web' ? r.inv.email : '')}</span>
                  <span className="block truncate text-xs text-[var(--color-stone)]">
                    {r.kind === 'web' ? `Website order ${r.inv.number}` : `Non-web: ${r.inv.lines.map((l) => l.title).join(', ')}`}
                  </span>
                  {error && <span className="mt-1 block text-xs text-red-800">{error}</span>}
                </span>
                <span className="text-xs text-[var(--color-stone)]">{formatDate(String(dateOf(r)), 'en')}</span>
                {r.kind === 'web' ? <Badge>Website</Badge> : <Badge tone="gold">Non-web</Badge>}
                {r.kind === 'manual' && r.inv.emailed_at && <Badge>Emailed</Badge>}
                <span className="w-24 text-right">{formatPrice(Number(inv.total), r.kind === 'web' ? r.inv.currency : 'EUR')}</span>
                <span className="flex gap-2">
                  {inv.invoice_number && (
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
                    r.inv.email && (
                      <Button onClick={() => act(r.inv, 'email')} disabled={busy === inv.id}>
                        Email
                      </Button>
                    )
                  ) : (
                    <Button tone="gold" onClick={() => act(r.inv, 'retry')} disabled={busy === inv.id}>
                      Make in onFact
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
