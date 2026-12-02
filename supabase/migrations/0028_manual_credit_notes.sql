-- Non-web credit notes: cancel a non-web invoice in whole or in part, from
-- Admin > Invoices. No payment is involved (the money, if any, is returned
-- outside the website). The number comes from onFact like the website's credit
-- notes (lib/refunds.ts). Several credit notes may correct one invoice, as long
-- as together they stay within its total. Rows are written only by the server.
-- An invoice made directly in onFact can be credited too: the website reads
-- it from onFact and keeps a copy here, marked source 'onfact'.
alter table manual_invoices
  add column if not exists source text not null default 'admin' check (source in ('admin', 'onfact'));

create table if not exists manual_credit_notes (
  id                   uuid        primary key default gen_random_uuid(),
  manual_invoice_id    uuid        not null references manual_invoices (id) on delete restrict,
  credit_note_number   text        unique,
  issue_date           date        not null default (now() at time zone 'Europe/Brussels')::date,
  -- true: the whole invoice is cancelled (its lines are copied).
  full_credit          boolean     not null default false,
  -- [{ title, detail, quantity, unit_price }], prices with VAT included, as on the invoice.
  lines                jsonb       not null,
  total                numeric(12, 2) not null check (total > 0),
  tax                  numeric(12, 2) not null default 0,
  note                 text,
  onfact_creditnote_id bigint      unique,
  onfact_started_at    timestamptz,
  onfact_error         text,
  emailed_at           timestamptz,
  created_by           uuid,
  created_at           timestamptz not null default now()
);
create index if not exists manual_credit_notes_invoice_idx on manual_credit_notes (manual_invoice_id);
alter table manual_credit_notes enable row level security;
drop policy if exists "manual_credit_notes manager read" on manual_credit_notes;
create policy "manual_credit_notes manager read" on manual_credit_notes for select using (is_manager());
