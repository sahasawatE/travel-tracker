-- The browser talks to this database directly, so these rules are the only guard.
-- Nothing is granted by default: not on the tables below, not on what a later migration makes.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges for role postgres revoke execute on functions from public;

create schema private; -- not served by the rest API
grant usage on schema private to authenticated;

-- ---------- tables
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 40)
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  color text not null check (color in ('friends', 'family', 'solo', 'orange', 'purple', 'sky')),
  private boolean not null,
  owner uuid not null references public.profiles on delete restrict,
  created_at timestamptz not null default now(),
  check (private = (color = 'solo'))
);
create index on public.groups (owner);

create table public.members (
  group_id uuid references public.groups on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index on public.members (user_id);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  token_hash bytea not null unique,
  expires_at timestamptz not null default now() + interval '7 days'
);
create index on public.invites (group_id);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  source_id text not null check (char_length(source_id) between 1 and 100), -- the id the device gave it: a repeated save adds nothing
  group_id uuid not null references public.groups on delete cascade,
  created_by uuid references public.profiles on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  tile_id text not null check (char_length(tile_id) between 1 and 20),
  start_on date not null check (start_on >= '0001-01-01'), -- the app cannot read a year BC, nor infinity
  end_on date not null check (end_on <= '9999-12-31'),
  -- a cast to varchar cuts, so only an array without a longer text equals its cast
  people text[] not null check (cardinality(people) <= 100 and coalesce(array_ndims(people), 1) = 1 and array_position(people, null) is null and people::varchar(100)[]::text[] = people),
  stops text[] not null check (cardinality(stops) <= 100 and coalesce(array_ndims(stops), 1) = 1 and array_position(stops, null) is null and stops::varchar(100)[]::text[] = stops),
  note text not null check (char_length(note) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (created_by, source_id),
  check (end_on >= start_on)
);
create index on public.trips (group_id);

-- No statistics of any column: the rest API gives the planner's estimate to whoever asks (Prefer: count=planned),
-- and with them it told an outsider which group ids and titles exist. The indexes are used without them too.
do $$
declare c record;
begin
  for c in select a.attrelid::regclass as tab, a.attname as col from pg_attribute a join pg_class t on t.oid = a.attrelid
    where t.relnamespace = 'public'::regnamespace and t.relkind = 'r' and a.attnum > 0 and not a.attisdropped loop
    execute format('alter table %s alter column %I set statistics 0', c.tab, c.col);
  end loop;
end $$;

-- ---------- helpers of the policies
create function private.is_member(gid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.group_id = gid and m.user_id = (select auth.uid()))
$$;
create function private.is_owner(gid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.groups g where g.id = gid and g.owner = (select auth.uid()))
$$;
grant execute on function private.is_member(uuid), private.is_owner(uuid) to authenticated;

-- ---------- policies and grants
alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.invites enable row level security; -- no policy and no grant: only through the functions
alter table public.trips enable row level security;

create policy "own and those of shared groups" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or exists (select 1 from public.members m where m.user_id = profiles.id)); -- members shows only shared groups
create policy "own name" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- An array and not is_member: it is read once, and then the index finds the rows.
create policy "members read" on public.groups for select to authenticated
  using (id = any (array(select m.group_id from public.members m where m.user_id = (select auth.uid()))));
create policy "owner changes" on public.groups for update to authenticated
  using (not private and private.is_owner(id)) with check (not private and private.is_owner(id));
create policy "owner deletes" on public.groups for delete to authenticated
  using (not private and private.is_owner(id));

create policy "members read" on public.members for select to authenticated
  using (private.is_member(group_id));

create policy "members read" on public.trips for select to authenticated
  using (group_id = any (array(select m.group_id from public.members m where m.user_id = (select auth.uid()))));
create policy "members add their own" on public.trips for insert to authenticated
  with check (created_by = (select auth.uid()) and private.is_member(group_id));
