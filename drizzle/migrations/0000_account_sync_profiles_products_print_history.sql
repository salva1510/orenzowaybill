create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  price numeric not null default 0,
  stock integer not null default 0,
  category text not null default 'Others',
  emoji text not null default '🧀',
  favorite boolean not null default false,
  image text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.print_history (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  printed_at timestamptz not null,
  customer_name text not null default '—',
  mop text not null default '—',
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant select, insert, update, delete on public.print_history to authenticated;
grant all on public.profiles to service_role;
grant all on public.products to service_role;
grant all on public.print_history to service_role;

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.print_history enable row level security;

create policy "profiles: owner select" on public.profiles
  for select to authenticated using (auth.uid() = id);
create policy "profiles: owner insert" on public.profiles
  for insert to authenticated with check (auth.uid() = id);
create policy "profiles: owner update" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

create policy "products: owner all" on public.products
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "history: owner all" on public.print_history
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);