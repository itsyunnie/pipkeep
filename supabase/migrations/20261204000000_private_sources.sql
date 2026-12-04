-- Add image storage to the existing tables; do not rerun the earlier migrations.
alter table public.recommendations
  add column source_path text,
  add column mime_type text,
  add column deleted boolean not null default false;

alter table public.recommendations add constraint recommendation_source_shape check (
  (source_kind = 'note' and source_path is null and mime_type is null)
  or (
    source_kind = 'image' and source_path is not null and mime_type is not null and mime_type in ('image/png', 'image/jpeg')
    and array_length(string_to_array(source_path, '/'), 1) = 3
    and split_part(source_path, '/', 1) = owner_id::text
    and split_part(source_path, '/', 2) = lower(capture_id)
    and capture_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and split_part(source_path, '/', 3) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$'
    and right(source_path, 4) = case when mime_type = 'image/png' then '.png' else '.jpg' end
  )
);
create unique index recommendations_source_path on public.recommendations(source_path) where source_path is not null;

-- The app can edit details, but a retained original and its ownership cannot change.
create function public.pipkeep_keep_original() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.owner_id is distinct from old.owner_id
    or new.capture_id is distinct from old.capture_id
    or new.source_kind is distinct from old.source_kind
    or new.original_note is distinct from old.original_note
    or new.filename is distinct from old.filename
    or new.source_path is distinct from old.source_path
    or new.mime_type is distinct from old.mime_type
    or (old.deleted and not new.deleted) then
    raise exception 'The original source cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger pipkeep_keep_original before update on public.recommendations
  for each row execute function public.pipkeep_keep_original();

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('sources', 'sources', false, 10485760, array['image/png', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "Owners upload unclaimed source paths" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'sources'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$'
    and not exists (select 1 from public.recommendations r where r.source_path = name)
  );

create policy "Owners read their source files" on storage.objects
  for select to authenticated using (
    bucket_id = 'sources' and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Owners remove unused or deleted sources" on storage.objects
  for delete to authenticated using (
    bucket_id = 'sources' and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.recommendations r where r.source_path = name and not r.deleted)
  );
-- No UPDATE policy: ordinary uploads cannot overwrite saved files.
-- App-issued signed upload URLs also use upsert:false. Signed capabilities are checked when issued;
-- these policies do not promise tamper-proof retention against an owner issuing their own capabilities.