create policy "creator or owner changes" on public.trips for update to authenticated
  using ((created_by = (select auth.uid()) and private.is_member(group_id)) or private.is_owner(group_id))
  with check ((created_by = (select auth.uid()) and private.is_member(group_id)) or private.is_owner(group_id));
create policy "creator or owner deletes" on public.trips for delete to authenticated
  using ((created_by = (select auth.uid()) and private.is_member(group_id)) or private.is_owner(group_id));

grant select, update (name) on public.profiles to authenticated;
grant select, update (name, color), delete on public.groups to authenticated;
grant select on public.members to authenticated;
grant select, delete,
  insert (source_id, group_id, created_by, title, tile_id, start_on, end_on, people, stops, note),
  update (group_id, title, tile_id, start_on, end_on, people, stops, note) on public.trips to authenticated;

-- ---------- triggers on trips
-- A policy cannot see the old row. This runs before the policy, so it may not look at the new group: that would tell who asks that it exists.
create function private.trip_changed() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.group_id <> old.group_id and old.created_by is distinct from auth.uid() then
    raise exception 'only its creator may move a trip' using errcode = '42501';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger trip_changed before update on public.trips for each row execute function private.trip_changed();

-- After the statement: the policy has spoken by then, and a repeated save that added nothing does not count.
create function private.check_trip_limit() returns trigger language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  for gid in select distinct n.group_id from new_trips n order by 1 loop
    perform 1 from public.groups g where g.id = gid for no key update; -- two requests at once count one after the other
    if (select count(*) from public.trips t where t.group_id = gid) > 1000 then
      raise exception 'group is full' using errcode = '54000';
    end if;
  end loop;
  return null;
end $$;
create trigger limit_on_insert after insert on public.trips referencing new table as new_trips for each statement execute function private.check_trip_limit();
create trigger limit_on_update after update on public.trips referencing new table as new_trips for each statement execute function private.check_trip_limit();

