-- Brand model and set builder: fictional models and product sets a brand designs once and reuses.
create table if not exists public.brand_models (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'model' check (kind in ('model','set')),
  name text not null,
  status text not null default 'creating' check (status in ('creating','ready','failed')),
  spec jsonb not null default '{}'::jsonb,
  options text[] not null default '{}',   -- storage keys in the outputs bucket
  chosen int,                              -- index into options once the brand picks one
  error text,
  created_at timestamptz not null default now()
);
create index if not exists brand_models_user on public.brand_models(user_id, created_at desc);
alter table public.brand_models enable row level security;
drop policy if exists "own models" on public.brand_models;
create policy "own models" on public.brand_models for select using (auth.uid() = user_id);
