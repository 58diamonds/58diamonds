import 'server-only';
import { getSettings } from './data';
import { sendEmail } from './email';
import { invoiceMail } from './emails';
import { invoicePdf } from './invoice';
import { type ManualInvoice, type ManualInvoiceInput, checkManualInvoice, manualOnfactInvoice, rateOf, totalsOf } from './manual-invoices';
import { OnfactRefused, createOnfactInvoice, onfactConfigured, readOnfactInvoice, totalMismatch } from './onfact';
import { translatorFor } from './orders';
import { getServiceDb } from './supabase';
import type { Order, OrderItem } from './types';

/** Non-web invoices on the server: saved, numbered by onFact, printed and emailed. */

const asInvoice = (row: Record<string, unknown>): ManualInvoice =>
  ({ ...row, total: Number(row.total), tax: Number(row.tax), vat_rate: Number(row.vat_rate) }) as unknown as ManualInvoice;

export async function loadManualInvoice(id: string): Promise<ManualInvoice | null> {
  const { data } = await getServiceDb().from('manual_invoices').select('*').eq('id', id).maybeSingle();
  return data ? asInvoice(data) : null;
}

/** Saves the form, then gets the number from onFact. Returns the saved invoice, or what is wrong with the form. */
export async function createManualInvoice(input: ManualInvoiceInput, userId: string | null): Promise<{ invoice?: ManualInvoice; error?: string }> {
  const problem = checkManualInvoice(input);
  if (problem) return { error: problem };
  const { total, tax } = totalsOf(input);
  const clean = (s?: string) => (s?.trim() ? s.trim() : null);
  const { data, error } = await getServiceDb()
    .from('manual_invoices')
    .insert({
      locale: input.locale,
      ...(input.issue_date ? { issue_date: input.issue_date } : {}),
      name: input.name.trim(),
      email: clean(input.email),
      address: input.address ?? {},
      buyer_vat: clean(input.buyer_vat),
      vat_scheme: input.vat_scheme,
      vat_rate: rateOf(input),
      lines: input.lines.map((l) => ({ title: l.title.trim(), ...(l.detail?.trim() ? { detail: l.detail.trim() } : {}), quantity: Number(l.quantity), unit_price: Number(l.unit_price) })),
      total,
      tax,
      note: clean(input.note),
      created_by: userId,
    })
    .select('id')
    .single();
  if (error || !data) return { error: error?.message ?? 'Could not save.' };
  await numberManualInvoice(data.id);
  return { invoice: (await loadManualInvoice(data.id)) ?? undefined };
}

/**
 * Gets the number from onFact for a saved invoice (once). Same safety as the
 * web orders (issueInvoice in lib/orders.ts): the row is claimed first, and
 * after "no answer" the admin checks onFact before trying again.
 */
