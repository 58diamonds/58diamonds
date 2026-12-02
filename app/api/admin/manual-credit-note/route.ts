import { NextResponse } from 'next/server';
import type { ManualCreditNoteInput } from '@/lib/manual-credit-notes';
import { createManualCreditNote, emailManualCreditNote, numberManualCreditNote, onfactAll, onfactDetails, onfactOnlyInvoices, previewOnfactInvoice } from '@/lib/manual-credit-notes-server';
import { getRequestUser, requireManager } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/**
 * Admin > Invoices (non-web credit notes), owners and admins only:
 *   { action: 'create', note }  saves it and gets the number from onFact
 *   { action: 'retry', id }     tries onFact again after a failure
 *   { action: 'email', id }     emails the PDF to the client
 *   { action: 'onfact-list' }   invoices made directly in onFact (read only)
 *   { action: 'onfact-all' }    every invoice and credit note in onFact (read only)
 *   { action: 'onfact-read', onfactId }  one of them, as the website reads it
 */
export async function POST(req: Request) {
  if (!(await requireManager(req))) return NextResponse.json({ error: 'Not authorised.' }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { action?: string; id?: string; onfactId?: number; note?: ManualCreditNoteInput };
  if (body.action === 'onfact-list') return NextResponse.json(await onfactOnlyInvoices());
  if (body.action === 'onfact-all') return NextResponse.json(await onfactAll());
  if (body.action === 'onfact-details') {
    const id = Number(body.onfactId);
    const kind = (body as { kind?: string }).kind === 'creditnotes' ? 'creditnotes' : 'invoices';
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'No document.' }, { status: 400 });
    return NextResponse.json(await onfactDetails(kind, id));
  }
  if (body.action === 'onfact-read') {
    const id = Number(body.onfactId);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'No invoice.' }, { status: 400 });
    return NextResponse.json(await previewOnfactInvoice(id));
  }
  if (body.action === 'create' && body.note) {
    const user = await getRequestUser(req);
    const res = await createManualCreditNote(body.note, user?.id ?? null);
    if (res.error) return NextResponse.json({ error: res.error }, { status: 400 });
    return NextResponse.json({ id: res.note?.id, number: res.note?.credit_note_number ?? null, onfactError: res.note?.onfact_error ?? null });
  }
  if (!body.id || !/^[0-9a-f-]{36}$/i.test(body.id)) return NextResponse.json({ error: 'No credit note.' }, { status: 400 });
  if (body.action === 'retry') return NextResponse.json(await numberManualCreditNote(body.id, true));
  if (body.action === 'email') return NextResponse.json(await emailManualCreditNote(body.id));
  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
}
