-- Run by `pnpm db:test`. Everything here is rolled back at the end.
begin;
select no_plan();

-- ---------- helpers
create temp table ids (key text primary key, id uuid not null);
-- {key} in a statement stands for the id kept under that name, or for a random one nothing has
create function pg_temp.fill(sql text) returns text language plpgsql as $$
declare k text;
begin
  for k in select distinct m[1] from regexp_matches(sql, '\{([a-z_]+)\}', 'g') m loop
    sql := replace(sql, '{' || k || '}', quote_literal(coalesce((select id from ids where key = k), md5(k)::uuid)));
  end loop;
  return sql;
end $$;
-- Becomes that person the way the rest server does
create function pg_temp.become(who text) returns void language plpgsql as $$
declare uid uuid := (select id from ids where key = who);
begin
  if who = 'admin' then return; end if;
  if who <> 'anon' and uid is null then raise 'nobody is called %', who; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', case who when 'anon' then 'anon' else 'authenticated' end)::text, true);
  perform set_config('role', case who when 'anon' then 'anon' else 'authenticated' end, true);
end $$;
-- What a statement answers to who: its number of rows, or its error. Whatever it did is undone.
create function pg_temp.try(who text, sql text) returns text language plpgsql as $$
declare n bigint;
begin
  sql := pg_temp.fill(sql);
  perform pg_temp.become(who);
  execute sql;
  get diagnostics n = row_count;
  raise exception using errcode = 'ZZ999', message = n;
exception when others then
  return case sqlstate when 'ZZ999' then sqlerrm else sqlstate || ' ' || sqlerrm end;
end $$;
-- The one value a query gives to who
create function pg_temp.ask(who text, sql text) returns text language plpgsql as $$
declare v text;
begin
  sql := pg_temp.fill(sql);
  perform pg_temp.become(who);
  execute sql into v;
  raise exception using errcode = 'ZZ999', message = coalesce(v, 'null');
exception when others then
  return case sqlstate when 'ZZ999' then sqlerrm else sqlstate || ' ' || sqlerrm end;
