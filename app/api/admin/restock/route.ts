import { NextResponse } from 'next/server';
import { restockOrder } from '@/lib/refunds';
import type { RestockLine } from '@/lib/restock-lines';
import { requireManager } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/** Admin > Orders: put pieces of an order that was already refunded back in stock. */
export async function POST(req: Request) {
  if (!(await requireManager(req))) return NextResponse.json({ error: 'Not authorised.' }, { status: 401 });
  const { orderId, restock } = (await req.json().catch(() => ({}))) as { orderId?: string; restock?: RestockLine[] };
  if (!orderId) return NextResponse.json({ error: 'No order.' }, { status: 400 });
  return NextResponse.json(await restockOrder(orderId, Array.isArray(restock) ? restock : []));
}
