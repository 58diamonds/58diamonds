import { NextResponse } from 'next/server';
import { refundOrder } from '@/lib/refunds';
import type { RestockLine } from '@/lib/restock-lines';
import { requireManager } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/**
 * Admin > Orders > Refund: refunds the amount through Stripe, makes the
 * credit note in onFact and emails it to the client. `restock` lists the
 * pieces that go back in stock.
 */
export async function POST(req: Request) {
  if (!(await requireManager(req))) return NextResponse.json({ error: 'Not authorised.' }, { status: 401 });
  const { orderId, amount, restock } = (await req.json().catch(() => ({}))) as { orderId?: string; amount?: number; restock?: RestockLine[] };
  if (!orderId) return NextResponse.json({ error: 'No order.' }, { status: 400 });
  return NextResponse.json(await refundOrder(orderId, Number(amount), Array.isArray(restock) ? restock : []));
}
