-- One vector per recommendation, so search can compare a query with saved records by meaning.
-- A vector is a cache: it is rebuilt whenever the record's text or the embedding model changes.
create extension if not exists vector with schema extensions;

create table public.recommendation_embeddings (
  recommendation_id uuid primary key references public.recommendations (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  -- Fingerprint of the text and model the vector was made from.
  content_hash text not null,
  embedding extensions.vector(1024) not null,
  updated_at timestamptz not null default now()
);

create index recommendation_embeddings_owner on public.recommendation_embeddings (owner_id);

-- Same rule as the records: a signed-in user reaches only their own rows.
alter table public.recommendation_embeddings enable row level security;

revoke all on public.recommendation_embeddings from anon;
grant select, insert, update, delete on public.recommendation_embeddings to authenticated;
grant all on public.recommendation_embeddings to service_role;

create policy "Owners read their own embeddings" on public.recommendation_embeddings
  for select to authenticated using ((select auth.uid()) = owner_id);

-- A vector can only be attached to a record the user owns, so nobody can occupy another user's record.
create policy "Owners add embeddings for their own recommendations" on public.recommendation_embeddings
  for insert to authenticated with check (
    (select auth.uid()) = owner_id
    and exists (select 1 from public.recommendations r where r.id = recommendation_id and r.owner_id = (select auth.uid()))
  );

create policy "Owners change embeddings of their own recommendations" on public.recommendation_embeddings
  for update to authenticated using ((select auth.uid()) = owner_id) with check (
    (select auth.uid()) = owner_id
    and exists (select 1 from public.recommendations r where r.id = recommendation_id and r.owner_id = (select auth.uid()))
  );

create policy "Owners delete their own embeddings" on public.recommendation_embeddings
  for delete to authenticated using ((select auth.uid()) = owner_id);

-- Cosine similarity between a query vector and each of the caller's records.
-- It runs with the caller's own rights, so row-level security limits it to the caller's rows.
create function public.recommendation_similarities(query extensions.vector(1024))
returns table (recommendation_id uuid, similarity double precision)
language sql stable security invoker set search_path = ''
as $$
  select e.recommendation_id, 1 - (e.embedding operator(extensions.<=>) query)
  from public.recommendation_embeddings e
  order by e.embedding operator(extensions.<=>) query
  limit 500;
$$;

revoke all on function public.recommendation_similarities(extensions.vector) from public, anon;
grant execute on function public.recommendation_similarities(extensions.vector) to authenticated, service_role;
