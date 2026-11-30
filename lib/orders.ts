import 'server-only';
import type Stripe from 'stripe';
import { getPage, getSettings, getTexts } from './data';
import { adminAddress, sendEmail } from './email';
import { adminNewOrder, invoiceMail, orderConfirmation, orderShipped } from './emails';
import { fill, isLocale, tr, type Locale } from './i18n';
import { invoicePdf, withdrawalPdf } from './invoice';
import { OnfactRefused, createOnfactInvoice, markOnfactPaid, onfactConfigured, onfactInvoice, readOnfactInvoice, totalMismatch } from './onfact';
import { pageVars } from './site';
import { getStripe } from './stripe';
import { getServiceDb } from './supabase';
import { makeT } from './t';
import { HOME_COUNTRY, vatForSale } from './vat';
import { vatIncluded } from './shop';
import type { Address, Order, OrderItem } from './types';

/** Page markdown as plain lines: links keep their words, no bold or heading marks. */
const plainText = (md: string) => md.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '').replace(/^#+\s*/gm, '').trim();

/** Order work done on the server with full rights: after payment, on shipping, for invoices. */

export async function loadOrder(id: string): Promise<(Order & { order_items: OrderItem[] }) | null> {
  const { data } = await getServiceDb().from('orders').select('*, order_items(*)').eq('id', id).maybeSingle();
  if (!data) return null;
  const o = data as Order & { order_items: OrderItem[] };
  const num = (n: unknown) => Number(n);
  return {
    ...o,
    subtotal: num(o.subtotal),
    shipping: num(o.shipping),
    tax: num(o.tax),
    total: num(o.total),
    vat_rate: o.vat_rate == null ? null : num(o.vat_rate),
    order_items: o.order_items.map((i) => ({ ...i, unit_price: num(i.unit_price) })),
  };
}

export async function translatorFor(locale: string) {
  const l: Locale = isLocale(locale) ? locale : 'en';
  return { locale: l, t: makeT(await getTexts(), l) };
}

export async function renderInvoice(order: Order & { order_items: OrderItem[] }) {
  const [{ t, locale }, settings] = await Promise.all([translatorFor(order.locale), getSettings()]);
  return invoicePdf(order, order.order_items, settings, t, locale);
}

function addressFrom(a: Stripe.Address | null | undefined): Address {
  if (!a) return {};
  return {
    line1: a.line1 ?? undefined,
    line2: a.line2 ?? undefined,
    postal_code: a.postal_code ?? undefined,
    city: a.city ?? undefined,
    country: a.country ?? undefined,
  };
}

/**
 * A Checkout Session was paid: store who and where, mark the order paid
 * (stock and invoice number, once), then send the emails. Safe to run twice.
 */
export async function completePaidSession(session: Stripe.Checkout.Session, paymentMethod: string | null) {
  const orderId = session.metadata?.order_id || session.client_reference_id;
  if (!orderId) throw new Error(`Session ${session.id} has no order.`);
  const db = getServiceDb();
  const shipping = session.collected_information?.shipping_details;
  const details = session.customer_details;
  // Picked up in Antwerp: no delivery address, and the sale happens in Belgium.
  const pickup = session.metadata?.delivery === 'pickup';
  const address = pickup ? {} : addressFrom(shipping?.address ?? details?.address);
  const vat = await vatForOrder(orderId, pickup ? HOME_COUNTRY : address.country);
  await db
    .from('orders')
    .update({
      email: details?.email ?? undefined,
      name: shipping?.name || details?.name || undefined,
      phone: details?.phone ?? undefined,
      shipping_address: address,
      billing_address: addressFrom(details?.address),
      buyer_vat: details?.tax_ids?.[0]?.value ?? null,
      ...vat,
      updated_at: new Date().toISOString(),
    })
    .eq('id', orderId)
    .eq('status', 'pending');

  const { data, error } = await db.rpc('mark_order_paid', {
    p_order: orderId,
    p_payment_intent: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null,
    p_method: paymentMethod,
  });
  if (error) throw new Error(error.message);
  const result = (Array.isArray(data) ? data[0] : data) as { already_paid: boolean; oversold: boolean };
  if (result.already_paid) return;

  const invoice = await issueInvoice(orderId);
  const order = await loadOrder(orderId);
  if (!order) return;
  // The number is given on payment: show it on the payment in Stripe too.
  const intent = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
  if (intent) await getStripe()?.paymentIntents.update(intent, { metadata: { order_number: String(order.number), ...(order.invoice_number ? { invoice_number: order.invoice_number } : {}) } }).catch(() => null);
  const [{ t, locale }, settings, form] = await Promise.all([translatorFor(order.locale), getSettings(), getPage('withdrawal')]);
  // No invoice number from onFact (yet): the confirmation goes without the invoice, which follows once it is made.
  const pdf = order.invoice_number ? await invoicePdf(order, order.order_items, settings, t, locale) : null;
  const vars = pageVars(settings);
  const mail = orderConfirmation(order, order.order_items, t, locale, { email: vars.email });
  const formText = form ? plainText(fill(tr(form.body, locale), vars)) : '';
  const formPdf = formText ? await withdrawalPdf(tr(form!.title, locale), formText, settings, t) : null;
  await sendEmail({
    to: order.email,
    ...mail,
    replyTo: settings.email,
    attachments: [
      ...(pdf ? [{ filename: `invoice-${order.invoice_number}.pdf`, content: pdf }] : []),
      ...(formPdf ? [{ filename: `${t('email.form_file')}.pdf`, content: formPdf }] : []),
    ],
  });
  const admin = adminAddress(settings.email);
  if (admin) await sendEmail({ to: admin, ...adminNewOrder(order, order.order_items, result.oversold, invoice.error) });
}

/**
 * Gets the invoice number for a paid order from onFact: creates the invoice
 * there (once) and stores the number it gave. Never throws; a failure is
 * stored on the order (onfact_error) and shown in Admin > Orders.
 *
 * `retry` (the admin button) may try again after a failure. If onFact did not
 * answer at all, the invoice may or may not exist there, so the admin is
 * asked to check onFact before trying again.
 */
export async function issueInvoice(orderId: string, retry = false): Promise<{ number: string | null; error: string | null }> {
  const db = getServiceDb();
  const fail = async (error: string) => {
    await db.from('orders').update({ onfact_error: error }).eq('id', orderId);
    console.error(`Invoice for order ${orderId}: ${error}`);
    return { number: null, error };
  };
  const { data: current } = await db
    .from('orders')
    .select('invoice_number, onfact_invoice_id, onfact_started_at, onfact_error, paid_at')
    .eq('id', orderId)
    .maybeSingle();
  if (!current?.paid_at) return { number: null, error: 'The order is not paid.' };
  if (current.invoice_number) return { number: current.invoice_number, error: null };
  if (!onfactConfigured()) return fail('onFact is not connected (ONFACT_API_KEY and ONFACT_COMPANY_UUID in Vercel).');

  // Made in onFact already, but the number was not read back: read it now.
  if (current.onfact_invoice_id) {
    try {
      const { number } = await readOnfactInvoice(Number(current.onfact_invoice_id));
      if (!number) return fail(`onFact invoice ${current.onfact_invoice_id} has no number yet.`);
      await db.from('orders').update({ invoice_number: number, invoiced_at: new Date().toISOString(), onfact_error: null }).eq('id', orderId);
      return { number, error: null };
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
  }

  // Claim the order so a second webhook or a double click never creates a second invoice.
  const stale = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  let claim = db
    .from('orders')
    .update({ onfact_started_at: new Date().toISOString(), onfact_error: null })
    .eq('id', orderId)
    .is('invoice_number', null)
    .is('onfact_invoice_id', null);
  claim = retry
    ? claim.or(`onfact_started_at.is.null,onfact_error.not.is.null,onfact_started_at.lt.${stale}`)
    : claim.is('onfact_started_at', null);
  const { data: claimed } = await claim.select('id');
  if (!claimed?.length) return { number: null, error: current.onfact_error ?? 'Already being made in onFact.' };

  const order = await loadOrder(orderId);
  if (!order) return fail('Order not found.');
  const { t } = await translatorFor('en');
  const body = onfactInvoice({ ...order, invoiced_at: new Date().toISOString() }, order.order_items, {
    shipping: t('cart.shipping'),
    giftWrap: t('invoice.gift_wrap'),
  });
  let made: { id: number; number: string | null; total: number | null };
  try {
    made = await createOnfactInvoice(body);
  } catch (e) {
    if (e instanceof OnfactRefused) return fail(e.message);
    return fail(`No answer from onFact (${e instanceof Error ? e.message : String(e)}). Check in onFact whether an invoice for website order ${order.number} exists before trying again.`);
  }
  await db
    .from('orders')
    .update({
      onfact_invoice_id: made.id,
      invoice_number: made.number,
      invoiced_at: new Date().toISOString(),
      // With a number, a note here is only a warning: the invoice exists and is sent.
      onfact_error: made.number ? totalMismatch(made.total, order.total, order.currency) : `onFact invoice ${made.id} has no number yet.`,
    })
    .eq('id', orderId);
  await markOnfactPaid(made.id, order.total, order.currency, order.paid_at ?? new Date().toISOString()).catch((e) =>
    console.error(`onFact payment for order ${orderId}:`, e),
  );
  const warning = totalMismatch(made.total, order.total, order.currency);
  if (warning) console.error(`Order ${orderId}: ${warning}`);
  return { number: made.number, error: made.number ? warning : `onFact invoice ${made.id} has no number yet.` };
}

/** After a retry in admin: email the client the invoice that was missing from the confirmation. */
export async function sendInvoiceEmail(orderId: string) {
  const order = await loadOrder(orderId);
  if (!order?.invoice_number) return false;
  const [{ t, locale }, settings] = await Promise.all([translatorFor(order.locale), getSettings()]);
  const pdf = await invoicePdf(order, order.order_items, settings, t, locale);
  return sendEmail({
    to: order.email,
    ...invoiceMail(order.number, t),
    replyTo: settings.email,
    attachments: [{ filename: `invoice-${order.invoice_number}.pdf`, content: pdf }],
  });
}

/**
 * The VAT a pending order is sold with, from the country it ships to and the
 * year's sales to private buyers in other EU countries (lib/vat.ts).
 */
async function vatForOrder(orderId: string, country: string | undefined) {
  const db = getServiceDb();
  const [{ data: order }, settings] = await Promise.all([
    db.from('orders').select('total, status').eq('id', orderId).maybeSingle(),
    getSettings(),
  ]);
  if (!order || order.status !== 'pending') return {};
  const year = new Date().getUTCFullYear();
  const [soldThisYear, soldLastYear] = await Promise.all([euSalesNet(year), euSalesNet(year - 1)]);
  const gross = Number(order.total);
  const choice = vatForSale({
    country,
    gross,
    soldThisYear,
    soldLastYear,
    ossRegistered: settings.oss_registered,
    homeRate: Number(settings.vat_rate),
    overrides: settings.eu_vat_rates,
  });
  return { vat_rate: choice.rate, vat_country: choice.country, vat_scheme: choice.scheme, tax: vatIncluded(gross, choice.rate) };
}

/** Net sales (VAT out) to private buyers in other EU countries, in one calendar year. */
export async function euSalesNet(year: number): Promise<number> {
  const { data } = await getServiceDb()
    .from('orders')
    .select('total, tax')
    .in('status', ['paid', 'processing', 'shipped', 'delivered'])
    .in('vat_scheme', ['belgium', 'oss'])
    .neq('vat_country', HOME_COUNTRY)
    .gte('paid_at', `${year}-01-01T00:00:00Z`)
    .lt('paid_at', `${year + 1}-01-01T00:00:00Z`);
  return Math.round((data ?? []).reduce((sum, o) => sum + Number(o.total) - Number(o.tax), 0) * 100) / 100;
}

/** The checkout was abandoned or the payment failed: release what it was holding. */
export async function cancelPendingOrder(orderId: string) {
  await getServiceDb()
    .from('orders')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('id', orderId)
    .eq('status', 'pending');
}

export async function sendShippedEmail(orderId: string) {
  const order = await loadOrder(orderId);
  if (!order) return false;
  const [{ t, locale }, settings] = await Promise.all([translatorFor(order.locale), getSettings()]);
  return sendEmail({ to: order.email, ...orderShipped(order, t, locale), replyTo: settings.email });
}

/** What checkouts in progress are holding (last 31 minutes), per variant or piece. */
export async function reservedStock(): Promise<Map<string, number>> {
  const since = new Date(Date.now() - 31 * 60 * 1000).toISOString();
  const { data } = await getServiceDb()
    .from('order_items')
    .select('piece_id, variant_id, quantity, orders!inner(status, created_at)')
    .eq('orders.status', 'pending')
    .gte('orders.created_at', since);
  const out = new Map<string, number>();
  for (const r of (data ?? []) as { piece_id: string | null; variant_id: string | null; quantity: number }[]) {
    const key = r.variant_id ?? r.piece_id;
    if (key) out.set(key, (out.get(key) ?? 0) + r.quantity);
  }
  return out;
}
