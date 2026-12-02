create or replace function public.set_order_packed(_order_id uuid, _packed boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.packing_orders
    where id = _order_id and assigned_to = auth.uid()
  ) then
    raise exception 'Only the assigned packer can mark this order';
  end if;

  update public.packing_orders
  set status = case when _packed then 'packed' else 'pending' end,
      packed_at = case when _packed then now() else null end
  where id = _order_id and assigned_to = auth.uid();
end;
$$;