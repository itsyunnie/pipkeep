-- Daily extraction attempts survive restarts and are shared by every app instance.
create table public.extraction_usage (
  owner_id uuid not null references auth.users(id) on delete cascade,
  usage_day date not null,
  calls integer not null check (calls between 1 and 100),
  primary key (owner_id, usage_day)
);

alter table public.extraction_usage enable row level security;
revoke all on public.extraction_usage from public, anon, authenticated;
grant select on public.extraction_usage to authenticated;
create policy "Owners read their own AI usage" on public.extraction_usage
  for select to authenticated using ((select auth.uid()) = owner_id);

-- The narrow definer function is the only write path. Identity and day come from the database.
-- The server chooses daily_limit. Calling this RPC directly can only consume one's own slots,
-- never lower the counter or raise the limit used by the app's extraction endpoint.
create function public.claim_extraction(daily_limit integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  today date := (pg_catalog.now() at time zone 'UTC')::date;
  claimed integer;
begin
  if caller is null then
    raise exception 'Sign-in required' using errcode = '42501';
  end if;
  if daily_limit is null or daily_limit < 1 or daily_limit > 100 then
    raise exception 'Invalid extraction limit' using errcode = '22023';
  end if;
  insert into public.extraction_usage as usage (owner_id, usage_day, calls)
    values (caller, today, 1)
    on conflict (owner_id, usage_day) do update
      set calls = usage.calls + 1 where usage.calls < daily_limit
    returning calls into claimed;
  return claimed is not null;
end;
$$;

revoke all on function public.claim_extraction(integer) from public, anon, authenticated;
grant execute on function public.claim_extraction(integer) to authenticated;