end $$;
-- A trip as the app would send it
create function pg_temp.trip(grp text, creator text, source text default 'new', extra text default '') returns text language sql as $$
  select format('insert into public.trips (source_id, group_id, created_by, title, tile_id, start_on, end_on, people, stops, note)
    values (%L, {%s}, {%s}, ''t'', ''TH-10'', ''2026-01-01'', ''2026-01-02'', ''{}'', ''{}'', '''') %s', source, grp, creator, extra)
$$;

-- ---------- the people and what they have
insert into ids select k, gen_random_uuid() from unnest(array['owner', 'member', 'second', 'outsider', 'removed', 'fam', 'other', 'lone', 'owner_trip', 'member_trip', 'removed_trip', 'other_trip', 'private_trip']) k;
insert into auth.users (id, email, raw_user_meta_data)
  select id, key || '@example.test', jsonb_build_object('full_name', key) from ids where key in ('owner', 'member', 'second', 'outsider', 'removed');
insert into ids select 'owner_home', id from public.groups where private and owner = (select id from ids where key = 'owner');
insert into ids select 'member_home', id from public.groups where private and owner = (select id from ids where key = 'member');

create function pg_temp.id(k text) returns uuid language sql as $$ select id from ids where key = k $$;
insert into public.groups (id, name, color, private, owner) values
  (pg_temp.id('fam'), 'fam', 'family', false, pg_temp.id('owner')),
  (pg_temp.id('lone'), 'lone', 'sky', false, pg_temp.id('owner')),
  (pg_temp.id('other'), 'other', 'friends', false, pg_temp.id('outsider'));
insert into public.members (group_id, user_id, joined_at) values
  (pg_temp.id('fam'), pg_temp.id('owner'), '2026-01-01'), (pg_temp.id('lone'), pg_temp.id('owner'), '2026-01-01'), (pg_temp.id('other'), pg_temp.id('outsider'), '2026-01-01'),
  (pg_temp.id('fam'), pg_temp.id('member'), '2026-01-02'), (pg_temp.id('fam'), pg_temp.id('second'), '2026-01-03'), (pg_temp.id('fam'), pg_temp.id('removed'), '2026-01-01');
insert into public.trips (id, source_id, group_id, created_by, title, tile_id, start_on, end_on, people, stops, note)
  select pg_temp.id(t), t, pg_temp.id(g), pg_temp.id(u), t, 'TH-10', '2026-01-01', '2026-01-02', '{}', '{}', ''
  from (values ('owner_trip', 'fam', 'owner'), ('member_trip', 'fam', 'member'), ('removed_trip', 'fam', 'removed'), ('other_trip', 'other', 'outsider'), ('private_trip', 'owner_home', 'owner')) v(t, g, u);
delete from public.members where group_id = pg_temp.id('fam') and user_id = pg_temp.id('removed');
insert into public.invites (group_id, token_hash, expires_at) values
  (pg_temp.id('fam'), sha256('live'), now() + interval '1 minute'), (pg_temp.id('fam'), sha256('expired'), now());

-- ---------- select
select is(pg_temp.ask('owner', $$select string_agg(name, ',' order by name) from public.groups$$), 'fam,lone,ส่วนตัว', 'groups: the owner reads their own');
select is(pg_temp.ask('member', $$select string_agg(name, ',' order by name) from public.groups$$), 'fam,ส่วนตัว', 'groups: a member reads those they are in');
select is(pg_temp.ask('outsider', $$select string_agg(name, ',' order by name) from public.groups$$), 'other,ส่วนตัว', 'groups: an outsider reads only their own');
select is(pg_temp.ask('removed', $$select string_agg(name, ',' order by name) from public.groups$$), 'ส่วนตัว', 'groups: a removed member reads the group no more');
select is(pg_temp.try('anon', 'select 1 from public.groups'), '42501 permission denied for table groups', 'groups: signed out reads nothing');

select is(pg_temp.ask('owner', $$select string_agg(p.name || '@' || g.name, ',' order by g.name, p.name) from public.members m join public.groups g on g.id = m.group_id join public.profiles p on p.id = m.user_id$$),
  'member@fam,owner@fam,second@fam,owner@lone,owner@ส่วนตัว', 'members: the owner reads those of their groups');
select is(pg_temp.ask('member', 'select count(*) from public.members where group_id = {fam}'), '3', 'members: a member reads those of the group');
select is(pg_temp.ask('member', 'select count(*) from public.members where group_id in ({lone}, {other}, {owner_home})'), '0', 'members: a member reads none of other groups');
select is(pg_temp.ask('outsider', 'select count(*) from public.members where group_id = {fam}'), '0', 'members: an outsider reads none');
select is(pg_temp.ask('removed', 'select count(*) from public.members where group_id = {fam}'), '0', 'members: a removed member reads none');
select is(pg_temp.try('anon', 'select 1 from public.members'), '42501 permission denied for table members', 'members: signed out reads nothing');

select is(pg_temp.ask('owner', $$select string_agg(name, ',' order by name) from public.profiles$$), 'member,owner,second', 'profiles: the owner reads the members');
select is(pg_temp.ask('member', $$select string_agg(name, ',' order by name) from public.profiles$$), 'member,owner,second', 'profiles: a member reads the members');
select is(pg_temp.ask('outsider', $$select string_agg(name, ',' order by name) from public.profiles$$), 'outsider', 'profiles: an outsider reads only their own');
select is(pg_temp.ask('removed', $$select string_agg(name, ',' order by name) from public.profiles$$), 'removed', 'profiles: a removed member reads only their own');
select is(pg_temp.try('anon', 'select 1 from public.profiles'), '42501 permission denied for table profiles', 'profiles: signed out reads nothing');

select is(pg_temp.ask('owner', $$select string_agg(title, ',' order by title) from public.trips$$), 'member_trip,owner_trip,private_trip,removed_trip', 'trips: the owner reads those of their groups');
select is(pg_temp.ask('member', $$select string_agg(title, ',' order by title) from public.trips$$), 'member_trip,owner_trip,removed_trip', 'trips: a member reads those of the group, not the owner''s private one');
select is(pg_temp.ask('outsider', $$select string_agg(title, ',' order by title) from public.trips$$), 'other_trip', 'trips: an outsider reads none of the group');
select is(pg_temp.ask('removed', $$select string_agg(title, ',' order by title) from public.trips$$), 'null', 'trips: a removed member reads none, not even their own');
select is(pg_temp.try('anon', 'select 1 from public.trips'), '42501 permission denied for table trips', 'trips: signed out reads nothing');

select is(pg_temp.try(who, 'select 1 from public.invites'), '42501 permission denied for table invites', 'invites: no select for ' || who)
  from unnest(array['owner', 'member', 'outsider', 'removed', 'anon']) who;

-- ---------- tables that no client writes to
select is(pg_temp.try(who, format(sql, '{' || who || '}')), '42501 permission denied for table ' || tab, format('%s: no %s for %s', tab, split_part(sql, ' ', 1), who))
from unnest(array['owner', 'member', 'outsider', 'removed', 'anon']) who, (values
  ('members', 'insert into public.members (group_id, user_id) values ({fam}, %s)'),
  ('members', 'insert into public.members (group_id, user_id) values ({random}, %s) on conflict do nothing'),
  ('members', 'update public.members set user_id = %s where group_id = {fam}'),
  ('members', 'update public.members set joined_at = now() where user_id = %s'),
  ('members', 'delete from public.members where user_id = %s'),
  ('invites', $$insert into public.invites (group_id, token_hash) select {fam}, 'x' where %s is not null$$),
  ('invites', $$update public.invites set expires_at = 'infinity' where group_id <> %s$$),
  ('invites', 'delete from public.invites where group_id <> %s'),
  ('profiles', $$insert into public.profiles (id, name) values (%s, 'x')$$),
  ('profiles', $$insert into public.profiles (id, name) values (%s, 'x') on conflict (id) do update set name = 'x'$$),
  ('profiles', 'delete from public.profiles where id = %s'),
  ('groups', $$insert into public.groups (name, color, private, owner) values ('x', 'sky', false, %s)$$)
) v(tab, sql);
select is(pg_temp.try(who, 'truncate public.' || tab || ' cascade'), '42501 permission denied for table ' || tab, format('%s: no truncate for %s', tab, who))
  from unnest(array['owner', 'anon']) who, unnest(array['profiles', 'groups', 'members', 'invites', 'trips', 'photos']) tab;
select is(pg_temp.try('anon', sql), '42501 permission denied for table ' || tab, 'signed out: ' || sql) from (values
  ('profiles', $$update public.profiles set name = 'x'$$), ('groups', $$update public.groups set name = 'x'$$), ('groups', 'delete from public.groups'),
  ('trips', $$update public.trips set title = 'x'$$), ('trips', 'delete from public.trips')) v(tab, sql);
select is(pg_temp.try('anon', pg_temp.trip('fam', 'member')), '42501 permission denied for table trips', 'trips: no insert signed out');

-- ---------- profiles: the own name only
select is(pg_temp.try('member', $$update public.profiles set name = 'x' where id = {member}$$), '1', 'profiles: people change their own name');
select is(pg_temp.try(who, $$update public.profiles set name = 'x' where id = {member}$$), '0', 'profiles: not changed by ' || who) from unnest(array['owner', 'outsider', 'removed']) who;
select is(pg_temp.try('member', $$update public.profiles set name = 'x'$$), '1', 'profiles: a change without a filter reaches only the own one');
select is(pg_temp.try('member', 'update public.profiles set id = {outsider} where id = {member}'), '42501 permission denied for table profiles', 'profiles: the id stays');
select matches(pg_temp.try('member', format('update public.profiles set name = %L where id = {member}', n)), '^23514', 'profiles: a name has 1 to 40 characters') from unnest(array['', repeat('ก', 41)]) n;

-- the same rule for both kinds of names
select is(pg_temp.ask('owner', format('update public.%s set name = %L where id = %s returning name', tab, given, id)), kept, format('names: %s keeps %s of %s', tab, kept, to_json(given)))
  from (values ('profiles', '{owner}'), ('groups', '{fam}')) t(tab, id), (values (U&'\202eevil\202c', 'evil'), (U&'  a\200b\000a b\2066 ', 'a b'), (U&'\+01F468\200D\+01F469', U&'\+01F468\200D\+01F469'), (repeat('ก', 40) || U&'\200b', repeat('ก', 40)), (U&'\2764\fe0f', U&'\2764\fe0f'), (U&'a\2800b', U&'a\2800b')) n(given, kept);
select matches(pg_temp.try('owner', format('update public.%s set name = %L where id = %s', tab, given, id)), '^23514', format('names: %s refuses %s', tab, to_json(given)))
  from (values ('profiles', '{owner}'), ('groups', '{fam}')) t(tab, id), unnest(array[' ', E'\n\t', U&'\200b\200d', U&'\00a0\3000', U&'\3164\feff', U&'\2800 \2800', U&'\fe00\fe0e', U&'\+0E0100\+0E0041\+0E007F', U&'\+01D173\180f', repeat('a', 41)]) given;
select is(pg_temp.ask('owner', format($$select name from public.create_group(%L, 'sky')$$, U&' \202ea  b')), 'a b', 'names: create_group keeps to it');
select matches(pg_temp.try('owner', format($$select public.create_group(%L, 'sky')$$, U&' \200b')), '^23514', 'names: create_group refuses a blank one');

-- ---------- groups: update and delete
select is(pg_temp.try('owner', $$update public.groups set name = 'x', color = 'purple' where id = {fam}$$), '1', 'groups: the owner renames and recolours');
select is(pg_temp.try('owner', 'delete from public.groups where id = {fam}'), '1', 'groups: the owner deletes');
select is(pg_temp.try(who, $$update public.groups set name = 'x' where id = {fam}$$), '0', 'groups: not renamed by ' || who) from unnest(array['member', 'outsider', 'removed']) who;
select is(pg_temp.try(who, 'delete from public.groups where id = {fam}'), '0', 'groups: not deleted by ' || who) from unnest(array['member', 'outsider', 'removed']) who;
select is(pg_temp.try('owner', $$update public.groups set name = 'x' where id = {owner_home}$$), '0', 'groups: a private one keeps its name');
select is(pg_temp.try('owner', $$update public.groups set color = 'sky' where id = {owner_home}$$), '0', 'groups: a private one keeps its colour');
select is(pg_temp.try('owner', 'delete from public.groups where id = {owner_home}'), '0', 'groups: a private one is not deleted');
select is(pg_temp.try('owner', format('update public.groups set %s where id = {fam}', change)), '42501 permission denied for table groups', 'groups: the owner cannot set ' || change)
  from unnest(array['owner = {member}', 'private = true', 'id = {random}', 'created_at = now()']) change;
select matches(pg_temp.try('owner', format('update public.groups set %s where id = {fam}', change)), '^23514', 'groups: refused: ' || change)
  from unnest(array[$$color = 'solo'$$, $$color = 'red'$$, $$name = ''$$, format('name = %L', repeat('ก', 41))]) change;
select is(pg_temp.try('owner', format('update public.groups set name = %L where id = {fam}', repeat('ก', 40))), '1', 'groups: 40 Thai characters fit');

-- ---------- trips: insert
select is(pg_temp.try('owner', pg_temp.trip('fam', 'owner')), '1', 'trips: the owner adds one');
select is(pg_temp.try('member', pg_temp.trip('fam', 'member', 'new', 'returning id')), '1', 'trips: a member adds one and gets it back');
select is(pg_temp.try('member', pg_temp.trip('member_home', 'member')), '1', 'trips: a member adds one to their private group');
select is(pg_temp.try(who, pg_temp.trip('fam', who)), '42501 new row violates row-level security policy for table "trips"', 'trips: not added by ' || who) from unnest(array['outsider', 'removed']) who;
select is(pg_temp.try('member', pg_temp.trip('fam', as_whom)), '42501 new row violates row-level security policy for table "trips"', 'trips: not added in the name of ' || as_whom) from unnest(array['owner', 'outsider', 'random']) as_whom;
select is(pg_temp.try('owner', pg_temp.trip('fam', 'member')), '42501 new row violates row-level security policy for table "trips"', 'trips: the owner cannot add one in the name of a member either');
select is(pg_temp.try('member', replace(pg_temp.trip('fam', 'member'), '{member}', 'null')), '42501 new row violates row-level security policy for table "trips"', 'trips: not added in nobody''s name');
select is(pg_temp.try('member', replace(replace(pg_temp.trip('fam', 'member'), '(source_id', '(' || col || ', source_id'), 'values (', 'values (' || val || ', ')), '42501 permission denied for table trips', 'trips: a client does not choose ' || col)
  from (values ('id', '{random}'), ('created_at', 'now()'), ('updated_at', 'now()')) v(col, val);

select is(pg_temp.try('member', pg_temp.trip('fam', 'member', 'member_trip', 'on conflict (created_by, source_id) do nothing')), '0', 'trips: the same source_id again adds nothing');
select matches(pg_temp.try('member', pg_temp.trip('fam', 'member', 'member_trip')), '^23505', 'trips: the same source_id twice is refused');
select is(pg_temp.try('owner', pg_temp.trip('fam', 'owner', 'member_trip')), '1', 'trips: another person may have the same source_id');
select is(pg_temp.try('member', pg_temp.trip('fam', 'member', 'member_trip', $$on conflict (created_by, source_id) do update set title = 'x'$$)), '1', 'trips: an upsert changes the own one');
select is(pg_temp.try('member', pg_temp.trip('fam', 'owner', 'owner_trip', $$on conflict (created_by, source_id) do update set title = 'x'$$)), '42501 new row violates row-level security policy for table "trips"', 'trips: an upsert does not reach that of another');
select matches(pg_temp.try('removed', pg_temp.trip('fam', 'removed', 'removed_trip', $$on conflict (created_by, source_id) do update set title = 'x'$$)), '^42501 new row violates row-level security', 'trips: an upsert does not reach a group they were removed from');
select matches(pg_temp.try('removed', replace(pg_temp.trip('home', 'removed', 'removed_trip', $$on conflict (created_by, source_id) do update set title = 'x'$$), '{home}', '(select id from public.groups)')), '^42501 new row violates row-level security', 'trips: nor when it names a group they are in');
select matches(pg_temp.try('removed', replace(pg_temp.trip('home', 'removed', 'removed_trip', 'on conflict (created_by, source_id) do update set group_id = excluded.group_id'), '{home}', '(select id from public.groups)')), '^42501 new row violates row-level security', 'trips: nor to pull their old trip out');
select is(pg_temp.try('member', pg_temp.trip('fam', 'member', 'member_trip', 'on conflict (created_by, source_id) do update set created_by = {owner}')), '42501 permission denied for table trips', 'trips: an upsert does not change created_by');
select is(pg_temp.try('member', pg_temp.trip('fam', 'member', 'member_trip', 'on conflict (created_by, source_id) do update set group_id = {other}')), '42501 new row violates row-level security policy for table "trips"', 'trips: an upsert does not move one into another group');

-- ---------- trips: update and delete
select is(pg_temp.try(who, format($$update public.trips set title = 'x', tile_id = 'TH-50', start_on = '2025-01-01', end_on = '2025-01-01', people = array['a'], stops = array['b'], note = 'n' where id = {%s}$$, trip)), n, format('trips: %s changes %s: %s', who, trip, n))
from (values ('owner', 'owner_trip', '1'), ('owner', 'member_trip', '1'), ('owner', 'removed_trip', '1'), ('owner', 'other_trip', '0'),
  ('member', 'member_trip', '1'), ('member', 'owner_trip', '0'), ('member', 'removed_trip', '0'), ('member', 'private_trip', '0'), ('member', 'other_trip', '0'),
  ('outsider', 'member_trip', '0'), ('outsider', 'other_trip', '1'), ('removed', 'removed_trip', '0'), ('removed', 'member_trip', '0')) v(who, trip, n);
select is(pg_temp.try(who, format('delete from public.trips where id = {%s}', trip)), n, format('trips: %s deletes %s: %s', who, trip, n))
from (values ('owner', 'owner_trip', '1'), ('owner', 'member_trip', '1'), ('owner', 'removed_trip', '1'), ('owner', 'other_trip', '0'),
  ('member', 'member_trip', '1'), ('member', 'owner_trip', '0'), ('member', 'removed_trip', '0'), ('member', 'private_trip', '0'), ('member', 'other_trip', '0'),
  ('outsider', 'member_trip', '0'), ('outsider', 'other_trip', '1'), ('removed', 'removed_trip', '0'), ('removed', 'member_trip', '0')) v(who, trip, n);
select is(pg_temp.try('removed', $$update public.trips set title = 'x'$$), '0', 'trips: a change that reads nothing does not reach the old group either');
select is(pg_temp.try('removed', 'delete from public.trips'), '0', 'trips: nor does such a delete');
select is(pg_temp.try('outsider', 'delete from public.trips where id = {member_trip} returning *'), '0', 'trips: returning gives an outsider nothing');
select is(pg_temp.try(who, format('update public.trips set %s where id = {member_trip}', change)), '42501 permission denied for table trips', format('trips: %s cannot set %s', who, change))
  from unnest(array['owner', 'member']) who, unnest(array['id = {random}', 'created_by = {owner}', $$source_id = 'x'$$, 'created_at = now()', $$updated_at = '2000-01-01'$$]) change;
select is(pg_temp.ask('member', $$update public.trips set title = 'x' where id = {member_trip} returning updated_at > created_at and updated_at > now()$$), 'true', 'trips: updated_at is the time of the change');

-- moving a trip
insert into public.members (group_id, user_id) values (pg_temp.id('other'), pg_temp.id('member')), (pg_temp.id('other'), pg_temp.id('owner'));
select is(pg_temp.try('member', 'update public.trips set group_id = {other} where id = {member_trip}'), '1', 'trips: the creator moves one to another group of theirs');
select is(pg_temp.try('owner', 'update public.trips set group_id = {lone} where id = {owner_trip}'), '1', 'trips: so does the owner with their own');
select is(pg_temp.try('owner', format('update public.trips set group_id = {%s} where id = {member_trip}', g)), '42501 only its creator may move a trip', 'trips: the owner does not move that of a member to ' || g) from unnest(array['lone', 'owner_home', 'other', 'random']) g;
select is(pg_temp.try('member', format('update public.trips set group_id = {%s} where id = {member_trip}', g)), '42501 new row violates row-level security policy for table "trips"', 'trips: not moved into a group they are not in: ' || g) from unnest(array['lone', 'owner_home', 'random']) g;
insert into public.members (group_id, user_id) values (pg_temp.id('other'), pg_temp.id('removed'));
select is(pg_temp.try('removed', 'update public.trips set group_id = {other} where id = {removed_trip}'), '0', 'trips: not moved out of a group they were removed from');
select is(pg_temp.try('removed', 'update public.trips set group_id = {other}'), '0', 'trips: not without a filter either');
delete from public.members where group_id = pg_temp.id('other') and user_id <> pg_temp.id('outsider');

-- ---------- what a trip may hold
select is(pg_temp.try('member', format('update public.trips set %s where id = {member_trip}', change)), '1', 'trips: fits: ' || left(change, 60)) from unnest(array[
  format('title = %L', repeat('ก', 200)), format('note = %L', repeat('😀', 5000)), $$start_on = '0001-01-01', end_on = '9999-12-31'$$,
  format('people = array_fill(%L::text, array[100])', repeat('ก', 100)), format('stops = array_fill(%L::text, array[100])', repeat('ก', 100))]) change;
select matches(pg_temp.try('member', format('update public.trips set %s where id = {member_trip}', change)), '^(23514|23502)', 'trips: refused: ' || left(change, 60)) from unnest(array[
  $$title = ''$$, format('title = %L', repeat('a', 201)), 'title = null', $$tile_id = ''$$, format('tile_id = %L', repeat('a', 21)), format('note = %L', repeat('a', 5001)), 'note = null',
  $$end_on = '2025-12-31'$$, $$end_on = 'infinity'$$, $$start_on = '-infinity'$$, $$start_on = '0044-03-15 BC'$$,
  'people = null', $$people = '{a,null}'$$, $$people = '{{a,b},{c,d}}'$$, 'people = array_fill(''a''::text, array[101])', format('people = array[%L]', repeat('a', 101)),
  'stops = null', $$stops = '{a,null}'$$, $$stops = '{{a,b},{c,d}}'$$, 'stops = array_fill(''a''::text, array[101])', format('stops = array[%L]', repeat('a', 101))]) change;
select is(pg_temp.try('member', pg_temp.trip('fam', 'member', repeat('ก', 100))), '1', 'trips: a source_id of 100 characters fits');
select matches(pg_temp.try('member', pg_temp.trip('fam', 'member', s)), '^23514', 'trips: refused source_id of length ' || length(s)) from unnest(array['', repeat('a', 101)]) s;

-- ---------- a group that exists and one that does not answer the same
select is(pg_temp.try('outsider', replace(sql, '{g}', '{fam}')), pg_temp.try('outsider', replace(sql, '{g}', '{random}')), 'same answer for a foreign and a random group: ' || left(sql, 70)) from unnest(array[
  pg_temp.trip('g', 'outsider'), pg_temp.trip('g', 'outsider', 'other_trip'), pg_temp.trip('g', 'outsider', 'new', 'on conflict do nothing'), pg_temp.trip('g', 'outsider', 'new', 'returning *'),
  pg_temp.trip('g', 'outsider', 'other_trip', 'on conflict (created_by, source_id) do update set group_id = excluded.group_id'), replace(pg_temp.trip('g', 'outsider'), '2026-01-02', '2020-01-01'),
  'update public.trips set group_id = {g} where id = {other_trip}', 'update public.trips set group_id = {g}',
  $$update public.groups set name = 'x' where id = {g}$$, 'delete from public.groups where id = {g}', 'select 1 from public.groups where id = {g}', 'select 1 from public.members where group_id = {g}', 'select 1 from public.trips where group_id = {g}',
  'select public.create_invite({g})', 'select public.revoke_invites({g})', 'select public.remove_member({g}, {member})', 'select public.remove_member({g}, {outsider})', 'select public.remove_member({g}, {owner})', 'select public.count_invites({g})', $$select public.delete_group({g}, '{}', '{}')$$]) sql;
select is(pg_temp.ask('outsider', 'select private.is_member({fam}) or private.is_owner({fam}) or private.is_member({random}) or private.is_owner({random})'), 'false', 'the helpers do not tell either');

-- ---------- create_group
select is(pg_temp.ask('member', $$select row_to_json(g)::jsonb - 'id' - 'created_at' = jsonb_build_object('name', 'new', 'color', 'orange', 'private', false, 'owner', {member}) from public.create_group('new', 'orange') g$$), 'true', 'create_group: returns the group, owned by the caller');
select matches(pg_temp.try('member', sql), '^(23514|23502)', 'create_group: refused: ' || left(sql, 60)) from unnest(array[
  $$select public.create_group('x', 'solo')$$, $$select public.create_group('x', 'red')$$, $$select public.create_group('x', null)$$, $$select public.create_group('', 'sky')$$, $$select public.create_group(null, 'sky')$$, format($$select public.create_group(%L, 'sky')$$, repeat('ก', 41))]) sql;
select is(pg_temp.try('second', $$select public.create_group('x', 'sky') from generate_series(1, 9)$$), '9', 'create_group: 10 with the private one');
select is(pg_temp.try('second', $$select public.create_group('x', 'sky') from generate_series(1, 10)$$), 'PGRST {"code":"too_many_groups","message":"too many groups"}', 'create_group: not 11');
select is(pg_temp.ask('second', $$select public.create_group('x', 'sky'); select count(*) from public.members m join public.groups g on g.id = m.group_id and g.name = 'x' where m.user_id = {second}$$), '1', 'create_group: the caller is a member');

-- ---------- invites
create temp table links (token text);
create function pg_temp.invite() returns text language plpgsql as $$
begin
  perform pg_temp.become('owner');
  return public.create_invite(pg_temp.id('fam'));
end $$;
grant select on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;
do $$ declare t text := pg_temp.invite(); begin
  perform set_config('role', 'postgres', true);
  insert into links values (t);
end $$;
select matches((select token from links), '^[A-Za-z0-9_-]{43}$', 'create_invite: 32 bytes as base64url');
select is((select count(*)::int from public.invites i, links where i.token_hash = sha256(token::bytea) and i.group_id = pg_temp.id('fam') and i.expires_at = now() + interval '7 days'), 1, 'create_invite: only the hash is stored, for 7 days');
select is(pg_temp.ask('owner', 'select public.create_invite({fam}) = public.create_invite({fam})'), 'false', 'create_invite: another one each time');
select is(pg_temp.try('owner', 'select public.create_invite({owner_home})'), '42501 not allowed', 'create_invite: never for a private group');
select is(pg_temp.try(who, format('select public.%s({fam})', f)), '42501 not allowed', f || ': refused for ' || who) from unnest(array['create_invite', 'revoke_invites']) f, unnest(array['member', 'outsider', 'removed']) who;
select is(pg_temp.ask('owner', 'select public.revoke_invites({fam}); select count(*) from public.invite_info(''live'')'), '0', 'revoke_invites: the link is dead');

select is(pg_temp.try('owner', 'select public.create_invite({fam}) from generate_series(1, 18)'), '18', 'create_invite: 20 live ones, the expired one does not count');
select is(pg_temp.try('owner', 'select public.create_invite({fam}) from generate_series(1, 19)'), 'PGRST {"code":"too_many_links","message":"too many links"}', 'create_invite: not 21');
select is(pg_temp.try('owner', 'select public.create_invite({lone}) from generate_series(1, 20)'), '20', 'create_invite: 20 for each group');
insert into public.invites (group_id, token_hash, expires_at) values (pg_temp.id('other'), sha256('elsewhere'), now());
do $$ begin perform pg_temp.invite(); perform set_config('role', 'postgres', true); end $$;
select is((select string_agg(encode(token_hash, 'hex'), ',') from public.invites where expires_at <= now() and group_id in (select id from ids)), encode(sha256('elsewhere'), 'hex'), 'create_invite: clears the expired ones of its group only');
insert into public.invites (group_id, token_hash, expires_at) values (pg_temp.id('fam'), sha256('expired'), now());

select is(pg_temp.ask(who, $$select group_name || '/' || inviter || '/' || member_count from public.invite_info('live')$$), 'fam/owner/3', 'invite_info: for ' || who) from unnest(array['anon', 'outsider', 'member']) who;
select is(pg_temp.try(who, sql), '0', 'invite_info: no row for ' || who || ': ' || sql) from unnest(array['anon', 'outsider']) who, unnest(array[
  $$select * from public.invite_info('expired')$$, $$select * from public.invite_info('wrong')$$, $$select * from public.invite_info('')$$, $$select * from public.invite_info(null)$$, $$select * from public.invite_info('%\x')$$,
  $$select * from public.invite_info(repeat('ก', 100000))$$]) sql;

select is(pg_temp.ask('outsider', $$select public.join_group('live') = {fam}$$), 'true', 'join_group: gives the group');
select is(pg_temp.ask('outsider', $$select public.join_group('live'); select public.join_group('live'); select count(*) from public.members where group_id = {fam}$$), '4', 'join_group: twice is once');
select is(pg_temp.ask('member', $$select public.join_group('live'); select joined_at::date from public.members where group_id = {fam} and user_id = {member}$$), '2026-01-02', 'join_group: a member stays as they were');
select is(pg_temp.try('outsider', format('select public.join_group(%L)', t)), 'PGRST {"code":"invite_not_found","message":"invite not found"}', 'join_group: refused: ' || coalesce(t, 'null')) from unnest(array['expired', 'wrong', '', null]) t;

-- ---------- remove_member
select is(pg_temp.ask('owner', $$select public.remove_member({fam}, {member}); select (select count(*) from public.members where group_id = {fam}) || '/' || (select count(*) from public.invite_info('live'))$$), '2/0', 'remove_member: the owner removes a member, and the links die');
select is(pg_temp.ask('member', $$select public.remove_member({fam}, {member}); select (select count(*) from public.trips) || '/' || (select count(*) from public.invite_info('live'))$$), '0/1', 'remove_member: a member leaves, and the links live');
select is(pg_temp.try(who, format('select public.remove_member({fam}, {%s})', whom)), '42501 not allowed', format('remove_member: %s cannot remove %s', who, whom))
  from (values ('owner', 'owner'), ('member', 'owner'), ('member', 'second'), ('outsider', 'member'), ('outsider', 'outsider'), ('removed', 'member'), ('removed', 'removed')) v(who, whom);
select is(pg_temp.try('owner', 'select public.remove_member({owner_home}, {owner})'), '42501 not allowed', 'remove_member: nobody leaves their private group');

-- ---------- count_invites
select is(pg_temp.ask('owner', 'select public.count_invites({fam}) || ''/'' || public.count_invites({lone}) || ''/'' || public.count_invites({owner_home})'), '3/0/0', 'count_invites: the live ones of that group; the expired one does not count');
select is(pg_temp.ask('owner', 'select public.create_invite({fam}); select public.count_invites({fam})'), '4', 'count_invites: goes up with each link');
select is(pg_temp.ask('owner', 'select public.create_invite({fam}); select public.revoke_invites({fam}); select public.count_invites({fam})'), '0', 'count_invites: and to none');
select is(pg_temp.try(who, 'select public.count_invites({fam})'), '42501 not allowed', 'count_invites: refused for ' || who) from unnest(array['member', 'outsider', 'removed']) who;
select is(pg_temp.try('owner', 'select public.count_invites(null)'), '42501 not allowed', 'count_invites: refused for no group');

-- ---------- invited_to
select is(pg_temp.ask(who, $$select public.invited_to('live') = {fam}$$), 'true', 'invited_to: tells the group to its ' || who) from unnest(array['owner', 'member']) who;
select is(pg_temp.ask(who, $$select public.invited_to('live')$$), 'null', 'invited_to: tells nothing to ' || who) from unnest(array['outsider', 'removed']) who;
select is(pg_temp.ask('member', format('select public.invited_to(%L)', t)), 'null', 'invited_to: nothing for ' || coalesce(t, 'null')) from unnest(array['expired', 'wrong', '', null]) t;
select is(pg_temp.ask('outsider', $$select public.invited_to('live'); select count(*) from public.members where group_id = {fam}$$), '0', 'invited_to: joins nobody');

-- ---------- delete_group
create function pg_temp.delete_fam(trips text, people text) returns text language sql as $$ select format('select public.delete_group({fam}, array[%s]::uuid[], array[%s]::uuid[])', trips, people) $$;
create temp table shown as select '{owner_trip}, {member_trip}, {removed_trip}'::text as trips, '{owner}, {member}, {second}'::text as people;
select is(pg_temp.ask('owner', pg_temp.delete_fam(trips, people)), 'true', 'delete_group: with exactly what was shown') from shown;
select is(pg_temp.ask('owner', pg_temp.delete_fam('{removed_trip}, {member_trip}, {owner_trip}, {owner_trip}', '{second}, {owner}, {member}')), 'true', 'delete_group: in any order');
select is(pg_temp.ask('owner', pg_temp.delete_fam(trips, people) || '; select (select count(*) from public.groups where id = {fam}) || ''/'' || (select count(*) from public.trips) || ''/'' || (select count(*) from public.groups)'), '0/1/2', 'delete_group: takes its trips along and nothing else') from shown;
select is(pg_temp.ask('member', 'select count(*) from public.trips'), '3', 'delete_group: undone by the test');
select is(pg_temp.ask('owner', pg_temp.delete_fam(t, p) || '; select count(*) from public.trips where group_id = {fam}'), '3', 'delete_group: nothing is deleted: ' || what) from shown, lateral (values
  ('a trip more', '{owner_trip}, {member_trip}', people), ('a trip fewer', trips || ', {random}', people), ('another trip', '{owner_trip}, {member_trip}, {random}', people), ('no trips', '', people), ('trips null', 'null', people),
  ('a person more', trips, '{owner}, {member}'), ('a person fewer', trips, people || ', {outsider}'), ('another person', trips, '{owner}, {member}, {outsider}'), ('no people', trips, ''), ('people null', trips, 'null')) v(what, t, p);
select is(pg_temp.ask('owner', 'select public.delete_group({fam}, null, null)'), 'false', 'delete_group: null is not what was shown');
select is(pg_temp.try(who, pg_temp.delete_fam(trips, people)), '42501 not allowed', 'delete_group: refused for ' || who) from shown, unnest(array['member', 'second', 'outsider', 'removed']) who;
select is(pg_temp.try('owner', 'select public.delete_group({owner_home}, array[{private_trip}]::uuid[], array[{owner}]::uuid[])'), '42501 not allowed', 'delete_group: never a private one');

-- ---------- signed out, and the functions that are not for clients
select matches(pg_temp.try('anon', sql), '^42501 permission denied for (function|schema)', 'signed out: ' || sql) from unnest(array[
  $$select public.create_group('x', 'sky')$$, 'select public.create_invite({fam})', 'select public.revoke_invites({fam})', $$select public.join_group('live')$$, 'select public.remove_member({fam}, {member})',
  'select public.count_invites({fam})', $$select public.invited_to('live')$$, 'select public.delete_group({fam}, null, null)',
  'select private.is_member({fam})', 'select private.is_owner({fam})', 'select private.delete_account({member})']) sql;
select is(pg_temp.try(who, format('select private.%s', f)), '42501 permission denied for function ' || split_part(f, '(', 1), format('%s cannot call %s', who, f))
  from unnest(array['owner', 'member', 'outsider']) who, unnest(array['delete_account({member})', 'make_account({member})', 'lets_in({fam})', 'is_stranger({member})', 'new_account()', 'trip_changed()', 'check_trip_limit()', 'check_photo_limit()', 'file_added()', 'photo_deleted()', 'clean_names()', $$clean_name('x')$$, $$given_name('{}')$$]) f;
-- tables of the caller's own must not stand in for the real ones
select is(pg_temp.ask('outsider', $$create temp table members as select {fam} as group_id, {outsider} as user_id; create temp table groups as select {fam} as id, {outsider} as owner, false as private;
  set local search_path = pg_temp, public; select private.is_member({fam}) or private.is_owner({fam}) or exists (select 1 from public.trips where group_id = {fam})$$), 'false', 'search_path: no way in');
select is(pg_temp.try('outsider', $$create temp table groups as select {fam} as id, {outsider} as owner, false as private; set local search_path = pg_temp, public; select public.create_invite({fam})$$), '42501 not allowed', 'search_path: no invite');
select is(pg_temp.try('outsider', $$create temp table groups as select {fam} as id, {outsider} as owner, false as private; set local search_path = pg_temp, public; select public.delete_group({fam}, '{}', '{}')$$), '42501 not allowed', 'search_path: no deletion');

-- ---------- at most 1,000 trips in a group
insert into public.trips (source_id, group_id, created_by, title, tile_id, start_on, end_on, people, stops, note)
  select 'n' || n, pg_temp.id('lone'), pg_temp.id('owner'), 't', 'TH-10', '2026-01-01', '2026-01-01', '{}', '{}', '' from generate_series(1, 999) n;
select is(pg_temp.try('owner', pg_temp.trip('lone', 'owner')), '1', 'limit: the 1,000th fits');
select is(pg_temp.try('owner', pg_temp.trip('lone', 'owner', 'a') || replace(split_part(pg_temp.trip('lone', 'owner', 'b'), 'values', 2), '(''b''', ', (''b''')), 'PGRST {"code":"group_full","message":"group is full"}', 'limit: two at once do not');
insert into public.trips (source_id, group_id, created_by, title, tile_id, start_on, end_on, people, stops, note) select 'last', group_id, created_by, title, tile_id, start_on, end_on, people, stops, note from public.trips where source_id = 'n1' and group_id = pg_temp.id('lone');
select is(pg_temp.try('owner', pg_temp.trip('lone', 'owner')), 'PGRST {"code":"group_full","message":"group is full"}', 'limit: no 1,001st');
select is(pg_temp.try('owner', 'update public.trips set group_id = {lone} where id = {owner_trip}'), 'PGRST {"code":"group_full","message":"group is full"}', 'limit: none moved in');
select is(pg_temp.try('owner', pg_temp.trip('lone', 'owner', 'last', 'on conflict (created_by, source_id) do nothing')), '0', 'limit: a repeated save is no error in a full group');
select is(pg_temp.try('owner', $$update public.trips set title = 'x' where group_id = {lone}$$), '1000', 'limit: a full group can be edited');
select is(pg_temp.try('outsider', pg_temp.trip('lone', 'outsider')), '42501 new row violates row-level security policy for table "trips"', 'limit: an outsider does not learn that a group is full');