-- ---------- sign-up
-- The person or Google writes the name, so it can hold anything. Null when nothing readable is left.
create function private.clean_name(given jsonb) returns text language sql immutable set search_path = '' as $$
  select case when s.name !~ '^[\s\u200c\u200d\ufe0f]*$' then rtrim(s.name) end
  from (select substring(
    btrim(regexp_replace(
      -- characters that show nothing or turn the text around; the joiners stay, emoji need them
      regexp_replace(left(given #>> '{}', 1000), '[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u3164\ufeff\uffa0\ufff9-\ufffb]', '', 'g'),
      '[\u0001-\u0020\u007f-\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+', ' ', 'g'))
    -- At most 40, cut neither before a mark that belongs to the letter (Thai, Lao, accents, parts of an emoji), nor after a leading vowel or a joiner, nor between the halves of a flag.
    from '^.{1,40}(?<![\u0e40-\u0e44\u200d])(?:(?<![\U0001f1e6-\U0001f1ff])|(?![\U0001f1e6-\U0001f1ff]))(?![\u0300-\u036f\u0e31\u0e33-\u0e3a\u0e47-\u0e4e\u0eb1\u0eb3-\u0ebc\u0ec8-\u0ece\u200c\u200d\u20d0-\u20ff\ufe00-\ufe0f\U0001f3fb-\U0001f3ff\U000e0020-\U000e007f])'
  ) as name) s
  where jsonb_typeof(given) = 'string'
$$;

create function private.new_account() returns trigger language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  insert into public.profiles (id, name) values (new.id,
    coalesce(private.clean_name(new.raw_user_meta_data -> 'full_name'), private.clean_name(new.raw_user_meta_data -> 'name'), 'ไม่มีชื่อ'));
  insert into public.groups (name, color, private, owner) values ('ส่วนตัว', 'solo', true, new.id) returning id into gid;
  insert into public.members (group_id, user_id) values (gid, new.id);
  return null;
exception when others then
  raise warning 'no profile for %: % %', new.id, sqlstate, sqlerrm; -- never a reason to refuse the sign-up
  return null;
end $$;
create trigger new_account after insert on auth.users for each row execute function private.new_account();

-- ---------- functions for the app
create function public.create_group(name text, color text) returns public.groups language plpgsql security definer set search_path = '' as $$
declare made public.groups;
begin
  perform 1 from public.profiles p where p.id = auth.uid() for no key update; -- two requests at once count one after the other
  if (select count(*) from public.groups g where g.owner = auth.uid()) >= 10 then
    raise exception 'too many groups' using errcode = '54000';
  end if;
  insert into public.groups as g (name, color, private, owner) values (create_group.name, create_group.color, false, auth.uid()) returning g.* into made;
  insert into public.members (group_id, user_id) values (made.id, made.owner);
  return made;
end $$;

create function public.create_invite(group_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare token text := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
begin
  if not exists (select 1 from public.groups g where g.id = create_invite.group_id and g.owner = auth.uid() and not g.private) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.invites (group_id, token_hash) values (create_invite.group_id, sha256(convert_to(token, 'UTF8')));
  return token;
end $$;

create function public.revoke_invites(group_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner(revoke_invites.group_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.invites i where i.group_id = revoke_invites.group_id;
end $$;

-- Only an owner makes links, so the inviter is the owner.
create function public.invite_info(token text) returns table (group_name text, inviter text, member_count int) language sql security definer set search_path = '' as $$
  select g.name, p.name, (select count(*)::int from public.members m where m.group_id = g.id)
  from public.invites i join public.groups g on g.id = i.group_id join public.profiles p on p.id = g.owner
  where i.token_hash = sha256(convert_to(invite_info.token, 'UTF8')) and i.expires_at > now()
$$;

create function public.join_group(token text) returns uuid language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  -- the lock makes a removal that revokes the links wait, and then see the new member
  select i.group_id into gid from public.invites i where i.token_hash = sha256(convert_to(join_group.token, 'UTF8')) and i.expires_at > now() for share;
  if gid is null then
    raise exception 'invite not found' using errcode = 'P0002';
  end if;
  insert into public.members (group_id, user_id) values (gid, auth.uid()) on conflict do nothing;
  return gid;
end $$;

create function public.remove_member(group_id uuid, user_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare boss uuid;
begin
  -- locked, so that delete_account does not make someone the owner who is just leaving
  select g.owner into boss from public.groups g where g.id = remove_member.group_id and private.is_member(g.id) for no key update;
  if boss is null or remove_member.user_id = boss or auth.uid() not in (boss, remove_member.user_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if auth.uid() = boss then
    delete from public.invites i where i.group_id = remove_member.group_id; -- first: see join_group
  end if;
  delete from public.members m where m.group_id = remove_member.group_id and m.user_id = remove_member.user_id;
end $$;

grant execute on function public.create_group(text, text), public.create_invite(uuid), public.revoke_invites(uuid), public.invite_info(text), public.join_group(text), public.remove_member(uuid, uuid) to authenticated;
grant execute on function public.invite_info(text) to anon;

-- For the administrator, in the SQL editor: select private.delete_account('<id>');
create function private.delete_account(uid uuid) returns void language plpgsql security definer set search_path = '' as $$
declare gid uuid; heir uuid;
begin
  perform 1 from public.profiles p where p.id = uid for update; -- create_group waits, and then finds nobody
  for gid in select g.id from public.groups g where g.owner = uid for no key update loop
    select m.user_id into heir from public.members m where m.group_id = gid and m.user_id <> uid order by m.joined_at, m.user_id limit 1;
    if heir is null then
      delete from public.groups g where g.id = gid;
    else
      update public.groups g set owner = heir where g.id = gid;
      delete from public.invites i where i.group_id = gid;
    end if;
  end loop;
  delete from auth.users u where u.id = uid;
  if not found then
    raise exception 'no such account' using errcode = 'P0002';
  end if;
end $$;
