import { NextResponse } from 'next/server';
import { issueInvoice, sendInvoiceEmail } from '@/lib/orders';
import { requireManager } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/**
 * Admin > Orders: try again to make the invoice in onFact for a paid order
 * that has no invoice number, then email it to the client.
 */
export async function POST(req: Request) {
  if (!(await requireManager(req))) return NextResponse.json({ error: 'Not authorised.' }, { status: 401 });
  const { orderId } = (await req.json().catch(() => ({}))) as { orderId?: string };
  if (!orderId) return NextResponse.json({ error: 'No order.' }, { status: 400 });
  const result = await issueInvoice(orderId, true);
  const emailed = result.number ? await sendInvoiceEmail(orderId) : false;
  return NextResponse.json({ ...result, emailed });
}
