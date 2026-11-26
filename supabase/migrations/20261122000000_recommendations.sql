-- Saved recommendations: one row per capture, owned by the signed-in user who saved it.
create table public.recommendations (
  id uuid primary key default gen_random_uuid(),
  -- Save order. The library lists the highest number first.
  seq bigint generated always as identity,
  owner_id uuid not null references auth.users (id) on delete cascade,
  -- Chosen by the browser, so a repeated save of the same capture does not create a second row.
  capture_id text not null,
  -- Goes up by one on every change. A write names the revision it read and fails if the row has moved on.
  revision integer not null default 1,
  status text not null check (status in ('saved', 'processing', 'needs_review', 'ready', 'failed')),
  index_status text not null check (index_status in ('not_eligible', 'ready')),
  fields jsonb not null,
  source_kind text not null check (source_kind in ('note', 'image')),
  original_note text,
  filename text,
  method text,
  error text,
  candidates jsonb not null default '[]'::jsonb,
  is_sample boolean not null default false,
  -- Held by one extraction at a time, so a second request cannot start while one is running.
  lease_token uuid,
  lease_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, capture_id)
);

create index recommendations_owner_seq on public.recommendations (owner_id, seq desc);

-- A signed-in user can read and change only their own rows. A visitor who is not signed in gets nothing.
alter table public.recommendations enable row level security;

revoke all on public.recommendations from anon;
grant select, insert, update, delete on public.recommendations to authenticated;
grant all on public.recommendations to service_role;

create policy "Owners read their own recommendations" on public.recommendations
  for select to authenticated using ((select auth.uid()) = owner_id);

create policy "Owners add their own recommendations" on public.recommendations
  for insert to authenticated with check ((select auth.uid()) = owner_id);

create policy "Owners change their own recommendations" on public.recommendations
  for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

create policy "Owners delete their own recommendations" on public.recommendations
  for delete to authenticated using ((select auth.uid()) = owner_id);
