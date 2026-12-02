create sequence if not exists public.packing_orders_order_no_seq;
alter table public.packing_orders
  add column order_no integer not null default nextval('public.packing_orders_order_no_seq'::regclass);
alter sequence public.packing_orders_order_no_seq owned by public.packing_orders.order_no;
create unique index if not exists packing_orders_order_no_key on public.packing_orders (order_no);