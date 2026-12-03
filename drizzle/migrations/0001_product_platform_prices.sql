-- Store separate selling prices for TikTok, Shopee, and Lazada.
-- Empty channel prices fall back to the existing base price in the app.
alter table public.products
  add column if not exists platform_prices jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';
