import { NextResponse } from 'next/server';
import { issueCreditNote, sendCreditNoteEmail } from '@/lib/refunds';
import { requireManager } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/** Admin > Orders: try again to make the credit note of a refunded order in onFact, then email it. */
export async function POST(req: Request) {
  if (!(await requireManager(req))) return NextResponse.json({ error: 'Not authorised.' }, { status: 401 });
  const { orderId } = (await req.json().catch(() => ({}))) as { orderId?: string };
  if (!orderId) return NextResponse.json({ error: 'No order.' }, { status: 400 });
  const result = await issueCreditNote(orderId, true);
  const emailed = result.number ? await sendCreditNoteEmail(orderId) : false;
  return NextResponse.json({ ...result, emailed });
}
