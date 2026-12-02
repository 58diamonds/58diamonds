import 'server-only';
import { getSettings } from './data';
import { sendEmail } from './email';
import { creditNoteMail } from './emails';
import { invoicePdf } from './invoice';
import { type ManualCreditNote, type ManualCreditNoteInput, checkManualCreditNote, creditLines, manualOnfactCreditNote } from './manual-credit-notes';
import { loadManualInvoice, manualAsOrder } from './manual-invoices-server';
import { OnfactRefused, createOnfactCreditNote, onfactConfigured, readOnfactCreditNote } from './onfact';
import { translatorFor } from './orders';
import { getServiceDb } from './supabase';
import type { OrderItem } from './types';

/** Non-web credit notes on the server: saved, numbered by onFact, printed and emailed. */

const asNote = (row: Record<string, unknown>): ManualCreditNote =>
  ({ ...row, total: Number(row.total), tax: Number(row.tax) }) as unknown as ManualCreditNote;

export async function loadManualCreditNote(id: string): Promise<ManualCreditNote | null> {
  const { data } = await getServiceDb().from('manual_credit_notes').select('*').eq('id', id).maybeSingle();
  return data ? asNote(data) : null;
}

async function notesFor(invoiceId: string): Promise<ManualCreditNote[]> {
  const { data } = await getServiceDb().from('manual_credit_notes').select('*').eq('manual_invoice_id', invoiceId);
  return (data ?? []).map(asNote);
}

/** Saves the credit note, then gets the number from onFact. */
export async function createManualCreditNote(input: ManualCreditNoteInput, userId: string | null): Promise<{ note?: ManualCreditNote; error?: string }> {
  if (!input?.invoice_id || !/^[0-9a-f-]{36}$/i.test(input.invoice_id)) return { error: 'Choose the invoice to credit.' };
  const [inv, earlier] = await Promise.all([loadManualInvoice(input.invoice_id), notesFor(input.invoice_id)]);
  const problem = checkManualCreditNote(input, inv, earlier);
  if (problem || !inv) return { error: problem ?? 'Invoice not found.' };
  const { t } = await translatorFor(inv.locale);
  const { lines, total, tax } = creditLines(input, inv, t('invoice.refund_line'));
  const { data, error } = await getServiceDb()
    .from('manual_credit_notes')
    .insert({
      manual_invoice_id: inv.id,
      ...(input.issue_date ? { issue_date: input.issue_date } : {}),
      full_credit: Boolean(input.full),
      lines,
      total,
      tax,
      note: input.note?.trim() ? input.note.trim() : null,
      created_by: userId,
    })
    .select('id')
    .single();
  if (error || !data) return { error: error?.message ?? 'Could not save.' };
  await numberManualCreditNote(data.id);
  return { note: (await loadManualCreditNote(data.id)) ?? undefined };
}

/**
 * Gets the number from onFact for a saved credit note (once). Same safety as
 * the invoices (numberManualInvoice): the row is claimed first, and after "no
 * answer" the admin checks onFact before trying again.
 */