-- ---------- sign-up
create temp table signups (n serial, meta jsonb, name text);
insert into signups (meta, name) values
  ('{"full_name": "สมชาย ใจดี"}', 'สมชาย ใจดี'), ('{"name": "Ann"}', 'Ann'), ('{"full_name": "  ", "name": "Ann"}', 'Ann'), ('{"full_name": 5, "name": "Ann"}', 'Ann'),
  (null, 'ไม่มีชื่อ'), ('{}', 'ไม่มีชื่อ'), ('[]', 'ไม่มีชื่อ'), ('"x"', 'ไม่มีชื่อ'), ('null', 'ไม่มีชื่อ'), ('{"full_name": null}', 'ไม่มีชื่อ'), ('{"full_name": ""}', 'ไม่มีชื่อ'), ('{"full_name": " \n\t\u00a0\u3000"}', 'ไม่มีชื่อ'),
  ('{"full_name": 5}', 'ไม่มีชื่อ'), ('{"full_name": true}', 'ไม่มีชื่อ'), ('{"full_name": ["a"]}', 'ไม่มีชื่อ'), ('{"full_name": {"a": 1}}', 'ไม่มีชื่อ'),
  ('{"full_name": "\u200b\u200d\u202e\ufeff\u3164"}', 'ไม่มีชื่อ'), ('{"full_name": "\u0001A\u202en\u200bn\n B\u0007"}', 'Ann B'), ('{"full_name": "''; drop table x; --%s"}', '''; drop table x; --%s'),
  (jsonb_build_object('full_name', repeat('ก', 41)), repeat('ก', 40)), (jsonb_build_object('full_name', repeat('😀', 1000000)), repeat('😀', 40)),
  (jsonb_build_object('full_name', repeat('ก', 39) || ' ขค'), repeat('ก', 39)),
  (jsonb_build_object('full_name', repeat('ก', 38) || 'ที่'), repeat('ก', 38)), -- a vowel and a tone mark on the 39th letter
  (jsonb_build_object('full_name', repeat('ก', 39) || 'น้ำ'), repeat('ก', 39)), (jsonb_build_object('full_name', repeat('ก', 39) || 'เก'), repeat('ก', 39)),
  (jsonb_build_object('full_name', repeat('ก', 38) || '👨‍👩‍👧'), repeat('ก', 38)), (jsonb_build_object('full_name', repeat('ก', 39) || '🇹🇭'), repeat('ก', 39)), (jsonb_build_object('full_name', repeat('ก', 39) || '👍🏽'), repeat('ก', 39)),
  (jsonb_build_object('full_name', repeat(U&'\fe0f', 40) || 'a', 'name', 'Ann'), 'Ann'),
  (jsonb_build_object('full_name', repeat('ก', 38) || '👍🏽x'), repeat('ก', 38) || '👍🏽'), (jsonb_build_object('full_name', 'e' || repeat(E'\u0301', 60)), 'ไม่มีชื่อ');
insert into auth.users (id, email, raw_user_meta_data) select md5('signup' || n)::uuid, 'signup' || n || '@example.test', meta from signups;
select is((select p.name from public.profiles p where p.id = md5('signup' || n)::uuid), s.name, 'sign-up: name from ' || coalesce(left(meta::text, 60), 'nothing')) from signups s order by n;
select is((select count(*)::int from signups s join public.groups g on g.owner = md5('signup' || n)::uuid and g.private and g.name = 'ส่วนตัว' and g.color = 'solo' join public.members m on m.group_id = g.id and m.user_id = g.owner), (select count(*)::int from signups), 'sign-up: everyone gets their private group');
-- whatever goes wrong inside, the sign-up itself goes through
alter table public.groups add constraint broken check (name <> 'ส่วนตัว') not valid;
set local client_min_messages = error; -- it warns the administrator
select lives_ok($$insert into auth.users (id, email) values (md5('unlucky')::uuid, 'unlucky@example.test')$$, 'sign-up: never fails');
reset client_min_messages;
alter table public.groups drop constraint broken;

-- the repair: 'unlucky' has a sign-in and nothing else
insert into ids values ('unlucky', md5('unlucky')::uuid);
select matches(pg_temp.try('unlucky', $$select public.create_group('x', 'sky')$$), '^23503', 'ensure_account: without it no group can be made');
update auth.users set raw_user_meta_data = '{"full_name": "Lucky"}' where id = pg_temp.id('unlucky');
select is(pg_temp.ask('unlucky', $$select public.ensure_account(); select public.ensure_account(); select (select string_agg(name, ',') from public.profiles) || '/' || string_agg(g.name || g.color || g.private || (g.owner = {unlucky}) || (select count(*) from public.members), ',') from public.groups g$$),
  'Lucky/ส่วนตัวsolotruetrue1', 'ensure_account: makes the profile and the private group, once');
insert into public.profiles (id, name) values (pg_temp.id('unlucky'), 'Mine');
select is(pg_temp.ask('unlucky', $$select public.ensure_account(); select (select name from public.profiles) || '/' || count(*) from public.groups$$), 'Mine/1', 'ensure_account: a profile that is there stays, a missing group comes');
delete from public.profiles where id = pg_temp.id('unlucky');
select is(pg_temp.ask('member', $$update public.profiles set name = 'Changed' where id = {member}; select public.ensure_account(); select (select name from public.profiles where id = {member}) || '/' || count(*) from public.groups where private$$), 'Changed/1', 'ensure_account: changes nothing of a whole account');
select matches(pg_temp.try('anon', 'select public.ensure_account()'), '^42501 permission denied for function', 'ensure_account: not signed out');
insert into ids values ('ghost', gen_random_uuid());
select is(pg_temp.try('ghost', 'select public.ensure_account()'), '42501 not allowed', 'ensure_account: nothing for an account that is gone');

-- ---------- who may sign up
delete from private.allowed_emails; -- of whoever uses this database
insert into private.allowed_emails (email, note) values (E' \u200bAnna.B+x@Example.TEST\u00a0\n', 'sister');
select is((select email || '/' || note from private.allowed_emails), 'anna.b+x@example.test/sister', 'allow list: an address is kept in lower case and trimmed');
update private.allowed_emails set email = E'\tANNA@example.test ';
select is((select email from private.allowed_emails), 'anna@example.test', 'allow list: also when it is changed');
select throws_ok('insert into private.allowed_emails values (''Anna@example.test'')', '23505', null, 'allow list: an address is there once');
select throws_ok(format('insert into private.allowed_emails values (%L)', given), '23514', null, format('allow list: refuses %s', to_json(given)))
  from unnest(array['', ' ', 'anna', '@example.test', 'anna@', 'anna@example', 'a b@example.test', 'a@example.test, b@example.test', 'Anna <anna@example.test>', 'mailto:anna@example.test', 'annа@example.test', U&'ann\0430@example.test', U&'\212Aim@example.test', U&'kim@example.te\017ft', U&'anna@example.test\200d']) given;
insert into private.allowed_emails values ('kim@example.test');
-- What the sign-in server asks with once Google has answered. sent: the address in its own lower case, in which the Kelvin sign is a k
create function pg_temp.asks(mail text, verified text default 'true', provider text default 'google', sent text default null) returns jsonb language sql as $$
  select jsonb_build_object('metadata', '{"name": "before-user-created"}'::jsonb, 'user', jsonb_build_object('email', coalesce(sent, lower(mail)), 'app_metadata', jsonb_build_object('provider', provider), 'user_metadata', jsonb_build_object('email', mail, 'email_verified', verified::boolean)))
$$;
select is(private.allow_listed(pg_temp.asks(mail)), '{}', 'sign-up: open to ' || mail) from unnest(array['anna@example.test', 'Anna@Example.test']) mail;
select is(private.allow_listed(event), '{"error": {"http_code": 422, "message": "email_not_allowed"}}', 'sign-up: closed to ' || what) from (values
  ('an address that is not listed', pg_temp.asks('x@example.test')), ('one that only contains a listed one', pg_temp.asks('xanna@example.test')), ('a pattern', pg_temp.asks('%')),
  ('an empty address', pg_temp.asks('')), ('no address', pg_temp.asks(null)), ('an address Google has not confirmed', pg_temp.asks('anna@example.test', 'false')), ('one of which it says nothing', pg_temp.asks('anna@example.test', null)),
  ('one that only looks listed in lower case', pg_temp.asks(U&'\212Aim@example.test', sent => 'kim@example.test')), ('one that differs from what Google wrote', pg_temp.asks('x@example.test', sent => 'anna@example.test')), ('the other way round', pg_temp.asks('anna@example.test', sent => 'x@example.test')), ('one Google did not write', pg_temp.asks('anna@example.test') #- '{user,user_metadata,email}'),
  ('one that was only typed', pg_temp.asks('anna@example.test', 'true', 'email')), ('one of no provider', pg_temp.asks('anna@example.test', 'true', null)),
  ('nothing', null), ('null', 'null'), ('{}', '{}'), ('a list', '[{"user": {"email": "anna@example.test"}}]'), ('a text', '"anna@example.test"'), ('a user that is a text', '{"user": "anna@example.test"}'), ('an address in a list', jsonb_set(pg_temp.asks(''), '{user,email}', '["anna@example.test"]'))) v(what, event);
alter table private.allowed_emails rename to elsewhere;
set local client_min_messages = error; -- it warns the administrator
select is(private.allow_listed(pg_temp.asks('anna@example.test')), '{"error": {"http_code": 500, "message": "allow_list_failed"}}', 'sign-up: closed when the list cannot be read');
reset client_min_messages;
alter table private.elsewhere rename to allowed_emails;
select is(pg_temp.try(who, sql), '42501 permission denied for ' || what, format('allow list: %s: %s', who, sql)) from (values
  ('owner', 'select 1 from private.allowed_emails', 'table allowed_emails'), ('owner', 'insert into private.allowed_emails values (''x@example.test'')', 'table allowed_emails'),
  ('owner', 'update private.allowed_emails set email = ''x@example.test''', 'table allowed_emails'), ('owner', 'delete from private.allowed_emails', 'table allowed_emails'), ('owner', 'select private.allow_listed(''{}'')', 'function allow_listed'),
  ('anon', 'select 1 from private.allowed_emails', 'schema private'), ('anon', 'select private.allow_listed(''{}'')', 'schema private')) v(who, sql, what);

