-- Only these may get an account. Kept by hand by the owner of the app, see README; no client reads or writes it.
create table private.allowed_emails (
  email text primary key check (email ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9-]+([.][a-z0-9-]+)+$'), -- one address and nothing else: a slip would shut somebody out without a word
  note text
);
alter table private.allowed_emails enable row level security;

create function private.clean_email() returns trigger language plpgsql set search_path = '' as $$
begin
  new.email := lower(private.clean_name(new.email) collate "C"); -- "C" knows A to Z only: elsewhere the Kelvin sign becomes a k
  return new;
end $$;
create trigger clean_email before insert or update of email on private.allowed_emails for each row execute function private.clean_email();

-- The sign-in server asks this before it makes an account. It takes every answer without an error for a yes, null too.
-- Only an address that Google has confirmed counts: who signs up by e-mail writes the rest of user_metadata themselves.
-- user.email is in the server's lower case, where a foreign letter may have become a plain one; user_metadata has it as Google wrote it.
create function private.allow_listed(event jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if event #>> '{user,app_metadata,provider}' = 'google' and event #>> '{user,user_metadata,email_verified}' = 'true'
    and exists (select 1 from private.allowed_emails a where a.email = event #>> '{user,email}' and a.email = lower(event #>> '{user,user_metadata,email}' collate "C")) then
    return jsonb '{}';
  end if;
  return jsonb '{"error": {"http_code": 422, "message": "email_not_allowed"}}'; -- the app knows it by this message
exception when others then
  raise warning 'allow_listed: % %', sqlstate, sqlerrm;
  return jsonb '{"error": {"http_code": 500, "message": "allow_list_failed"}}';
end $$;
grant usage on schema private to supabase_auth_admin;
grant execute on function private.allow_listed(jsonb) to supabase_auth_admin;

-- As before, and it takes the person off the list and looks for them in private as well.
-- For the administrator, in the SQL editor: select private.delete_account('<id>');
-- Gives a line for every table that still mentions the person, which others can bring about, so it never stops the deletion. No rows: nothing is left.
-- All or nothing. row_security off: were the auth tables ever closed to this role, that is an error and not zero rows.
-- lock_timeout below deadlock_timeout (1s): when it meets a save half-way, this steps back and tries again, and the save goes through.
create or replace function private.delete_account(uid uuid) returns setof text language plpgsql security definer set search_path = '' set row_security = off set lock_timeout = '500ms' as $$
declare gid uuid; heir uuid; mail text; address text; tab regclass; key text; line text;
begin
  for attempt in 1..60 loop
    begin
      -- groups before the profile, as a save does
      perform 1 from public.groups g where g.owner = uid order by g.id for update;
      perform 1 from public.profiles p where p.id = uid for update;
      for gid in select g.id from public.groups g where g.owner = uid loop
        select m.user_id into heir from public.members m where m.group_id = gid and m.user_id <> uid order by m.joined_at, m.user_id limit 1;
        if heir is null then
          delete from public.groups g where g.id = gid;
        else
          update public.groups g set owner = heir where g.id = gid;
          delete from public.invites i where i.group_id = gid;
        end if;
      end loop;
      delete from auth.users u where u.id = uid returning nullif(lower(u.email), '') into mail;
      if not found then
        raise exception 'no such account' using errcode = 'P0002';
      end if;
      -- These belong to the person without a foreign key. Only by the fields the sign-in server fills: a name can hold the id of someone else.
      delete from auth.flow_state f where uid in (f.user_id, f.linking_target_id);
      delete from auth.audit_log_entries a where case when pg_input_is_valid(a.payload::text, 'jsonb') then
        uid::text in (a.payload ->> 'actor_id', a.payload -> 'traits' ->> 'user_id') or mail in (lower(a.payload ->> 'actor_username'), lower(a.payload -> 'traits' ->> 'user_email')) end;
      delete from private.allowed_emails a where a.email = mail;
      exit;
    exception when lock_not_available or deadlock_detected then
      if attempt = 60 then raise; end if;
    end;
  end loop;

  -- the address as a whole, not the end of a longer one; in stored text a line break before it is written \n
  address := '(^|[^a-z0-9._%+-]|\\[bfnrt]|\\u[0-9a-f]{4})' || regexp_replace(mail, '([^[:alnum:]])', '\\\1', 'g') || '([^a-z0-9-]|$)';
  for tab in select c.oid from pg_catalog.pg_class c where c.relnamespace in ('auth'::regnamespace, 'public'::regnamespace, 'private'::regnamespace) and c.relkind in ('r', 'p') order by c.oid::regclass::text loop
    select string_agg(format('%L || this.%I::text', a.attname || '=', a.attname), ' || '' '' || ' order by a.attnum) into key
      from pg_catalog.pg_index i join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey) where i.indrelid = tab and i.indisprimary;
    begin
      -- the keys of 20 rows at most, and none that holds the address itself; "offset 0" has each row read once
      execute format($q$select format('%%s: %%s %%s, ', $1, count(*), case count(*) when 1 then 'row' else 'rows' end) || string_agg(case when strpos(lower(m.key), $3) > 0 then '(key not shown)' else m.key end, '; ') filter (where m.n <= 20)
        from (select row_number() over () as n, r.key from (select %s as key, lower(this::text) as content from %s this offset 0) r
          where strpos(r.content, $2) > 0 or (strpos(r.content, $3) > 0 and r.content ~ $4)) m having count(*) > 0$q$, coalesce(key, '''(no key)'''), tab)
        into line using tab::text, uid::text, mail, address;
    exception
      when insufficient_privilege then raise;
      -- such as a row that someone has made too large to be read as text
      when others then line := format('%s: could not be searched (%s)', tab, sqlstate);
    end;
    if line is not null then
      return next line;
    end if;
  end loop;
end $$;