export async function numberManualCreditNote(id: string, retry = false): Promise<{ number: string | null; error: string | null }> {
  const db = getServiceDb();
  const fail = async (error: string) => {
    await db.from('manual_credit_notes').update({ onfact_error: error }).eq('id', id);
    console.error(`Non-web credit note ${id}: ${error}`);
    return { number: null, error };
  };
  const cn = await loadManualCreditNote(id);
  if (!cn) return { number: null, error: 'Credit note not found.' };
  if (cn.credit_note_number) return { number: cn.credit_note_number, error: null };
  const inv = await loadManualInvoice(cn.manual_invoice_id);
  if (!inv?.invoice_number) return fail('The invoice has no number yet.');
  if (!onfactConfigured()) return fail('onFact is not connected (ONFACT_API_KEY and ONFACT_COMPANY_UUID in Vercel).');

  if (cn.onfact_creditnote_id) {
    try {
      const { number } = await readOnfactCreditNote(Number(cn.onfact_creditnote_id));
      if (!number) return fail(`onFact credit note ${cn.onfact_creditnote_id} has no number yet.`);
      await db.from('manual_credit_notes').update({ credit_note_number: number, onfact_error: null }).eq('id', id);
      return { number, error: null };
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
  }

  const stale = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  let claim = db
    .from('manual_credit_notes')
    .update({ onfact_started_at: new Date().toISOString(), onfact_error: null })
    .eq('id', id)
    .is('credit_note_number', null)
    .is('onfact_creditnote_id', null);
  claim = retry ? claim.or(`onfact_started_at.is.null,onfact_error.not.is.null,onfact_started_at.lt.${stale}`) : claim.is('onfact_started_at', null);
  const { data: claimed } = await claim.select('id');
  if (!claimed?.length) return { number: null, error: cn.onfact_error ?? 'Already being made in onFact.' };

  let made: { id: number; number: string | null; total: number | null };
  try {
    made = await createOnfactCreditNote(manualOnfactCreditNote(cn, inv));
  } catch (e) {
    if (e instanceof OnfactRefused) return fail(e.message);
    return fail(`No answer from onFact (${e instanceof Error ? e.message : String(e)}). Check in onFact whether this credit note for ${inv.name} (invoice ${inv.invoice_number}) exists before trying again.`);
  }
  const warning = !made.number
    ? `onFact credit note ${made.id} has no number yet.`
    : made.total != null && Math.abs(Math.abs(made.total) - cn.total) >= 0.005
      ? `onFact's credit note total (${Math.abs(made.total).toFixed(2)} EUR) differs from this one (${cn.total.toFixed(2)} EUR). Correct it in onFact.`
      : null;
  await db.from('manual_credit_notes').update({ onfact_creditnote_id: made.id, credit_note_number: made.number, onfact_error: warning }).eq('id', id);
  return { number: made.number, error: warning };
}

/** The credit note, on the same design as the invoices (lib/invoice.ts). */
export async function manualCreditNotePdf(cn: ManualCreditNote): Promise<Uint8Array> {
  const inv = await loadManualInvoice(cn.manual_invoice_id);
  if (!inv) throw new Error('Invoice not found.');
  const [{ t, locale }, settings] = await Promise.all([translatorFor(inv.locale), getSettings()]);
  const { order } = manualAsOrder(inv);
  const items: OrderItem[] = cn.lines.map((l, i) => ({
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
  return invoicePdf({ ...order, subtotal: cn.total, total: cn.total, tax: cn.tax }, items, settings, t, locale, { note: cn.note }, {
    number: cn.credit_note_number ?? '-',
    date: `${cn.issue_date}T12:00:00Z`,
    amount: cn.total,
  });
}

export async function emailManualCreditNote(id: string): Promise<{ sent: boolean; error?: string }> {
  const cn = await loadManualCreditNote(id);
  if (!cn?.credit_note_number) return { sent: false, error: 'The credit note has no number yet.' };
  const inv = await loadManualInvoice(cn.manual_invoice_id);
  if (!inv?.email) return { sent: false, error: 'No email address on the invoice.' };
  const [{ t }, settings, pdf] = await Promise.all([translatorFor(inv.locale), getSettings(), manualCreditNotePdf(cn)]);
  const sent = await sendEmail({
    to: inv.email,
    ...creditNoteMail(cn.credit_note_number, inv.invoice_number ?? '', t),
    replyTo: settings.email,
    attachments: [{ filename: `credit-note-${cn.credit_note_number}.pdf`, content: pdf }],
  });
  if (sent) await getServiceDb().from('manual_credit_notes').update({ emailed_at: new Date().toISOString() }).eq('id', id);
  return { sent, ...(sent ? {} : { error: 'The email could not be sent; check the email settings.' }) };
}
