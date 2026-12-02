import 'server-only';
import { sendEmail } from './email';
import { refundMail } from './emails';
import { getSettings } from './data';
import { invoicePdf } from './invoice';
import { OnfactRefused, createOnfactCreditNote, onfactConfigured, onfactCreditNote, readOnfactCreditNote } from './onfact';
import { loadOrder, translatorFor } from './orders';
import { getStripe, toCents } from './stripe';
import { getServiceDb } from './supabase';
import { restockLines, type RestockLine } from './restock-lines';
import type { Order, OrderItem } from './types';

/**
 * Refunds from Admin > Orders. One refund per order, the whole amount or part
 * of it: the money goes back through Stripe, then onFact makes the credit note
 * (its number, like the invoices), and the client gets an email with the
 * credit note PDF. If onFact fails, the refund stands and the credit note can
 * be made again from the same page; Stripe is never asked twice.
 */

const REFUNDABLE = ['paid', 'processing', 'shipped', 'delivered'];
const round = (n: number) => Math.round(n * 100) / 100;

/** What stops a refund of `amount` on this order, in words for the admin, or null. */
export function refundProblem(order: Pick<Order, 'status' | 'total' | 'refunded_at'> & { stripe_payment_intent?: string | null }, amount: number): string | null {
  if (order.refunded_at) return 'This order was already refunded.';
  if (!REFUNDABLE.includes(order.status)) return 'Only a paid order can be refunded.';
  if (!order.stripe_payment_intent) return 'This order has no Stripe payment to refund.';
  if (!Number.isFinite(amount) || amount <= 0) return 'Fill in the amount to refund.';
  if (round(amount) > round(Number(order.total))) return `The refund can be at most what the client paid (${Number(order.total).toFixed(2)}).`;
  return null;
}

/** Is this the whole amount the client paid? */
export const isFullRefund = (order: Pick<Order, 'total'>, amount: number) => Math.abs(round(amount) - round(Number(order.total))) < 0.005;

