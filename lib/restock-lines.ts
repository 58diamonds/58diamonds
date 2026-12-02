import type { OrderItem } from './types';

/**
 * Restock after a refund, as chosen in Admin > Orders. Per order line: how
 * many pieces go back, and for a made-to-order line whether it was not made
 * yet (then its place goes back to "Still sell when out of stock" instead of
 * real stock, since no piece exists).
 */
export interface RestockLine {
  item: string;
  quantity: number;
  not_made?: boolean;
}

type Line = Pick<OrderItem, 'id' | 'quantity' | 'made_to_order'> & { restocked?: number | null };

/** How many of this line can still go back. */
export const restockable = (i: Line) => Math.max(0, i.quantity - Number(i.restocked ?? 0));

/**
 * What the Refund box starts with. A whole refund puts every piece sold from
 * stock back (Sacha: from stock, back to stock). A partial refund may be a
 * gesture with nothing returned, so nothing is ticked and the admin ticks
 * what came back. A made-to-order line is never ticked by itself: it goes back
 * only when the admin ticks "Not made yet".
 */
export function defaultRestock(items: Line[], fullRefund: boolean): Record<string, RestockLine> {
  const out: Record<string, RestockLine> = {};
  for (const i of items) {
    out[i.id] = { item: i.id, quantity: fullRefund && !i.made_to_order ? restockable(i) : 0, not_made: false };
  }
  return out;
}

/** The lines worth sending: something to put back, never more than is left. */
export function restockLines(items: Line[], chosen: Record<string, RestockLine>): RestockLine[] {
  const out: RestockLine[] = [];
  for (const i of items) {
    const c = chosen[i.id];
    if (!c) continue;
    // A made-to-order line only goes back when it was not made yet.
    if (i.made_to_order && !c.not_made) continue;
    const quantity = Math.min(Math.max(0, Math.floor(Number(c.quantity) || 0)), restockable(i));
    if (quantity > 0) out.push({ item: i.id, quantity, ...(i.made_to_order ? { not_made: true } : {}) });
  }
  return out;
}
