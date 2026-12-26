-- Private photos of trips. Only adds: an app that does not know them works as before, but a trip or a group with photos it cannot delete.
-- Files are removed through the Storage API only: SQL would leave them behind. https://supabase.com/docs/guides/storage/management/delete-objects
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('photos', 'photos', false, 1048576, '{image/jpeg}')
  on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- The row comes before its two files, <trip_id>/<id>.jpg and <trip_id>/<id>-s.jpg, and goes after them. So no file is without a row, and the rows are all there is to count.
create table public.photos (
  id uuid primary key, -- made by the device: a repeated upload adds nothing
  trip_id uuid not null references public.trips on delete cascade,
  uploaded_by uuid references public.profiles on delete set null,
  width int not null check (width between 1 and 1600),
  height int not null check (height between 1 and 1600),
  created_at timestamptz not null default now()
);
create index on public.photos (trip_id);
create index on public.photos (uploaded_by);
-- no statistics: see the tables of the first migration
alter table public.photos alter column id set statistics 0, alter column trip_id set statistics 0, alter column uploaded_by set statistics 0,
  alter column width set statistics 0, alter column height set statistics 0, alter column created_at set statistics 0;

-- ---------- helpers of the policies
-- The rule of the policies of trips for a change.
create function private.may_change(trip uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trips t where t.id = trip and ((t.created_by = (select auth.uid()) and private.is_member(t.group_id)) or private.is_owner(t.group_id)))
$$;
-- The photo a file belongs to, if the caller may see it.
create function private.photo_of(file text) returns uuid language sql stable set search_path = '' as $$
  select p.id from public.photos p
  where p.id = case when file ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(-s)?[.]jpg$' then substr(file, 38, 36)::uuid end
    and p.trip_id::text = left(file, 36)
$$;
grant execute on function private.may_change(uuid), private.photo_of(text) to authenticated;

-- ---------- policies and grants
alter table public.photos enable row level security;
create policy "who reads the trip" on public.photos for select to authenticated
  using (exists (select 1 from public.trips t where t.id = trip_id)); -- trips shows only what they may read
create policy "who may change the trip adds" on public.photos for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and private.may_change(trip_id));
create policy "who may change the trip removes" on public.photos for delete to authenticated
  using (private.may_change(trip_id));
grant select, delete, insert (id, trip_id, uploaded_by, width, height) on public.photos to authenticated;

-- Loading, and what a deletion has to read. No lists, and no signed links for loading: they would outlive the membership. One for an upload can only bring a file that a row of one's own still lacks.
create policy "photos: who reads the trip" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and storage.allow_any_operation(array['object.get_authenticated', 'object.delete_many']) and private.photo_of(name) is not null);
create policy "photos: who has added the row" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and exists (select 1 from public.photos p where p.id = private.photo_of(name) and p.uploaded_by = (select auth.uid()) and private.may_change(p.trip_id)));
create policy "photos: who may change the trip" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and exists (select 1 from public.photos p where p.id = private.photo_of(name) and private.may_change(p.trip_id)));

-- ---------- files and rows stay together
create function private.file_added() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.photos p where p.id = private.photo_of(new.name) for key share; -- a deletion of the row waits for this, or this for it
  if not found then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  new.owner := null; -- a person who owns files could not be deleted: https://supabase.com/docs/guides/auth/managing-user-data
  new.owner_id := null;
  return new;
end $$;
create trigger photo_file_added before insert on storage.objects for each row when (new.bucket_id = 'photos') execute function private.file_added();

-- Also when a trip, a group or an account takes the row along. row_security off: were the files ever closed to this role, that is an error and not zero rows.
create function private.photo_deleted() returns trigger language plpgsql security definer set search_path = '' set row_security = off as $$
begin
  if exists (select 1 from storage.objects o where o.bucket_id = 'photos' and o.name in (old.trip_id || '/' || old.id || '.jpg', old.trip_id || '/' || old.id || '-s.jpg')) then
    raise exception 'the files of this photo are still in the bucket photos' using errcode = '23503', detail = format('%s/%s', old.trip_id, old.id), hint = 'Remove them through the Storage API or the dashboard first, see README.';
  end if;
  return old;
end $$;
create trigger photo_deleted before delete on public.photos for each row execute function private.photo_deleted();

-- A column for the app: whether both files have arrived.
create function public.uploaded(photo public.photos) returns boolean language sql stable security definer set search_path = '' set row_security = off as $$
  select count(*) = 2 from storage.objects o where o.bucket_id = 'photos' and o.name in (photo.trip_id || '/' || photo.id || '.jpg', photo.trip_id || '/' || photo.id || '-s.jpg')
$$;
grant execute on function public.uploaded(public.photos) to authenticated;

-- ---------- limits
-- After the statement, as for trips. Trips before the profile: every upload locks in the same order.
create function private.check_photo_limit() returns trigger language plpgsql security definer set search_path = '' as $$
declare one uuid;
begin
  for one in select distinct n.trip_id from new_photos n order by 1 loop
    perform 1 from public.trips t where t.id = one for no key update; -- two requests at once count one after the other
    if (select count(*) from public.photos p where p.trip_id = one) > 10 then
      raise sqlstate 'PGRST' using message = '{"code":"trip_photos_full","message":"trip has 10 photos"}', detail = '{"status":409,"headers":{}}';
    end if;
  end loop;
  for one in select distinct n.uploaded_by from new_photos n where n.uploaded_by is not null order by 1 loop
    perform 1 from public.profiles p where p.id = one for no key update;
    if (select count(*) from public.photos p where p.uploaded_by = one) > 300 then
      raise sqlstate 'PGRST' using message = '{"code":"too_many_photos","message":"person has 300 photos"}', detail = '{"status":409,"headers":{}}';
    end if;
  end loop;
  return null;
end $$;
create trigger limit_on_insert after insert on public.photos referencing new table as new_photos for each statement execute function private.check_photo_limit();
