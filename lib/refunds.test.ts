import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { isFullRefund, refundProblem } from './refunds';

describe('refunds', () => {
  const order = { status: 'paid' as const, total: 2, refunded_at: null, stripe_payment_intent: 'pi_1' };

  it('allows one refund of a paid Stripe order, up to what the client paid', () => {
    expect(refundProblem(order, 2)).toBeNull();
    expect(refundProblem(order, 1.5)).toBeNull();
    expect(refundProblem({ ...order, status: 'delivered' }, 2)).toBeNull();
    expect(refundProblem(order, 2.01)).toContain('at most');
    expect(refundProblem(order, 0)).toContain('amount');
    expect(refundProblem(order, Number.NaN)).toContain('amount');
    expect(refundProblem({ ...order, refunded_at: '2026-12-01' }, 1)).toContain('already');
    expect(refundProblem({ ...order, status: 'pending' }, 1)).toContain('paid');
    expect(refundProblem({ ...order, stripe_payment_intent: null }, 1)).toContain('Stripe');
  });

  it('knows a whole refund from a partial one', () => {
    expect(isFullRefund({ total: 6845 }, 6845)).toBe(true);
    expect(isFullRefund({ total: 6845 }, 6844.99)).toBe(false);
  });
});