-- ---------- signing up by a link of the owner of the app
insert into public.invites (group_id, token_hash, expires_at) values (pg_temp.id('other'), sha256('others'), now() + interval '1 minute');
create function pg_temp.stranger(who text) returns void language sql as $$
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values (md5(who)::uuid, who || '@example.test', '{"provider": "google"}', jsonb_build_object('full_name', who));
  insert into ids values (who, md5(who)::uuid) on conflict do nothing
$$;
select pg_temp.stranger('stranger');
insert into private.allowed_emails values ('listed@example.test');
select pg_temp.stranger('listed');
create function pg_temp.not_invited() returns text language sql as $$ select 'PGRST {"code":"not_invited","message":"not invited"}' $$;
select is((select string_agg(name, ',') from public.profiles where id in (pg_temp.id('stranger'), pg_temp.id('listed'))), 'listed', 'by link: Google brings a sign-in only, who is listed gets the account at once');
select is(pg_temp.try('stranger', 'select public.ensure_account()'), pg_temp.not_invited(), 'by link: a stranger gets no account by asking');
select is(pg_temp.try('stranger', 'select public.join_group(''live'')'), pg_temp.not_invited(), 'by link: nor by a link while nobody may invite');
select is(private.allow_listed(pg_temp.asks('new@example.test')), '{"error": {"http_code": 422, "message": "email_not_allowed"}}', 'by link: and new ones are kept out');
insert into private.allowed_emails (email, may_invite) select email, true from auth.users where id = pg_temp.id('owner');
select is(private.allow_listed(pg_temp.asks('new@example.test')), '{}', 'by link: open while a link of the owner of the app is alive');
select is(private.allow_listed(event), '{"error": {"http_code": 422, "message": "email_not_allowed"}}', 'by link: closed all the same to ' || what) from (values
  ('an address Google has not confirmed', pg_temp.asks('new@example.test', 'false')), ('one that was only typed', pg_temp.asks('new@example.test', 'true', 'email')), ('no address', pg_temp.asks(null)), ('an empty one', pg_temp.asks('')),
  ('one that only looks listed in lower case', pg_temp.asks(U&'\212Aim@example.test', sent => 'kim@example.test')), ('nothing', null)) v(what, event);
