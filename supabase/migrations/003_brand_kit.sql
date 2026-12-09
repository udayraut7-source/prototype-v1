-- Brand kit: the brand's fixed look, applied to every shoot (locked fields can't drift).
create table if not exists public.brand_kits (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  kit jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.brand_kits enable row level security;
drop policy if exists "own kit" on public.brand_kits;
create policy "own kit" on public.brand_kits for select using (auth.uid() = user_id);

-- Saved looks: every setting of a shoot the brand liked, reused in one tap with the same seed.
create table if not exists public.saved_looks (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  settings jsonb not null default '{}'::jsonb,
  seed bigint not null,
  ref_job_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists saved_looks_user on public.saved_looks(user_id, created_at desc);
alter table public.saved_looks enable row level security;
drop policy if exists "own looks" on public.saved_looks;
create policy "own looks" on public.saved_looks for select using (auth.uid() = user_id);
