import { NextResponse } from 'next/server';
import type { ManualInvoiceInput } from '@/lib/manual-invoices';
import { createManualInvoice, emailManualInvoice, numberManualInvoice } from '@/lib/manual-invoices-server';
import { getRequestUser, requireManager } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/**
 * Admin > Invoices (non-web invoices), owners and admins only:
 *   { action: 'create', invoice }  saves it and gets the number from onFact
 *   { action: 'retry', id }        tries onFact again after a failure
 *   { action: 'email', id }        emails the PDF to the client
 */
export async function POST(req: Request) {
  if (!(await requireManager(req))) return NextResponse.json({ error: 'Not authorised.' }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { action?: string; id?: string; invoice?: ManualInvoiceInput };
  if (body.action === 'create' && body.invoice) {
    const user = await getRequestUser(req);
    const res = await createManualInvoice(body.invoice, user?.id ?? null);
    if (res.error) return NextResponse.json({ error: res.error }, { status: 400 });
    return NextResponse.json({ id: res.invoice?.id, number: res.invoice?.invoice_number ?? null, onfactError: res.invoice?.onfact_error ?? null });
  }
  if (!body.id || !/^[0-9a-f-]{36}$/i.test(body.id)) return NextResponse.json({ error: 'No invoice.' }, { status: 400 });
  if (body.action === 'retry') return NextResponse.json(await numberManualInvoice(body.id, true));
  if (body.action === 'email') return NextResponse.json(await emailManualInvoice(body.id));
  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
}