select is(pg_temp.ask('stranger', format('select concat_ws('','', %s)', string_agg(format('(select count(*) from public.%I)', t), ', '))), '0,0,0,0,0', 'by link: a stranger reads nothing') from unnest(array['profiles', 'groups', 'members', 'trips', 'photos']) t;
select matches(pg_temp.try('stranger', sql), '^(42501|23503)', 'by link: a stranger may not: ' || sql) from unnest(array[$$select public.create_group('x', 'sky')$$, 'select public.create_invite({fam})',
  $$insert into public.trips (source_id, group_id, created_by, title, tile_id, start_on, end_on, people, stops, note) values ('s', {fam}, {stranger}, 't', 'TH-10', '2026-01-01', '2026-01-02', '{}', '{}', '')$$]) sql;
select is(pg_temp.try('stranger', 'select public.ensure_account()'), pg_temp.not_invited(), 'by link: a stranger still gets no account by asking');
select is(pg_temp.try('stranger', format('select public.join_group(%L)', t)), answer, 'by link: a stranger is refused with ' || t) from (values ('others', pg_temp.not_invited()),
  ('expired', 'PGRST {"code":"invite_not_found","message":"invite not found"}'), ('wrong', 'PGRST {"code":"invite_not_found","message":"invite not found"}')) v(t, answer);
