import { NextResponse } from 'next/server';
import { loadManualInvoice, manualInvoicePdf } from '@/lib/manual-invoices-server';
import { requireManager } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/** The PDF of a non-web invoice, for owners and admins. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireManager(req))) return NextResponse.json({ error: 'Not authorised.' }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const inv = await loadManualInvoice(id);
  if (!inv?.invoice_number) return NextResponse.json({ error: 'No invoice number yet.' }, { status: 404 });
  const pdf = await manualInvoicePdf(inv);
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="invoice-${inv.invoice_number}.pdf"`,
      'cache-control': 'private, no-store',
    },
  });
}
