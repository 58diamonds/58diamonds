'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { askConfirm } from '@/components/admin/confirm';
import { Badge, Button, Help, Loading, PageTitle } from '@/components/admin/ui';
import { adminFetch } from '@/lib/admin-client';
import { formatDate, formatPrice } from '@/lib/format';
import type { ManualInvoice } from '@/lib/manual-invoices';
import { getAdminDb } from '@/lib/supabase';

/** Admin > Invoices: non-web invoices (sales in person or to the trade), numbered by onFact. */
export default function InvoicesAdmin() {
  const router = useRouter();
  const db = getAdminDb();
  const [list, setList] = useState<ManualInvoice[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await db.from('manual_invoices').select('*').order('created_at', { ascending: false }).limit(500);
    setList((data ?? []) as ManualInvoice[]);
  }, [db]);
  useEffect(() => {
    load();
  }, [load]);

  async function act(inv: ManualInvoice, action: 'retry' | 'email') {
    if (action === 'retry' && !(await askConfirm(`Make this invoice in onFact now? If the last try said onFact did not answer, first check in onFact that there is no invoice for ${inv.name} yet.`))) return;
    if (action === 'email' && !(await askConfirm(`Email invoice ${inv.invoice_number} to ${inv.email}?`))) return;
    setBusy(inv.id);
    const res = await adminFetch('/api/admin/manual-invoice', { action, id: inv.id }).catch((e: Error): Record<string, unknown> => ({ error: e.message }));
    setBusy(null);
    if (action === 'retry') setMessage(res.number ? `Invoice ${res.number} made in onFact.` : `No number yet: ${String(res.error ?? 'unknown error')}`);
    else setMessage(res.sent ? `Emailed to ${inv.email}.` : String(res.error ?? 'Not sent.'));
    await load();
  }

  async function download(inv: ManualInvoice) {
    const { data } = await db.auth.getSession();
    const res = await fetch(`/api/admin/manual-invoice/${inv.id}`, { headers: { authorization: `Bearer ${data.session?.access_token ?? ''}` } });
    if (!res.ok) return setMessage('Could not make the PDF.');
    const href = URL.createObjectURL(await res.blob());
    const link = document.createElement('a');
    link.href = href;
    link.download = `invoice-${inv.invoice_number}.pdf`;
    link.click();
  }

  if (!list) return <Loading />;
  return (
    <div>
      <PageTitle title="Invoices">
        <Button tone="dark" onClick={() => router.push('/invoices/new')}>
          Non web invoice
        </Button>
      </PageTitle>
      <Help>
        Invoices for sales outside the website (in person, to the trade), with the same design as the website invoices. The number comes from onFact, so all invoices stay one series. Website orders get their invoice automatically; they are under Orders.
      </Help>
      {message && <p className="mb-4 text-sm">{message}</p>}
      {list.length === 0 ? (
        <p className="text-sm text-[var(--color-stone)]">No non-web invoices yet.</p>
      ) : (
        <ul className="divide-y divide-[var(--color-line)] border border-[var(--color-line)] bg-white">
          {list.map((inv) => (
            <li key={inv.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 p-4">
              <span className="font-display w-28 text-2xl">{inv.invoice_number ?? '—'}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{inv.name}</span>
                <span className="block truncate text-xs text-[var(--color-stone)]">{inv.lines.map((l) => l.title).join(', ')}</span>
                {inv.onfact_error && <span className="mt-1 block text-xs text-red-800">{inv.onfact_error}</span>}
              </span>
              <span className="text-xs text-[var(--color-stone)]">{formatDate(inv.issue_date, 'en')}</span>
              {inv.emailed_at && <Badge>Emailed</Badge>}
              <span className="w-24 text-right">{formatPrice(Number(inv.total), 'EUR')}</span>
              <span className="flex gap-2">
                {inv.invoice_number ? (
                  <>
                    <Button onClick={() => download(inv)}>PDF</Button>
                    {inv.email && (
                      <Button onClick={() => act(inv, 'email')} disabled={busy === inv.id}>
                        Email
                      </Button>
                    )}
                  </>
                ) : (
                  <Button tone="gold" onClick={() => act(inv, 'retry')} disabled={busy === inv.id}>
                    Make in onFact
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