select is(pg_temp.ask('stranger', $$select public.join_group('live'); select public.join_group('live'); select public.ensure_account(); select (select name from public.profiles where id = {stranger}) || '/' || string_agg(name, ',' order by name) from public.groups$$), 'stranger/fam,ส่วนตัว', 'by link: the account and the group come together, once');
select is(pg_temp.ask('member', $$select public.join_group('others') = {other}$$), 'true', 'by link: who has an account uses the links of everybody');
delete from public.invites where group_id in (select id from public.groups where owner = pg_temp.id('owner'));
select is(private.allow_listed(pg_temp.asks('new@example.test')), '{"error": {"http_code": 422, "message": "email_not_allowed"}}', 'by link: closed again once the links are revoked, those of others do not count');
select is_empty(format('select private.delete_account(%L)', pg_temp.id('stranger')), 'by link: a stranger can be deleted');
do $$ begin perform private.delete_account(pg_temp.id('listed')); end $$;
delete from ids where key in ('stranger', 'listed');
delete from public.invites where token_hash = sha256('others');
insert into public.invites (group_id, token_hash, expires_at) values (pg_temp.id('fam'), sha256('live'), now() + interval '1 minute');
delete from private.allowed_emails where may_invite or email = 'listed@example.test';

-- ---------- photos: whoever reads the trip sees them, whoever may change it adds and removes them
insert into ids select k, gen_random_uuid() from unnest(array['p_owner', 'p_member', 'p_removed', 'p_other', 'p_private', 'p_new']) k;
create function pg_temp.photo(trip text, by_whom text, extra text default '', id text default 'p_new') returns text language sql as $$
  select format('insert into public.photos (id, trip_id, uploaded_by, width, height) values ({%s}, {%s}, {%s}, 1600, 1200) %s', id, trip, by_whom, extra)
$$;
do $$ begin execute pg_temp.fill((select string_agg(pg_temp.photo(t, u, '', p), ';') from (values ('p_owner', 'owner_trip', 'owner'), ('p_member', 'member_trip', 'member'), ('p_removed', 'removed_trip', 'removed'), ('p_other', 'other_trip', 'outsider'), ('p_private', 'private_trip', 'owner')) v(p, t, u))); end $$;
select is(pg_temp.ask(who, 'select count(*) from public.photos'), n, 'photos: those of the trips that they see, for ' || who) from (values ('owner', '4'), ('member', '3'), ('second', '3'), ('outsider', '1'), ('removed', '0')) v(who, n);
select is(pg_temp.try('anon', sql), '42501 permission denied for table photos', 'photos: signed out: ' || sql) from unnest(array['select 1 from public.photos', 'delete from public.photos', 'insert into public.photos (id) values ({p_new})']) sql;
-- who may change a trip under the policies of trips, one by one: a photo follows exactly that
create temp table rights as select who, trip, pg_temp.try(who, format('update public.trips set title = title where id = {%s}', trip)) as may
  from unnest(array['owner', 'member', 'second', 'outsider', 'removed']) who, unnest(array['owner_trip', 'member_trip', 'removed_trip', 'other_trip', 'private_trip']) trip;
select is((select string_agg(who || ' ' || trip, ', ' order by who, trip) from rights where may = '1'), 'member member_trip, outsider other_trip, owner member_trip, owner owner_trip, owner private_trip, owner removed_trip', 'photos: who may change which trip');
select is(pg_temp.try(who, pg_temp.photo(trip, who)), case may when '1' then '1' else '42501 new row violates row-level security policy for table "photos"' end, format('photos: %s adds to %s: %s', who, trip, may)) from rights;
select is(pg_temp.try(who, format('delete from public.photos where trip_id = {%s}', trip)), may, format('photos: %s removes from %s: %s', who, trip, may)) from rights;
select is(pg_temp.try('owner', pg_temp.photo('owner_trip', 'member')), '42501 new row violates row-level security policy for table "photos"', 'photos: nobody adds one in the name of another');
select is(pg_temp.try('owner', 'update public.photos set trip_id = {member_trip}'), '42501 permission denied for table photos', 'photos: none is moved to another trip');
select is(pg_temp.try('owner', pg_temp.photo('owner_trip', 'owner', 'on conflict (id) do nothing', 'p_owner')), '0', 'photos: a repeated one adds nothing');
select matches(pg_temp.try('owner', replace(pg_temp.photo('owner_trip', 'owner'), '1200)', n || ')')), '^23514', 'photos: no side of ' || n) from unnest(array['0', '-1', '1601']) n;

-- the files, as the storage server asks for its clients
create function pg_temp.file(photo text, over text default '') returns text language sql as $$ select trip_id || '/' || id || over || '.jpg' from public.photos where id = pg_temp.id(photo) $$;
create function pg_temp.upload(name text) returns text language sql as $$ select format('insert into storage.objects (bucket_id, name, owner, owner_id) values (''photos'', %L, auth.uid(), auth.uid())', name) $$;
create function pg_temp.as_server(what text, sql text) returns text language sql as $$ select format('set local storage.operation = %L; set local storage.allow_delete_query = true; ', 'storage.object.' || what) || sql $$;
select is(pg_temp.try('member', pg_temp.upload(pg_temp.file('p_member', over))), '1', 'files: the two of a photo') from unnest(array['', '-s']) over;
select matches(pg_temp.try(who, pg_temp.upload(name)), '^42501', format('files: %s may not upload %s', who, name)) from (
  select who, pg_temp.file(p) from (values ('owner', 'p_member'), ('second', 'p_member'), ('outsider', 'p_member'), ('removed', 'p_removed'), ('anon', 'p_member'), ('member', 'p_owner'), ('member', 'p_other'), ('member', 'p_private')) v(who, p)
  union all select 'member', n from unnest(array['x.jpg', '', pg_temp.file('p_member', '-m'), pg_temp.file('p_member') || '.jpg', upper(pg_temp.file('p_member')), '/' || pg_temp.file('p_member'), 'a/' || pg_temp.file('p_member'), pg_temp.file('p_member') || E'\n',
    pg_temp.id('owner_trip') || '/' || pg_temp.id('p_member') || '.jpg', pg_temp.id('member_trip') || '/' || pg_temp.id('p_new') || '.jpg', repeat('-', 36) || '/' || repeat('-', 36) || '.jpg']) n) v(who, name);
insert into storage.objects (bucket_id, name, owner, owner_id) select 'photos', pg_temp.file(p, over), pg_temp.id('member'), pg_temp.id('member')::text from unnest(array['p_owner', 'p_member', 'p_removed', 'p_other', 'p_private']) p, unnest(array['', '-s']) over;
create temp view files as select o.* from storage.objects o where o.bucket_id = 'photos' and o.name in (select pg_temp.file(key, over) from ids, unnest(array['', '-s']) over where key like 'p\_%');
select is((select format('%s %s', count(*), count(owner) + count(owner_id)) from files), '10 0', 'files: do not keep who brought them');
select matches(pg_temp.try('member', pg_temp.upload(pg_temp.file('p_member')) || $$ on conflict (bucket_id, name) do update set metadata = '{}'$$), '^42', 'files: none is written over');
select is(pg_temp.try('member', 'update storage.objects set name = name'), '0', 'files: none is renamed');
select is(pg_temp.ask(who, pg_temp.as_server('get_authenticated', 'select count(*) from storage.objects')), n, 'files: loaded by who sees the trip: ' || who) from (values ('owner', '8'), ('member', '6'), ('second', '6'), ('outsider', '2'), ('removed', '0'), ('anon', '0')) v(who, n);
-- The CDN of the hosted project asks for this before every load, and gives no file without it. The name comes without "storage.", and there is no CDN here.
select is(pg_temp.ask(who, replace(pg_temp.as_server('get_authenticated_info', 'select count(*) from storage.objects'), 'storage.object.', 'object.')), n, 'files: found by the CDN for who sees the trip: ' || who) from (values ('owner', '8'), ('member', '6'), ('second', '6'), ('outsider', '2'), ('removed', '0'), ('anon', '0')) v(who, n);
select is(pg_temp.ask('owner', pg_temp.as_server(what, 'select count(*) from storage.objects')), '0', 'files: no ' || what) from unnest(array['list', 'list_v2', 'sign', 'sign_many', 'copy', 'move', 'info_authenticated', 'delete']) what;
select is(pg_temp.ask('owner', 'select count(*) from storage.objects'), '0', 'files: and nothing outside of the storage server');
select is(pg_temp.try(who, pg_temp.as_server('delete_many', format('delete from storage.objects where name like %L', pg_temp.id(trip) || '/%'))), case may when '1' then '2' else '0' end, format('files: %s removes from %s: %s', who, trip, may)) from rights;

select matches(pg_temp.try('owner', sql), '^23503 the files of this photo are still in the bucket', 'files: stay with their rows: ' || sql) from unnest(array['delete from public.photos where id = {p_owner}', 'delete from public.trips where id = {owner_trip}', 'delete from public.groups where id = {fam}', pg_temp.delete_fam('{owner_trip}, {member_trip}, {removed_trip}', '{owner}, {member}, {second}')]) sql;
select is(pg_temp.ask('member', 'select string_agg(public.uploaded(p)::text, '','') from public.photos p'), 'true,true,true', 'uploaded: both files are there');
set local storage.allow_delete_query = true;
delete from storage.objects where bucket_id = 'photos' and name = pg_temp.file('p_member', '-s');
select is(pg_temp.ask('second', 'select public.uploaded(p) from public.photos p where id = {p_member}'), 'false', 'uploaded: one of the files is missing');
select matches(pg_temp.try('owner', 'delete from public.photos where id = {p_member}'), '^23503', 'files: one of two is enough to stay');
delete from storage.objects where bucket_id = 'photos' and name in (select name from files);
select is(pg_temp.try('owner', sql), '1', 'photos: without files they go along: ' || sql) from unnest(array['delete from public.photos where id = {p_removed}', 'delete from public.trips where id = {member_trip}', 'delete from public.groups where id = {fam}']) sql;

