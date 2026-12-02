import { describe, expect, it } from 'vitest';
import { defaultRestock, restockLines, restockable } from './restock-lines';

const stock = { id: 'a', quantity: 2, made_to_order: false, restocked: 0 };
const toOrder = { id: 'b', quantity: 1, made_to_order: true, restocked: 0 };

describe('restock after a refund', () => {
  it('ticks pieces from stock on a whole refund, nothing on a partial one, never made-to-order by itself', () => {
    expect(defaultRestock([stock, toOrder], true)).toEqual({ a: { item: 'a', quantity: 2, not_made: false }, b: { item: 'b', quantity: 0, not_made: false } });
    expect(defaultRestock([stock, toOrder], false).a.quantity).toBe(0);
  });

  it('sends a made-to-order line only when "not made yet" is ticked', () => {
    expect(restockLines([toOrder], { b: { item: 'b', quantity: 1, not_made: false } })).toEqual([]);
    expect(restockLines([toOrder], { b: { item: 'b', quantity: 1, not_made: true } })).toEqual([{ item: 'b', quantity: 1, not_made: true }]);
  });

  it('never puts back more than was sold or already went back', () => {
    expect(restockable({ ...stock, restocked: 1 })).toBe(1);
    expect(restockLines([{ ...stock, restocked: 1 }], { a: { item: 'a', quantity: 5 } })).toEqual([{ item: 'a', quantity: 1 }]);
    expect(restockLines([{ ...stock, restocked: 2 }], { a: { item: 'a', quantity: 1 } })).toEqual([]);
    expect(restockLines([stock], { a: { item: 'a', quantity: -3 } })).toEqual([]);
    expect(restockLines([stock], { x: { item: 'x', quantity: 1 } })).toEqual([]);
  });
});
