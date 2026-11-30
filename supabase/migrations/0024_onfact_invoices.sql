-- Invoice numbers now come from onFact (Farah's invoicing software): F + two-
-- digit year + counter, F260006 next, F270001 from 1 January 2027. When an
-- order is paid the website creates the invoice in onFact and stores the
-- number onFact gave it (lib/onfact.ts). The website no longer counts itself,
-- so the two can never hand out the same number.
alter table orders
  add column if not exists onfact_invoice_id bigint unique,
  -- Set just before the website asks onFact, so two requests never both create one.
  add column if not exists onfact_started_at timestamptz,
  -- Why the last try failed, shown in Admin > Orders with a button to try again.
  add column if not exists onfact_error text;

-- mark_order_paid still calls this; it now leaves the number empty for onFact to fill.
create or replace function next_invoice_number() returns text
  language sql security definer set search_path = public as $$ select null::text $$;
revoke all on function next_invoice_number() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function next_invoice_number() from anon, authenticated';
  end if;
end $$;

-- The three website sales so far were invoiced by hand in onFact as F260003,
-- F260004 and F260005 (F260001-F260002 came before the website). Give them
-- those numbers here too, in the order they were paid.
update orders o set invoice_number = 'F26' || lpad((2 + r.n)::text, 4, '0')
  from (
    select id, row_number() over (order by invoiced_at, number) as n
      from orders
     where invoice_number like '2026-%'
  ) r
 where o.id = r.id;
