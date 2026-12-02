'use client';

/* eslint-disable @next/next/no-img-element */
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { OrderStatusBadge, STATUS_LABEL } from '@/components/admin/orders';
import { Badge, Button, Card, Loading, PageTitle, SelectField, TextField } from '@/components/admin/ui';
import { adminFetch } from '@/lib/admin-client';
import { CARRIERS, trackingUrl } from '@/lib/carriers';
import { formatDate, formatPrice } from '@/lib/format';
import { getAdminDb } from '@/lib/supabase';
import { defaultRestock, restockLines, restockable, type RestockLine } from '@/lib/restock-lines';
import type { Order, OrderItem, OrderStatus } from '@/lib/types';
import { askConfirm } from '@/components/admin/confirm';

type Full = Order & { order_items: OrderItem[]; stripe_payment_intent: string | null };

export default function OrderAdmin() {
  const { id } = useParams<{ id: string }>();
  const db = getAdminDb();
  const [order, setOrder] = useState<Full | null>(null);
  const [carrier, setCarrier] = useState('bpost');
  const [number, setNumber] = useState('');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refundAmount, setRefundAmount] = useState('');
  const [restock, setRestock] = useState<Record<string, RestockLine>>({});
  const wasFull = useRef<boolean | null>(null);

  const load = useCallback(async () => {
    const { data } = await db.from('orders').select('*, order_items(*)').eq('id', id).maybeSingle();
    const o = data as Full | null;
    setOrder(o);
    if (o) {
      setCarrier(o.carrier ?? 'bpost');
      setNumber(o.tracking_number ?? '');
      setUrl(o.tracking_url ?? '');
      setNote(o.note ?? '');
      setRefundAmount(Number(o.total).toFixed(2));
      // Before a refund: the whole amount is filled in, so pieces from stock start ticked.
      // After one: only a whole refund starts ticked.
      const full = !o.refunded_at || Math.abs(Number(o.refunded_amount ?? o.total) - Number(o.total)) < 0.005;
      setRestock(defaultRestock(o.order_items, full));
      wasFull.current = !o.refunded_at ? true : null;
    }
  }, [db, id]);

  useEffect(() => {
    load();
  }, [load]);

  // Switching between a whole and a partial refund resets what goes back in stock.
  const amountNow = Number(refundAmount.replace(',', '.'));
  const fullNow = order ? Math.abs(amountNow - Number(order.total)) < 0.005 : true;
  useEffect(() => {
    if (!order || order.refunded_at || wasFull.current === null || wasFull.current === fullNow) return;
    wasFull.current = fullNow;
    setRestock(defaultRestock(order.order_items, fullNow));
  }, [fullNow, order]);

  if (!order) return <Loading />;
  const money = (n: number) => formatPrice(Number(n), order.currency);
  const pickup = order.delivery === 'pickup';
  const a = order.shipping_address ?? {};
  // Pickup orders have no delivery address: show where the invoice goes.
  const shown = pickup ? order.billing_address ?? {} : a;

  async function setStatus(status: OrderStatus, extra: Partial<Order> = {}) {
    setBusy(true);
    const { error } = await db.from('orders').update({ status, ...extra, updated_at: new Date().toISOString() }).eq('id', id);
    setBusy(false);
    if (error) return setMessage(error.message);
    await load();
  }

  async function ship(notify: boolean) {
    const link = url.trim() || trackingUrl(carrier, number, a.postal_code) || null;
    await setStatus('shipped', { carrier, tracking_number: number.trim() || null, tracking_url: link, shipped_at: order!.shipped_at ?? new Date().toISOString() });
    if (notify) {
      const res = await adminFetch('/api/admin/shipped-email', { orderId: id }).catch(() => null);
      setMessage(res?.sent ? `Marked as shipped. ${order!.email} has the tracking link.` : 'Marked as shipped. The email could not be sent; check the email settings.');
    } else setMessage('Saved.');
  }

  async function retryInvoice() {
    if (!(await askConfirm(`Make the invoice for order ${order!.number} in onFact now? If the last try said onFact did not answer, first check in onFact that this order has no invoice yet.`))) return;
    setBusy(true);
    const res = await adminFetch('/api/admin/invoice', { orderId: id }).catch((e: Error): Record<string, unknown> => ({ error: e.message }));
    setBusy(false);
    if (res.number) setMessage(`Invoice ${res.number} made in onFact${res.emailed ? ` and emailed to ${order!.email}` : '. The email to the client could not be sent; check the email settings'}.`);
    else setMessage(`No invoice yet: ${String(res.error ?? 'unknown error')}`);
    await load();
  }

  async function downloadInvoice(credit = false) {
    const { data } = await db.auth.getSession();
    const res = await fetch(`/api/invoice/${id}${credit ? '?credit=1' : ''}`, { headers: { authorization: `Bearer ${data.session?.access_token ?? ''}` } });
    if (!res.ok) return setMessage(credit ? 'No credit note for this order yet.' : 'No invoice for this order (it is not paid).');
    const href = URL.createObjectURL(await res.blob());
    const link = document.createElement('a');
    link.href = href;
    link.download = credit ? `credit-note-${order!.credit_note_number}.pdf` : `invoice-${order!.invoice_number}.pdf`;
    link.click();
  }

  async function refund() {
    const amount = Number(refundAmount.replace(',', '.'));
    if (!(amount > 0) || amount > Number(order!.total)) return setMessage(`Fill in an amount between 0 and ${money(order!.total)}.`);
    const full = Math.abs(amount - Number(order!.total)) < 0.005;
    const lines = restockLines(order!.order_items, restock);
    const back = lines.reduce((n, l) => n + l.quantity, 0);
    const ok = await askConfirm(
      `Refund ${money(amount)} to ${order!.name || order!.email}${full ? ' (the whole order)' : ''}? Stripe sends the money back to the card or account they paid with, onFact makes the credit note, and the client gets it by email. ${back ? `${back} ${back === 1 ? 'piece goes' : 'pieces go'} back in stock.` : 'No piece goes back in stock.'} A refund cannot be undone, and only one refund can be made per order.`,
    );
    if (!ok) return;
    setBusy(true);
    const res = await adminFetch('/api/admin/refund', { orderId: id, amount, restock: lines }).catch((e: Error): Record<string, unknown> => ({ error: e.message }));
    setBusy(false);
    const stock = res.restockError
      ? ` The pieces did not go back in stock: ${String(res.restockError)} Use “Put back in stock” below.`
      : Number(res.restocked) > 0
        ? ` ${Number(res.restocked)} ${Number(res.restocked) === 1 ? 'piece is' : 'pieces are'} back in stock.`
        : '';
    if (!res.ok) setMessage(`No refund made: ${String(res.error ?? 'unknown error')}`);
    else if (res.creditNote) setMessage(`Refunded ${money(amount)}. Credit note ${res.creditNote} made in onFact${res.emailed ? ` and emailed to ${order!.email}` : '. The email to the client could not be sent; check the email settings'}.${stock}`);
    else setMessage(`Refunded ${money(amount)} in Stripe, but the credit note is not made yet: ${String(res.error ?? 'unknown error')} Use “Make credit note in onFact” below.${stock}`);
    await load();
  }

  async function putBack() {
    const lines = restockLines(order!.order_items, restock);
    if (!lines.length) return setMessage('Tick the pieces that go back in stock first.');
    const back = lines.reduce((n, l) => n + l.quantity, 0);
    if (!(await askConfirm(`Put ${back} ${back === 1 ? 'piece' : 'pieces'} of order ${order!.number} back in stock?`))) return;
    setBusy(true);
    const res = await adminFetch('/api/admin/restock', { orderId: id, restock: lines }).catch((e: Error): Record<string, unknown> => ({ error: e.message }));
    setBusy(false);
    if (res.error) setMessage(`Nothing went back in stock: ${String(res.error)}`);
    else setMessage(`${Number(res.restocked)} ${Number(res.restocked) === 1 ? 'piece is' : 'pieces are'} back in stock.`);
    await load();
  }

  const leftToRestock = order.order_items.filter((i) => restockable(i) > 0);
  const restockPicker = (
    <div className="mt-4 space-y-3 border-t border-[var(--color-line)] pt-3">
      <p className="text-xs uppercase tracking-wide text-[var(--color-stone)]">Back in stock</p>
      {leftToRestock.map((i) => {
        const c = restock[i.id] ?? { item: i.id, quantity: 0, not_made: false };
        const left = restockable(i);
        const name = `${i.title}${i.variant ? `, size ${i.variant}` : ''}`;
        const set = (v: Partial<RestockLine>) => setRestock((r) => ({ ...r, [i.id]: { ...c, ...v } }));
        return (
          <div key={i.id} className="text-sm">
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1 accent-[var(--color-gold)]" checked={c.quantity > 0} onChange={(e) => set({ quantity: e.target.checked ? left : 0, ...(e.target.checked ? {} : { not_made: false }) })} />
              <span className="flex flex-wrap items-center gap-2">
                <span>
                  {name}
                  {i.made_to_order && <span className="text-[var(--color-stone)]"> (made to order)</span>}
                </span>
                {left > 1 && c.quantity > 0 && (
                  <select value={c.quantity} onChange={(e) => set({ quantity: Number(e.target.value) })} className="border border-[var(--color-line)] bg-white px-1 text-sm">
                    {Array.from({ length: left }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                )}
              </span>
            </label>
            {i.made_to_order && c.quantity > 0 && (
              <label className="ml-6 mt-1 flex items-start gap-2">
                <input type="checkbox" className="mt-1 accent-[var(--color-gold)]" checked={!!c.not_made} onChange={(e) => set({ not_made: e.target.checked })} />
                <span>
                  Not made yet
                  <span className="block text-xs text-[var(--color-stone)]">Then nothing goes into stock: the piece can be sold made to order again instead.</span>
                </span>
              </label>
            )}
          </div>
        );
      })}
    </div>
  );

  async function retryCreditNote() {
    if (!(await askConfirm(`Make the credit note for order ${order!.number} in onFact now? If the last try said onFact did not answer, first check in onFact that there is no credit note for this order yet.`))) return;
    setBusy(true);
    const res = await adminFetch('/api/admin/credit-note', { orderId: id }).catch((e: Error): Record<string, unknown> => ({ error: e.message }));
    setBusy(false);
    if (res.number) setMessage(`Credit note ${res.number} made in onFact${res.emailed ? ` and emailed to ${order!.email}` : '. The email to the client could not be sent; check the email settings'}.`);
    else setMessage(`No credit note yet: ${String(res.error ?? 'unknown error')}`);
    await load();
  }

  return (
    <div>
      <PageTitle title={`Order #${order.number}`} back={{ href: '/orders', label: 'Orders' }}>
        <OrderStatusBadge status={order.status} />
      </PageTitle>
      {message && <p className="mb-5 border-l-2 border-[var(--color-gold)] bg-white p-3 text-sm">{message}</p>}

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-6">
          <Card title="Items">
            <ul className="divide-y divide-[var(--color-line)]">
              {order.order_items.map((i) => (
                <li key={i.id} className="flex items-center gap-4 py-3">
                  <div className="h-16 w-14 shrink-0 bg-[var(--color-pearl)]">{i.image_url && <img src={i.image_url} alt="" className="h-full w-full object-cover" />}</div>
                  <div className="flex-1">
                    <p className="font-display text-xl">{i.title}</p>
                    <p className="text-xs text-[var(--color-stone)]">
                      {i.variant && <>Size {i.variant} · </>}
                      {i.made_to_order && <>Made to order · </>}
                      {i.quantity} × {money(i.unit_price)}
                    </p>
                  </div>
                  <p>{money(i.unit_price * i.quantity)}</p>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1 border-t border-[var(--color-line)] pt-3 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd>{money(order.subtotal)}</dd></div>
              <div className="flex justify-between"><dt>{pickup ? 'Pickup in Antwerp' : 'Shipping'}</dt><dd>{money(order.shipping)}</dd></div>
              {Number(order.total) - Number(order.subtotal) - Number(order.shipping) > 0 && (
                <div className="flex justify-between"><dt>Gift wrapping</dt><dd>{money(Number(order.total) - Number(order.subtotal) - Number(order.shipping))}</dd></div>
              )}
              <div className="flex justify-between text-base"><dt>Total</dt><dd>{money(order.total)}</dd></div>
            </dl>
            {order.gift_wrap && (
              <div className="mt-4 bg-[var(--color-pearl)] p-3 text-sm">
                <Badge tone="gold">Gift wrap</Badge>
                {order.gift_message && <p className="mt-2 whitespace-pre-line italic">“{order.gift_message}”</p>}
              </div>
            )}
          </Card>

          {pickup && (order.status === 'paid' || order.status === 'processing') && (
            <Card title="Pickup in Antwerp">
              <p className="text-sm">The client chose to pick up in Antwerp. Contact them to arrange a time.</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button tone="dark" disabled={busy} onClick={() => setStatus('delivered', { delivered_at: new Date().toISOString() })}>Mark picked up</Button>
                {order.status === 'paid' && <Button disabled={busy} onClick={() => setStatus('processing')}>Mark as being prepared</Button>}
              </div>
            </Card>
          )}

          {!pickup && (order.status === 'paid' || order.status === 'processing' || order.status === 'shipped') && (
            <Card title="Shipping">
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField label="Carrier" value={carrier} onChange={setCarrier} options={[...CARRIERS.map((c) => ({ value: c.name, label: c.name })), { value: 'Other', label: 'Other' }]} />
                <TextField label="Tracking number" value={number} onChange={setNumber} />
              </div>
              <div className="mt-4">
                <TextField label="Tracking link (optional)" value={url} onChange={setUrl} hint="Leave empty: the link is made from the carrier and number." />
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                {order.status !== 'shipped' && (
                  <>
                    <Button tone="dark" disabled={busy} onClick={() => ship(true)}>Mark shipped and email the client</Button>
                    {order.status === 'paid' && <Button disabled={busy} onClick={() => setStatus('processing')}>Mark as being prepared</Button>}
                  </>
                )}
                {order.status === 'shipped' && (
                  <>
                    <Button disabled={busy} onClick={() => ship(true)}>Save and email the link again</Button>
                    <Button tone="dark" disabled={busy} onClick={() => setStatus('delivered', { delivered_at: new Date().toISOString() })}>Mark delivered</Button>
                  </>
                )}
              </div>
            </Card>
          )}

          <Card title="Private note">
            <TextField label="Only you see this" value={note} onChange={setNote} multiline rows={3} />
            <div className="mt-3">
              <Button onClick={async () => { await db.from('orders').update({ note }).eq('id', id); setMessage('Note saved.'); }}>Save note</Button>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Client">
            <p>{order.name || '-'}</p>
            <p className="text-sm"><a href={`mailto:${order.email}`} className="underline underline-offset-4">{order.email}</a></p>
            {order.phone && <p className="text-sm"><a href={`tel:${order.phone}`} className="underline underline-offset-4">{order.phone}</a></p>}
            {pickup && <p className="mt-3"><Badge tone="gold">Pickup in Antwerp</Badge></p>}
            <p className="mt-3 text-sm leading-relaxed">
              {pickup && (shown.line1 || shown.country) && <span className="block text-xs text-[var(--color-stone)]">Billing address</span>}
              {[shown.line1, shown.line2, [shown.postal_code, shown.city].filter(Boolean).join(' '), shown.country].filter(Boolean).map((l, i) => <span key={i} className="block">{l}</span>)}
            </p>
            <p className="mt-3 text-xs text-[var(--color-stone)]">{order.customer_id ? 'Has an account' : 'Ordered as a guest'} · language {order.locale.toUpperCase()}</p>
          </Card>
          <Card title="Payment">
            <p className="text-sm">Placed {formatDate(order.created_at, 'en', true)}</p>
            {order.paid_at && <p className="text-sm">Paid {formatDate(order.paid_at, 'en', true)}{order.payment_method && <> by {order.payment_method}</>}</p>}
            {order.invoice_number && (
              <p className="mt-3 text-sm">
                Invoice {order.invoice_number} ·{' '}
                <button onClick={() => downloadInvoice()} className="underline underline-offset-4">Download PDF</button>
                {order.onfact_error && <span className="mt-1 block text-xs text-[var(--color-danger,#a33)]">{order.onfact_error}</span>}
              </p>
            )}
            {order.paid_at && !order.invoice_number && (
              <div className="mt-3 text-sm">
                <p>
                  <Badge tone="gold">No invoice yet</Badge>
                </p>
                {order.onfact_error && <p className="mt-2 text-xs text-[var(--color-stone)]">{order.onfact_error}</p>}
                <div className="mt-2">
                  <Button onClick={retryInvoice} disabled={busy}>
                    Make invoice in onFact
                  </Button>
                </div>
              </div>
            )}
            {order.stripe_payment_intent && (
              <a href={`https://dashboard.stripe.com/payments/${order.stripe_payment_intent}`} target="_blank" rel="noreferrer" className="mt-3 block text-sm underline underline-offset-4">
                Open in Stripe ↗
              </a>
            )}
          </Card>
          {order.paid_at && (
            <Card title="Refund">
              {order.refunded_at ? (
                <div className="text-sm">
                  <p>
                    Refunded {money(Number(order.refunded_amount))} on {formatDate(order.refunded_at, 'en', true)}
                    {Number(order.refunded_amount) < Number(order.total) - 0.005 && <> (part of {money(order.total)})</>}
                  </p>
                  {order.credit_note_number ? (
                    <p className="mt-2">
                      Credit note {order.credit_note_number} ·{' '}
                      <button onClick={() => downloadInvoice(true)} className="underline underline-offset-4">Download PDF</button>
                    </p>
                  ) : (
                    <div className="mt-2">
                      <Badge tone="gold">No credit note yet</Badge>
                      {order.credit_note_error && <p className="mt-2 text-xs text-[var(--color-stone)]">{order.credit_note_error}</p>}
                      <div className="mt-2">
                        <Button onClick={retryCreditNote} disabled={busy}>Make credit note in onFact</Button>
                      </div>
                    </div>
                  )}
                  {order.order_items.some((i) => Number(i.restocked ?? 0) > 0) && (
                    <p className="mt-2 text-xs text-[var(--color-stone)]">
                      Back in stock: {order.order_items.filter((i) => Number(i.restocked ?? 0) > 0).map((i) => `${i.restocked} × ${i.title}${i.made_to_order ? ' (made to order)' : ''}`).join(', ')}
                    </p>
                  )}
                  {leftToRestock.length > 0 && (
                    <>
                      {restockPicker}
                      <div className="mt-3">
                        <Button onClick={putBack} disabled={busy}>Put back in stock</Button>
                      </div>
                    </>
                  )}
                </div>
              ) : order.stripe_payment_intent && ['paid', 'processing', 'shipped', 'delivered'].includes(order.status) ? (
                <>
                  <p className="mb-3 text-xs text-[var(--color-stone)]">
                    The money goes back through Stripe to the card or account the client paid with. onFact makes the credit note and the client gets it by email. Change the amount for a partial refund.
                    {!order.invoice_number && ' This order has no invoice yet: make the invoice first, or the credit note will wait for it.'}
                  </p>
                  <TextField label={`Amount to refund (${order.currency})`} value={refundAmount} onChange={setRefundAmount} />
                  {leftToRestock.length > 0 && restockPicker}
                  <div className="mt-3">
                    <Button tone="dark" onClick={refund} disabled={busy}>Refund</Button>
                  </div>
                </>
              ) : order.status === 'refunded' ? (
                <div className="text-sm">
                  <p className="text-[var(--color-stone)]">Marked as refunded outside this box (for example directly in Stripe), so no credit note was made here.</p>
                  {leftToRestock.length > 0 && (
                    <>
                      {restockPicker}
                      <div className="mt-3">
                        <Button onClick={putBack} disabled={busy}>Put back in stock</Button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <p className="text-sm text-[var(--color-stone)]">This order was not paid through Stripe on the website, so it cannot be refunded here.</p>
              )}
            </Card>
          )}
          <Card title="Status">
            <p className="mb-3 text-xs text-[var(--color-stone)]">The Refund box above refunds and sets “Refunded” by itself. Use the Refunded status only for a refund made directly in Stripe.</p>
            <div className="flex flex-wrap gap-2">
              {(['processing', 'shipped', 'delivered', 'refunded', 'cancelled'] as OrderStatus[])
                .filter((s) => s !== order.status && order.status !== 'pending')
                .map((s) => (
                  <Button key={s} disabled={busy} onClick={async () => (await askConfirm(`Set this order to “${STATUS_LABEL[s]}”?`)) && setStatus(s)}>
                    {STATUS_LABEL[s]}
                  </Button>
                ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
