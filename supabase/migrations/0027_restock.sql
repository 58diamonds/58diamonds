-- Restock after a refund (Admin > Orders > Refund). A piece sold from stock
-- goes back into stock; a made-to-order piece that was not made yet gives its
-- place back to "Still sell when out of stock" (order_stock). Each line can
-- go back only once, up to the quantity sold.
alter table order_items add column if not exists restocked integer not null default 0 check (restocked >= 0);

-- p_lines: [{"item": "<order_items.id>", "quantity": 1, "not_made": false}]
-- not_made only counts on a made-to-order line. Returns how many pieces went back.
create or replace function restock_order(p_order uuid, p_lines jsonb)
  returns integer
  language plpgsql security definer set search_path = public as $$
declare
  ln jsonb;
  it order_items%rowtype;
  q integer;
  to_order boolean;
  total integer := 0;
begin
  perform 1 from orders where id = p_order for update;
  if not found then raise exception 'order % not found', p_order; end if;
  for ln in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    select * into it from order_items where id = (ln->>'item')::uuid and order_id = p_order for update;
    if not found then continue; end if;
    q := least(greatest(coalesce((ln->>'quantity')::integer, 0), 0), it.quantity - it.restocked);
    if q <= 0 or (it.variant_id is null and it.piece_id is null) then continue; end if;
    to_order := it.made_to_order and coalesce((ln->>'not_made')::boolean, false);
    if it.variant_id is not null then
      if to_order then update piece_variants set order_stock = order_stock + q where id = it.variant_id;
      else update piece_variants set stock = stock + q where id = it.variant_id; end if;
    elsif it.piece_id is not null then
      if to_order then update pieces set order_stock = order_stock + q where id = it.piece_id;
      else update pieces set stock = stock + q where id = it.piece_id; end if;
    end if;
    -- A piece or size deleted since the sale has nothing to go back to.
    if not found then continue; end if;
    update order_items set restocked = restocked + q where id = it.id;
    total := total + q;
  end loop;
  return total;
end $$;
revoke all on function restock_order(uuid, jsonb) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function restock_order(uuid, jsonb) from anon, authenticated';
  end if;
end $$;
