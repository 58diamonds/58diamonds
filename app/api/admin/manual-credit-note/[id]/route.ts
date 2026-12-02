import { NextResponse } from 'next/server';
import { loadManualCreditNote, manualCreditNotePdf } from '@/lib/manual-credit-notes-server';
import { requireManager } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/** The PDF of a non-web credit note, for owners and admins. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireManager(req))) return NextResponse.json({ error: 'Not authorised.' }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const cn = await loadManualCreditNote(id);
  if (!cn?.credit_note_number) return NextResponse.json({ error: 'No credit note number yet.' }, { status: 404 });
  const pdf = await manualCreditNotePdf(cn);
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="credit-note-${cn.credit_note_number}.pdf"`,
      'cache-control': 'private, no-store',
    },
  });
}