create function pg_temp.many(trip text, n int) returns text language sql as $$ select format('insert into public.photos (id, trip_id, uploaded_by, width, height) select gen_random_uuid(), {%s}, {owner}, 1, 1 from generate_series(1, %s)', trip, n) $$;
select is(pg_temp.try('owner', pg_temp.many('owner_trip', n)), answer, 'photos: ' || n || ' more on a trip that has one')
  from (values (9, '9'), (10, 'PGRST {"code":"trip_photos_full","message":"trip has 10 photos"}')) v(n, answer);
insert into public.photos (id, trip_id, uploaded_by, width, height) select gen_random_uuid(), t.id, pg_temp.id('owner'), 1, 1 from (select id from public.trips where group_id = pg_temp.id('lone') limit 29) t, generate_series(1, 10);
select is(pg_temp.try('owner', pg_temp.many('member_trip', n)), answer, 'photos: ' || n || ' more for a person who has 292')
  from (values (8, '8'), (9, 'PGRST {"code":"too_many_photos","message":"person has 300 photos"}')) v(n, answer);
delete from public.photos where trip_id in (select id from public.trips where group_id = pg_temp.id('lone')) or id in (select id from ids);
select is((select format('%s %s %s', public, file_size_limit, allowed_mime_types) from storage.buckets where id = 'photos'), 'f 1048576 {image/jpeg}', 'files: a private bucket with its limits');

-- ---------- guards
select is_empty($$select c.oid::regclass from pg_class c where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and c.relkind in ('r', 'p', 'v', 'm', 'f') and not c.relrowsecurity$$, 'guard: every table has RLS, in private too');
select is_empty($$select p.oid::regprocedure from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prosecdef and not coalesce(p.proconfig @> array['search_path=""'], false)$$, 'guard: every security definer function has an empty search_path');
select is_empty($$select p.oid::regprocedure from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and a.grantee = 0$$, 'guard: no function is executable by public');
select is_empty($$select c.conrelid::regclass, c.conname from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace
  and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])$$, 'guard: every foreign key has an index');
-- The rest API gives the planner's estimate to whoever asks (Prefer: count=planned), and statistics put titles and group ids of others into it.
analyze public.profiles, public.groups, public.members, public.invites, public.trips, public.photos;
select is_empty($$select tablename, attname from pg_stats where schemaname = 'public'$$, 'guard: no statistics are kept of what people wrote');
select is_empty($$select a.attrelid::regclass, a.attname from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'm') and a.attnum > 0 and not a.attisdropped and a.attstattarget is distinct from 0$$, 'guard: nor will be of a column added later');
-- All that anyone but the owner may do, PUBLIC as well; whoever changes this list has to mean it. Of other schemas what a migration made there: the platform's own is owned by its roles.
create temp view ours as
  select c.oid, c.relname::text as name, c.relowner as owner, c.relacl as acl, 'pg_class'::regclass as kind from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'private') or (c.relowner = to_regrole('postgres') and n.nspname !~ '^(pg_|information_schema)')
  union all select p.oid, p.oid::regprocedure::text, p.proowner, coalesce(p.proacl, acldefault('f', p.proowner)), 'pg_proc'::regclass from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') or (p.proowner = to_regrole('postgres') and n.nspname !~ '^(pg_|information_schema)');
select results_eq($$select v collate "C" from (
  select coalesce(r.rolname, 'PUBLIC') || ' ' || a.privilege_type || ' ' || o.name || coalesce('.' || a.col, '') from ours o
    cross join lateral (select null as col, x.* from aclexplode(o.acl) x union all select t.attname, x.* from pg_attribute t, aclexplode(t.attacl) x where o.kind = 'pg_class'::regclass and t.attrelid = o.oid) a
    left join pg_roles r on r.oid = a.grantee
    where a.grantee <> o.owner and not exists (select 1 from pg_depend d where d.classid = o.kind and d.objid = o.oid and d.deptype = 'e')
  ) g(v) order by 1$$, $$select v collate "C" from unnest(array[
    'anon EXECUTE invite_info(text)', 'authenticated EXECUTE count_invites(uuid)', 'authenticated EXECUTE delete_group(uuid,uuid[],uuid[])', 'authenticated EXECUTE invited_to(text)', 'authenticated EXECUTE create_group(text,text)', 'authenticated EXECUTE create_invite(uuid)', 'authenticated EXECUTE ensure_account()', 'authenticated EXECUTE invite_info(text)',
    'authenticated EXECUTE private.is_member(uuid)', 'authenticated EXECUTE private.is_owner(uuid)', 'authenticated EXECUTE join_group(text)', 'authenticated EXECUTE remove_member(uuid,uuid)', 'authenticated EXECUTE revoke_invites(uuid)',
    'authenticated SELECT groups', 'authenticated SELECT members', 'authenticated SELECT profiles', 'authenticated SELECT trips', 'authenticated DELETE groups', 'authenticated DELETE trips',
    'authenticated UPDATE profiles.name', 'authenticated UPDATE groups.name', 'authenticated UPDATE groups.color',
    'authenticated INSERT trips.source_id', 'authenticated INSERT trips.group_id', 'authenticated INSERT trips.created_by', 'authenticated INSERT trips.title', 'authenticated INSERT trips.tile_id', 'authenticated INSERT trips.start_on', 'authenticated INSERT trips.end_on', 'authenticated INSERT trips.people', 'authenticated INSERT trips.stops', 'authenticated INSERT trips.note',
    'authenticated UPDATE trips.group_id', 'authenticated UPDATE trips.title', 'authenticated UPDATE trips.tile_id', 'authenticated UPDATE trips.start_on', 'authenticated UPDATE trips.end_on', 'authenticated UPDATE trips.people', 'authenticated UPDATE trips.stops', 'authenticated UPDATE trips.note',
    'authenticated SELECT photos', 'authenticated DELETE photos', 'authenticated INSERT photos.id', 'authenticated INSERT photos.trip_id', 'authenticated INSERT photos.uploaded_by', 'authenticated INSERT photos.width', 'authenticated INSERT photos.height',
    'authenticated EXECUTE uploaded(photos)', 'authenticated EXECUTE private.may_change(uuid)', 'authenticated EXECUTE private.photo_of(text)',
    'supabase_auth_admin EXECUTE private.allow_listed(jsonb)']) v order by 1$$, 'guard: the grants are exactly these');
select results_eq($$select v collate "C" from (select concat_ws(' | ', schemaname || '.' || tablename, policyname, permissive, cmd, roles::text, 'using ' || regexp_replace(qual, '\s+', ' ', 'g'), 'check ' || regexp_replace(with_check, '\s+', ' ', 'g')) from pg_policies) p(v) order by 1$$, $$select v collate "C" from unnest(array[
    'public.groups | members read | PERMISSIVE | SELECT | {authenticated} | using (id = ANY (ARRAY( SELECT m.group_id FROM members m WHERE (m.user_id = ( SELECT auth.uid() AS uid)))))',
    'public.groups | owner changes | PERMISSIVE | UPDATE | {authenticated} | using ((NOT private) AND private.is_owner(id)) | check ((NOT private) AND private.is_owner(id))',
    'public.groups | owner deletes | PERMISSIVE | DELETE | {authenticated} | using ((NOT private) AND private.is_owner(id))',
    'public.members | members read | PERMISSIVE | SELECT | {authenticated} | using private.is_member(group_id)',
    'public.photos | who may change the trip adds | PERMISSIVE | INSERT | {authenticated} | check ((uploaded_by = ( SELECT auth.uid() AS uid)) AND private.may_change(trip_id))',
    'public.photos | who may change the trip removes | PERMISSIVE | DELETE | {authenticated} | using private.may_change(trip_id)',
    'public.photos | who reads the trip | PERMISSIVE | SELECT | {authenticated} | using (EXISTS ( SELECT 1 FROM trips t WHERE (t.id = photos.trip_id)))',
    'storage.objects | photos: who has added the row | PERMISSIVE | INSERT | {authenticated} | check ((bucket_id = ''photos''::text) AND (EXISTS ( SELECT 1 FROM photos p WHERE ((p.id = private.photo_of(objects.name)) AND (p.uploaded_by = ( SELECT auth.uid() AS uid)) AND private.may_change(p.trip_id)))))',
    'storage.objects | photos: who may change the trip | PERMISSIVE | DELETE | {authenticated} | using ((bucket_id = ''photos''::text) AND (EXISTS ( SELECT 1 FROM photos p WHERE ((p.id = private.photo_of(objects.name)) AND private.may_change(p.trip_id)))))',
    'storage.objects | photos: who reads the trip | PERMISSIVE | SELECT | {authenticated} | using ((bucket_id = ''photos''::text) AND storage.allow_any_operation(ARRAY[''object.get_authenticated''::text, ''object.get_authenticated_info''::text, ''object.delete_many''::text]) AND (private.photo_of(name) IS NOT NULL))',
    'public.profiles | own and those of shared groups | PERMISSIVE | SELECT | {authenticated} | using ((id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1 FROM members m WHERE (m.user_id = profiles.id))))',
    'public.profiles | own name | PERMISSIVE | UPDATE | {authenticated} | using (id = ( SELECT auth.uid() AS uid)) | check (id = ( SELECT auth.uid() AS uid))',
    'public.trips | creator or owner changes | PERMISSIVE | UPDATE | {authenticated} | using (((created_by = ( SELECT auth.uid() AS uid)) AND private.is_member(group_id)) OR private.is_owner(group_id)) | check (((created_by = ( SELECT auth.uid() AS uid)) AND private.is_member(group_id)) OR private.is_owner(group_id))',
    'public.trips | creator or owner deletes | PERMISSIVE | DELETE | {authenticated} | using (((created_by = ( SELECT auth.uid() AS uid)) AND private.is_member(group_id)) OR private.is_owner(group_id))',
    'public.trips | members add their own | PERMISSIVE | INSERT | {authenticated} | check ((created_by = ( SELECT auth.uid() AS uid)) AND private.is_member(group_id))',
    'public.trips | members read | PERMISSIVE | SELECT | {authenticated} | using (group_id = ANY (ARRAY( SELECT m.group_id FROM members m WHERE (m.user_id = ( SELECT auth.uid() AS uid)))))']) v order by 1$$, 'guard: the policies are exactly these');
select ok(not has_schema_privilege('anon', 'private', 'usage') and has_schema_privilege('authenticated', 'private', 'usage') and not has_schema_privilege('service_role', 'private', 'usage') and not has_schema_privilege('authenticated', 'public', 'create') and not has_schema_privilege('authenticated', 'private', 'create'), 'guard: of the clients only signed-in people pass into private');
select results_eq($$select concat_ws(' ', a.grantee::regrole::text, a.privilege_type) from pg_namespace n, aclexplode(n.nspacl) a where n.nspname = 'private' and a.grantee <> n.nspowner order by 1$$,
  array['authenticated USAGE', 'supabase_auth_admin USAGE'], 'guard: and the sign-in server');
