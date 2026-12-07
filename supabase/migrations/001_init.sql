-- Prototype v1: database schema for Supabase (Postgres).
-- Run once in Supabase > SQL Editor, or with `supabase db push`.

-- 1. Profiles: one row per signed-in user, holds the credit balance.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text,
  email text,
  phone text,
  role text,
  credits integer not null default 0 check (credits >= 0),
  created_at timestamptz not null default now()
);

-- 2. Credit ledger: every credit added or spent, for audit and refunds.
create table if not exists public.credit_ledger (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  delta integer not null,
  balance integer not null,
  reason text not null,          -- welcome | purchase | generate | refund | admin
  ref text,                      -- job id or payment id
  created_at timestamptz not null default now()
);
create index if not exists credit_ledger_user on public.credit_ledger(user_id, created_at desc);

-- 3. Jobs: one row per photoshoot generation.
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null check (mode in ('model','product','cad')),
  status text not null default 'queued' check (status in ('queued','running','done','failed')),
  options jsonb not null default '{}',
  cost integer not null,
  provider text,
  prompt text,
  inputs jsonb not null default '[]',   -- storage paths of uploaded images
  output_path text,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists jobs_user on public.jobs(user_id, created_at desc);

-- 4. Payments: Razorpay orders. Credits are added once, when status turns 'paid'.
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  pack text not null,
  credits integer not null,
  amount_paise integer not null,
  gst_paise integer not null,
  razorpay_order_id text unique,
  razorpay_payment_id text,
  status text not null default 'created' check (status in ('created','paid','failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

-- Credits: change balance and write the ledger in one transaction.
create or replace function public.spend_credits(p_user uuid, p_amount int, p_reason text, p_ref text)
returns int language plpgsql security definer set search_path = public as $$
declare new_bal int;
begin
  update profiles set credits = credits - p_amount
   where id = p_user and credits >= p_amount
   returning credits into new_bal;
  if new_bal is null then raise exception 'insufficient_credits'; end if;
  insert into credit_ledger(user_id, delta, balance, reason, ref) values (p_user, -p_amount, new_bal, p_reason, p_ref);
  return new_bal;
end $$;

create or replace function public.add_credits(p_user uuid, p_amount int, p_reason text, p_ref text)
returns int language plpgsql security definer set search_path = public as $$
declare new_bal int;
begin
  update profiles set credits = credits + p_amount where id = p_user returning credits into new_bal;
  if new_bal is null then raise exception 'no_profile'; end if;
  insert into credit_ledger(user_id, delta, balance, reason, ref) values (p_user, p_amount, new_bal, p_reason, p_ref);
  return new_bal;
end $$;

-- Mark a payment paid exactly once and add its credits. Returns null if it was already paid.
create or replace function public.complete_payment(p_order text, p_payment text)
returns int language plpgsql security definer set search_path = public as $$
declare pay payments%rowtype; new_bal int;
begin
  update payments set status = 'paid', razorpay_payment_id = p_payment, paid_at = now()
   where razorpay_order_id = p_order and status <> 'paid'
   returning * into pay;
  if pay.id is null then return null; end if;
  new_bal := add_credits(pay.user_id, pay.credits, 'purchase', pay.id::text);
  return new_bal;
end $$;

-- Only the server (service role) may call the credit functions.
revoke execute on function public.spend_credits(uuid,int,text,text) from public, anon, authenticated;
revoke execute on function public.add_credits(uuid,int,text,text) from public, anon, authenticated;
revoke execute on function public.complete_payment(text,text) from public, anon, authenticated;

-- New sign-up: create a profile with 10 free credits.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, name, email, phone, credits)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', 'Jeweller'),
          new.email, new.phone, 0)
  on conflict (id) do nothing;
  perform add_credits(new.id, 10, 'welcome', null);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Row level security: users can read only their own rows. All writes go through the server.
alter table public.profiles enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.jobs enable row level security;
alter table public.payments enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select using (auth.uid() = id);
drop policy if exists "own ledger" on public.credit_ledger;
create policy "own ledger" on public.credit_ledger for select using (auth.uid() = user_id);
drop policy if exists "own jobs" on public.jobs;
create policy "own jobs" on public.jobs for select using (auth.uid() = user_id);
drop policy if exists "own payments" on public.payments;
create policy "own payments" on public.payments for select using (auth.uid() = user_id);

-- Private storage buckets. The server hands out short-lived signed links.
insert into storage.buckets (id, name, public) values ('inputs', 'inputs', false) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('outputs', 'outputs', false) on conflict (id) do nothing;