export async function refundOrder(
  orderId: string,
  amount: number,
  restock: RestockLine[] = [],
): Promise<{ ok: boolean; error: string | null; creditNote: string | null; emailed: boolean; restocked: number; restockError: string | null }> {
  const db = getServiceDb();
  const order = (await loadOrder(orderId)) as (Order & { order_items: OrderItem[]; stripe_payment_intent: string | null }) | null;
  if (!order) return { ok: false, error: 'Order not found.', creditNote: null, emailed: false, restocked: 0, restockError: null };
  amount = round(amount);
  const problem = refundProblem(order, amount);
  if (problem) return { ok: false, error: problem, creditNote: null, emailed: false, restocked: 0, restockError: null };
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: 'Stripe is not connected on this site.', creditNote: null, emailed: false, restocked: 0, restockError: null };

  // Claim the refund so a double click never refunds twice.
  const { data: claimed } = await db
    .from('orders')
    .update({ refund_started_at: new Date().toISOString() })
    .eq('id', orderId)
    .is('refunded_at', null)
    .is('refund_started_at', null)
    .select('id');
  if (!claimed?.length) return { ok: false, error: 'A refund for this order is already under way. Reload the page.', creditNote: null, emailed: false, restocked: 0, restockError: null };

  let refundId: string;
  try {
    const refund = await stripe.refunds.create(
      { payment_intent: order.stripe_payment_intent!, amount: toCents(amount), metadata: { order_number: String(order.number) } },
      { idempotencyKey: `refund-${orderId}` },
    );
    if (refund.status === 'failed' || refund.status === 'canceled') throw new Error(`Stripe says the refund ${refund.status === 'failed' ? 'failed' : 'was cancelled'}.`);
    refundId = refund.id;
  } catch (e) {
    await db.from('orders').update({ refund_started_at: null }).eq('id', orderId);
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`Refund for order ${orderId}:`, msg);
    return { ok: false, error: `Stripe did not make the refund: ${msg}`, creditNote: null, emailed: false, restocked: 0, restockError: null };
  }

  await db
    .from('orders')
    .update({
      refunded_amount: amount,
      refunded_at: new Date().toISOString(),
      stripe_refund_id: refundId,
      ...(isFullRefund(order, amount) ? { status: 'refunded' } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', orderId);

  const back = await restockOrder(orderId, restock, order.order_items);
  const credit = await issueCreditNote(orderId);
  const emailed = credit.number ? await sendCreditNoteEmail(orderId) : false;
  return { ok: true, error: credit.error, creditNote: credit.number, emailed, restocked: back.restocked, restockError: back.error };
}

/** Can the pieces of this order go back in stock? Only once it was refunded. */
export function restockProblem(order: Pick<Order, 'status' | 'refunded_at'>): string | null {
  return order.refunded_at || order.status === 'refunded' ? null : 'Pieces go back in stock only after a refund.';
}

/**
 * Puts the chosen pieces back (stock, or the made-to-order count for a piece
 * that was not made yet). Each line goes back at most once, in one database
 * call. Never throws.
 */
export async function restockOrder(orderId: string, chosen: RestockLine[], items?: OrderItem[]): Promise<{ restocked: number; error: string | null }> {
  if (!items) {
    const order = await loadOrder(orderId);
    if (!order) return { restocked: 0, error: 'Order not found.' };
    const problem = restockProblem(order);
    if (problem) return { restocked: 0, error: problem };
    items = order.order_items;
  }
  const byId = Object.fromEntries((chosen ?? []).filter((c) => c?.item).map((c) => [c.item, c]));
  const lines = restockLines(items, byId);
  if (!lines.length) return { restocked: 0, error: null };
  const { data, error } = await getServiceDb().rpc('restock_order', { p_order: orderId, p_lines: lines });
  if (error) {
    console.error(`Restock for order ${orderId}:`, error.message);
    const missing = /restock_order|restocked/.test(error.message) && /does not exist|could not find|schema cache/i.test(error.message);
    return { restocked: 0, error: missing ? 'Run migration 0027_restock.sql in Supabase first.' : error.message };
  }
  return { restocked: Number(data ?? 0), error: null };
}

/**
 * Makes the credit note in onFact for a refunded order (once) and stores its
 * number. Never throws; a failure is stored on the order (credit_note_error).
 */
export async function issueCreditNote(orderId: string, retry = false): Promise<{ number: string | null; error: string | null }> {
  const db = getServiceDb();
  const fail = async (error: string) => {
    await db.from('orders').update({ credit_note_error: error }).eq('id', orderId);
    console.error(`Credit note for order ${orderId}: ${error}`);
    return { number: null, error };
  };
  const order = await loadOrder(orderId);
  if (!order) return { number: null, error: 'Order not found.' };
  if (order.credit_note_number) return { number: order.credit_note_number, error: null };
  if (!order.refunded_at) return { number: null, error: 'This order has not been refunded.' };
  if (!order.invoice_number) return fail('The order has no invoice yet, so there is nothing to credit. Make the invoice first, then the credit note.');
  if (!onfactConfigured()) return fail('onFact is not connected: ONFACT_API_KEY and ONFACT_COMPANY_UUID are missing in Vercel.');

  // onFact made it but the number was not read yet: read it again.
  if (order.onfact_creditnote_id) {
    try {
      const { number } = await readOnfactCreditNote(Number(order.onfact_creditnote_id));
      if (!number) return fail(`onFact credit note ${order.onfact_creditnote_id} has no number yet.`);
      await db.from('orders').update({ credit_note_number: number, credit_note_date: new Date().toISOString(), credit_note_error: null }).eq('id', orderId);
      return { number, error: null };
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
  }

  const stale = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  let claim = db.from('orders').update({ credit_note_started_at: new Date().toISOString(), credit_note_error: null }).eq('id', orderId).is('credit_note_number', null).is('onfact_creditnote_id', null);
  claim = retry ? claim.or(`credit_note_started_at.is.null,credit_note_error.not.is.null,credit_note_started_at.lt.${stale}`) : claim.is('credit_note_started_at', null);
  const { data: claimed } = await claim.select('id');
  if (!claimed?.length) return { number: null, error: order.credit_note_error ?? 'The credit note is already being made in onFact.' };

  const { t } = await translatorFor('en');
  const body = onfactCreditNote(order, order.order_items, {
    shipping: t('cart.shipping'),
    giftWrap: t('invoice.gift_wrap'),
    partial: `${t('invoice.refund_line')} (${order.invoice_number})`,
  }, Number(order.refunded_amount));
  let made: { id: number; number: string | null; total: number | null };
  try {
    made = await createOnfactCreditNote(body);
  } catch (e) {
    if (e instanceof OnfactRefused) return fail(e.message);
    return fail(`No answer from onFact (${e instanceof Error ? e.message : String(e)}). Check in onFact whether a credit note for website order ${order.number} exists before trying again.`);
  }
  await db
    .from('orders')
    .update({
      onfact_creditnote_id: made.id,
      credit_note_number: made.number,
      credit_note_date: new Date().toISOString(),
      credit_note_error: made.number ? null : `onFact credit note ${made.id} has no number yet.`,
    })
    .eq('id', orderId);
  return { number: made.number, error: made.number ? null : `onFact credit note ${made.id} has no number yet.` };
}

/** The credit note PDF, on the website's own design. */
export async function renderCreditNote(order: Order & { order_items: OrderItem[] }) {
  const [{ t, locale }, settings] = await Promise.all([translatorFor(order.locale), getSettings()]);
  return invoicePdf(order, order.order_items, settings, t, locale, undefined, {
    number: order.credit_note_number ?? '-',
    date: order.credit_note_date ?? order.refunded_at ?? new Date().toISOString(),
    amount: Number(order.refunded_amount ?? order.total),
  });
}

/** Emails the client that the money is on its way back, with the credit note. */
export async function sendCreditNoteEmail(orderId: string) {
  const order = await loadOrder(orderId);
  if (!order?.credit_note_number) return false;
  const [{ t, locale }, settings] = await Promise.all([translatorFor(order.locale), getSettings()]);
  const pdf = await renderCreditNote(order);
  return sendEmail({
    to: order.email,
    ...refundMail(order, t, locale),
    replyTo: settings.email,
    attachments: [{ filename: `credit-note-${order.credit_note_number}.pdf`, content: pdf }],
  });
}