create table public.later (id int generated by default as identity);
create function public.later() returns int language sql as 'select 1';
select ok(not has_table_privilege(r, 'public.later', 'select, insert, update, delete, truncate, references, trigger, maintain') and not has_sequence_privilege(r, 'public.later_id_seq', 'usage, select, update')
  and not has_function_privilege(r, 'public.later()', 'execute'), 'guard: what is made later is closed to ' || r) from unnest(array['anon', 'authenticated', 'service_role']) r;

-- ---------- delete_account, last: it changes the people above
-- what the sign-in server keeps about them, in its own words; a name nothing else has
update public.profiles set name = 'Somsri 7f3a' where id = pg_temp.id('owner');
update auth.users set raw_user_meta_data = '{"full_name": "Somsri 7f3a"}' where id = pg_temp.id('owner');
insert into auth.audit_log_entries (id, payload) select gen_random_uuid(), p::json from unnest(array[
  pg_temp.fill(replace('{"action":"login","actor_id":{owner},"actor_name":"Somsri 7f3a","actor_username":"owner@example.test","log_type":"account"}', '{owner}', '"' || pg_temp.id('owner') || '"')),
  '{"action":"user_signedup","actor_username":"service_role","traits":{"user_email":"Owner@example.test"}}',
  '{"action":"login","actor_id":"' || pg_temp.id('member') || '","actor_name":"member","actor_username":"co-owner@example.test"}']) p;
insert into auth.flow_state (id, user_id, linking_target_id, provider_type, provider_access_token, authentication_method) values
  (gen_random_uuid(), pg_temp.id('owner'), null, 'google', 'token', 'oauth'), (gen_random_uuid(), null, pg_temp.id('owner'), 'google', 'token', 'oauth'), (gen_random_uuid(), pg_temp.id('member'), null, 'google', 'token', 'oauth');
-- a role that may not touch the auth tables, with and without the right to pass RLS: whole or not at all
create role lesser;
create role lesser_bypass bypassrls;
grant usage, create on schema private to lesser, lesser_bypass;
grant usage on schema public to lesser, lesser_bypass;
grant all on all tables in schema public to lesser, lesser_bypass;
grant lesser, lesser_bypass to postgres;
alter function private.delete_account(uuid) owner to lesser;
select throws_like(pg_temp.fill('select private.delete_account({owner})'), 'query would be affected by row-level security policy for table%', 'delete_account: rows it may not see are an error, not nothing');
alter function private.delete_account(uuid) owner to lesser_bypass;
select throws_ok(pg_temp.fill('select private.delete_account({owner})'), '42501', 'permission denied for schema auth', 'delete_account: missing rights are an error');
select is((select count(*)::int from public.groups where owner = pg_temp.id('owner')), 3, 'delete_account: and then nothing at all is deleted');
alter function private.delete_account(uuid) owner to postgres;
revoke all on all tables in schema public from lesser, lesser_bypass;
-- a table that cannot be searched: its key fails to become text, with the error it holds
create type public.trap as enum ('42501', '54000');
create function public.spring(t public.trap) returns text language plpgsql as $$ begin raise exception 'trap' using errcode = format('%s', t); end $$;
create cast (public.trap as text) with function public.spring(public.trap);
create table public.traps (id public.trap primary key);
insert into public.traps values ('42501');
select throws_ok(pg_temp.fill('select private.delete_account({owner})'), '42501', 'trap', 'delete_account: missing rights in the search are an error too');
select is((select count(*)::int from public.groups where owner = pg_temp.id('owner')), 3, 'delete_account: and nothing at all is deleted then either');
truncate public.traps;
select throws_ok(pg_temp.fill('delete from auth.users where id = {owner}'), '23503', null, 'delete_account: the only way; a plain delete is stopped by the groups they own');
insert into private.allowed_emails values ('owner@example.test', 'O.'), ('co-owner@example.test', null), ('mate@example.test', 'knows Owner@example.test');
-- a group mate knows the id, and maybe the e-mail, and writes them wherever they can
update auth.users set raw_user_meta_data = jsonb_build_object('note', E'x\nOwner@example.test') where id = pg_temp.id('member');
update auth.flow_state set referrer = 'https://x.test/?owner@example.test' where user_id = pg_temp.id('member');
insert into auth.audit_log_entries (id, payload) values (md5('mate')::uuid, json_build_object('action', 'login', 'actor_id', pg_temp.id('member'), 'actor_name', pg_temp.id('owner'), 'actor_username', 'member@example.test')),
  (md5('nul')::uuid, '{"action":"login","actor_id":"x","actor_name":"\u0000"}'); -- text that cannot be read as jsonb
update public.trips set note = 'owner@example.test' where id = pg_temp.id('member_trip');
insert into auth.audit_log_entries (id, payload) values (gen_random_uuid(), json_build_object('actor_id', pg_temp.id('owner'))), (gen_random_uuid(), json_build_object('traits', json_build_object('user_id', pg_temp.id('owner')))),
  (gen_random_uuid(), '{"actor_username":"Owner@example.test"}'), (gen_random_uuid(), '{"traits":{"user_email":"Owner@example.test"}}');
create table public.addresses (address text primary key);
insert into public.addresses values ('owner@example.test'), ('co-owner@example.test');
create temp table report as select private.delete_account(pg_temp.id('owner')) as line;
select results_eq('select line collate "C" from report order by 1', pg_temp.fill($$select v collate "C" from unnest(array['auth.audit_log_entries: 1 row, id=' || md5('mate')::uuid,
  'auth.flow_state: 1 row, id=' || (select id from auth.flow_state where user_id = {member}), 'auth.users: 1 row, id=' || {member}, 'public.trips: 1 row, id=' || {member_trip}, 'public.addresses: 1 row, (key not shown)', 'private.allowed_emails: 1 row, email=mate@example.test']) v order by 1$$),
  'delete_account: goes through, and tells the administrator where others still mention the person');
select is((select count(*)::int from auth.audit_log_entries where payload::text ~ pg_temp.id('member')::text), 2, 'delete_account: the log lines of a group mate stay, whatever name they gave themselves');
update auth.users set raw_user_meta_data = '{}' where id = pg_temp.id('member');
update auth.flow_state set referrer = null;
delete from auth.audit_log_entries where id in (md5('mate')::uuid, md5('nul')::uuid);
update public.trips set note = '' where id = pg_temp.id('member_trip');
drop table public.addresses;
update private.allowed_emails set note = null;
select is((select string_agg(email, ',' order by email) from private.allowed_emails), 'anna@example.test,co-owner@example.test,kim@example.test,mate@example.test', 'delete_account: the person may not sign up again, others still may');
select is((select owner from public.groups where id = pg_temp.id('fam')), pg_temp.id('member'), 'delete_account: a shared group passes to its oldest other member');
select is((select count(*)::int from public.invites where group_id = pg_temp.id('fam')), 0, 'delete_account: the links of the old owner die');
select is((select count(*)::int from public.groups where id in (pg_temp.id('lone'), pg_temp.id('owner_home'))), 0, 'delete_account: their other groups go');
select is((select string_agg(title || '/' || coalesce(created_by::text, 'nobody'), ',' order by title) from public.trips where title in ('owner_trip', 'private_trip')), 'owner_trip/nobody', 'delete_account: their trips stay in the shared group only');
select is((select count(*)::int from auth.users u full join public.profiles p on p.id = u.id where coalesce(u.id, p.id) = pg_temp.id('owner')), 0, 'delete_account: the person is gone');
create function pg_temp.traces(what text) returns text language plpgsql as $$
declare t regclass; found bigint; list text := '';
begin
  for t in select c.oid from pg_class c where c.relnamespace in ('auth'::regnamespace, 'public'::regnamespace, 'private'::regnamespace) and c.relkind = 'r' order by c.oid::regclass::text loop
    execute format('select count(*) from %s x where to_jsonb(x)::text ilike $1', t) into found using '%' || what || '%';
    if found > 0 then list := list || t || ':' || found || ' '; end if;
  end loop;
  return list;
end $$;
select is(pg_temp.traces(pg_temp.id('owner')::text), '', 'delete_account: no table holds the id');
select is(pg_temp.traces('"owner@example.test"'), '', 'delete_account: nor the e-mail');
select is(pg_temp.traces('Somsri 7f3a'), '', 'delete_account: nor the name');
select is(pg_temp.traces(pg_temp.id('member')::text) like '%auth.audit_log_entries:1 auth.flow_state:1%', true, 'delete_account: what is kept of others stays');
select is(pg_temp.try('member', $$update public.trips set title = 'x' where id = {owner_trip}$$), '1', 'delete_account: the new owner looks after the trips');
select is(pg_temp.try('owner', 'select 1 from public.trips'), '0', 'delete_account: a session still open reads nothing');
select matches(pg_temp.try('owner', $$select public.create_group('x', 'sky')$$), '^23503', 'delete_account: and makes nothing');
select is_empty(pg_temp.fill('select private.delete_account({second})'), 'delete_account: no rows when nothing is left');
insert into auth.users (id, email) values (md5('gone')::uuid, 'gone@example.test');
insert into public.traps values ('54000');
select results_eq('select private.delete_account(md5(''gone'')::uuid)', array['public.traps: could not be searched (54000)'], 'delete_account: a row that someone has made too large to be searched does not stop it either');
select is_empty('select from auth.users where id = md5(''gone'')::uuid', 'delete_account: and the account is gone');
truncate public.traps;
insert into auth.users (id, email) values (md5('blank')::uuid, '');
insert into auth.audit_log_entries (id, payload) values (md5('no address')::uuid, '{"actor_username":""}');
select is_empty('select private.delete_account(md5(''blank'')::uuid)', 'delete_account: an account without an address is not taken for everyone');
select isnt_empty('select from auth.audit_log_entries where id = md5(''no address'')::uuid', 'delete_account: nor are the log lines without one');
insert into auth.users (id, email) values (md5('stuck')::uuid, 'stuck@example.test');
insert into private.allowed_emails values ('stuck@example.test');
create function pg_temp.keep() returns trigger language plpgsql as 'begin return null; end';
create trigger keep before delete on private.allowed_emails for each row execute function pg_temp.keep();
select results_eq('select private.delete_account(md5(''stuck'')::uuid)', array['private.allowed_emails: 1 row, (key not shown)'], 'delete_account: says so when the address is still on the list');
select throws_ok('select private.delete_account(gen_random_uuid())', 'P0002', 'no such account', 'delete_account: says so when there is nobody');

select * from finish();
rollback;
