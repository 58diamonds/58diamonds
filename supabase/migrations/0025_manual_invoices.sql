-- Non-web invoices: sales made in person or to the trade, invoiced from
-- Admin > Invoices with the same design as the website's invoices. The number
-- comes from onFact like every other invoice (lib/onfact.ts), so the series
-- stays one gap-free sequence. Rows are written only by the server.
create table if not exists manual_invoices (
  id                 uuid        primary key default gen_random_uuid(),
  invoice_number     text        unique,
  issue_date         date        not null default (now() at time zone 'Europe/Brussels')::date,
  locale             text        not null default 'en' check (locale in ('en', 'nl', 'fr')),
  name               text        not null,
  email              text,
  address            jsonb       not null default '{}'::jsonb,
  buyer_vat          text,
  -- belgium: Belgian VAT at vat_rate; intra: 0%, intra-Community supply to a
  -- business (box 46); export: 0%, outside the EU (box 47).
  vat_scheme         text        not null check (vat_scheme in ('belgium', 'intra', 'export')),
  vat_rate           numeric(5, 2) not null default 0,
  -- [{ title, detail, quantity, unit_price }], prices with VAT included.
  lines              jsonb       not null,
  total              numeric(12, 2) not null,
  tax                numeric(12, 2) not null default 0,
  note               text,
  onfact_invoice_id  bigint      unique,
  onfact_started_at  timestamptz,
  onfact_error       text,
  emailed_at         timestamptz,
  created_by         uuid,
  created_at         timestamptz not null default now()
);
create index if not exists manual_invoices_created_idx on manual_invoices (created_at desc);
alter table manual_invoices enable row level security;
drop policy if exists "manual_invoices manager read" on manual_invoices;
create policy "manual_invoices manager read" on manual_invoices for select using (is_manager());