export async function numberManualInvoice(id: string, retry = false): Promise<{ number: string | null; error: string | null }> {
  const db = getServiceDb();
  const fail = async (error: string) => {
    await db.from('manual_invoices').update({ onfact_error: error }).eq('id', id);
    console.error(`Non-web invoice ${id}: ${error}`);
    return { number: null, error };
  };
  const inv = await loadManualInvoice(id);
  if (!inv) return { number: null, error: 'Invoice not found.' };
  if (inv.invoice_number) return { number: inv.invoice_number, error: null };
  if (!onfactConfigured()) return fail('onFact is not connected (ONFACT_API_KEY and ONFACT_COMPANY_UUID in Vercel).');

  if (inv.onfact_invoice_id) {
    try {
      const { number } = await readOnfactInvoice(Number(inv.onfact_invoice_id));
      if (!number) return fail(`onFact invoice ${inv.onfact_invoice_id} has no number yet.`);
      await db.from('manual_invoices').update({ invoice_number: number, onfact_error: null }).eq('id', id);
      return { number, error: null };
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
  }

  const stale = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  let claim = db
    .from('manual_invoices')
    .update({ onfact_started_at: new Date().toISOString(), onfact_error: null })
    .eq('id', id)
    .is('invoice_number', null)
    .is('onfact_invoice_id', null);
  claim = retry ? claim.or(`onfact_started_at.is.null,onfact_error.not.is.null,onfact_started_at.lt.${stale}`) : claim.is('onfact_started_at', null);
  const { data: claimed } = await claim.select('id');
  if (!claimed?.length) return { number: null, error: inv.onfact_error ?? 'Already being made in onFact.' };

  let made: { id: number; number: string | null; total: number | null };
  try {
    made = await createOnfactInvoice(manualOnfactInvoice(inv));
  } catch (e) {
    if (e instanceof OnfactRefused) return fail(e.message);
    return fail(`No answer from onFact (${e instanceof Error ? e.message : String(e)}). Check in onFact whether this invoice for ${inv.name} exists before trying again.`);
  }
  const warning = made.number ? totalMismatch(made.total, inv.total, 'EUR') : `onFact invoice ${made.id} has no number yet.`;
  await db.from('manual_invoices').update({ onfact_invoice_id: made.id, invoice_number: made.number, onfact_error: warning }).eq('id', id);
  return { number: made.number, error: warning };
}

/** A non-web invoice in the shape of a website order, for the PDF (lib/invoice.ts). */
export function manualAsOrder(inv: ManualInvoice): { order: Order; items: OrderItem[] } {
  const order = {
    id: inv.id,
    number: 0,
    customer_id: null,
    email: inv.email ?? '',
    name: inv.name,
    phone: null,
    shipping_address: inv.address ?? {},
    billing_address: inv.address ?? {},
    buyer_vat: inv.buyer_vat ?? null,
    locale: inv.locale,
    status: 'paid',
    currency: 'EUR',
    subtotal: inv.total,
    shipping: 0,
    tax: inv.tax,
    total: inv.total,
    vat_rate: rateOf(inv),
    vat_country: inv.vat_scheme === 'belgium' ? 'BE' : inv.address?.country ?? null,
    vat_scheme: inv.vat_scheme,
    payment_method: null,
    paid_at: null,
    carrier: null,
    tracking_number: null,
    tracking_url: null,
    shipped_at: null,
    delivered_at: null,
    gift_wrap: false,
    gift_message: null,
    note: null,
    invoice_number: inv.invoice_number,
    invoiced_at: `${inv.issue_date}T12:00:00Z`,
    created_at: inv.created_at,
  } satisfies Order;
  const items: OrderItem[] = inv.lines.map((l, i) => ({
    id: String(i),
    order_id: inv.id,
    piece_id: null,
    variant_id: null,
    title: l.title,
    variant: l.detail ?? null,
    image_url: null,
    unit_price: Number(l.unit_price),
    quantity: Number(l.quantity),
  }));
  return { order, items };
}

/** The invoice drawn with the same design as the website's (lib/invoice.ts). */
export async function manualInvoicePdf(inv: ManualInvoice): Promise<Uint8Array> {
  const [{ t, locale }, settings] = await Promise.all([translatorFor(inv.locale), getSettings()]);
  const { order, items } = manualAsOrder(inv);
  return invoicePdf(order, items, settings, t, locale, { note: inv.note });
}

export async function emailManualInvoice(id: string): Promise<{ sent: boolean; error?: string }> {
  const inv = await loadManualInvoice(id);
  if (!inv?.invoice_number) return { sent: false, error: 'The invoice has no number yet.' };
  if (!inv.email) return { sent: false, error: 'No email address on this invoice.' };
  const [{ t }, settings, pdf] = await Promise.all([translatorFor(inv.locale), getSettings(), manualInvoicePdf(inv)]);
  const mail = invoiceMail(inv.invoice_number, t, 'email.invoice_manual_subject');
  const sent = await sendEmail({
    to: inv.email,
    ...mail,
    replyTo: settings.email,
    attachments: [{ filename: `invoice-${inv.invoice_number}.pdf`, content: pdf }],
  });
  if (sent) await getServiceDb().from('manual_invoices').update({ emailed_at: new Date().toISOString() }).eq('id', id);
  return { sent, ...(sent ? {} : { error: 'The email could not be sent; check the email settings.' }) };
}
