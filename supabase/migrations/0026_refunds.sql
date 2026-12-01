-- Refunds from Admin > Orders: the website refunds the payment in Stripe and
-- makes the credit note in onFact (which gives its number, like the invoices).
-- One refund per order, the whole amount or part of it.
alter table orders
  add column if not exists refunded_amount        numeric(12, 2),
  add column if not exists refunded_at            timestamptz,
  add column if not exists stripe_refund_id       text,
  -- Set just before the website asks Stripe, so two clicks never refund twice.
  add column if not exists refund_started_at      timestamptz,
  add column if not exists credit_note_number     text unique,
  add column if not exists credit_note_date       timestamptz,
  add column if not exists onfact_creditnote_id   bigint unique,
  add column if not exists credit_note_started_at timestamptz,
  -- Why the last try to make the credit note failed; Admin > Orders can try again.
  add column if not exists credit_note_error      text;
