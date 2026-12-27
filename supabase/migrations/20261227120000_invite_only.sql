-- A link into a group of the owner of the app lets people sign up; the links of others only bring in who has an account.
-- Google does not hand the link on to the sign-in server. So whoever comes while such a link is alive gets a sign-in, but no profile, and without one nothing can be read or written. The link then brings the profile, see join_group.
alter table private.allowed_emails add column may_invite boolean not null default false; -- set by hand, see README

create function private.lets_in(gid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.groups g join auth.users u on u.id = g.owner join private.allowed_emails a on a.email = u.email where g.id = gid and a.may_invite)
$$;
-- Has a sign-in and nothing else, and is not on the list. Only Google brings such people: the others are made by the administrator.
create function private.is_stranger(uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u where u.id = uid and u.raw_app_meta_data ->> 'provider' = 'google'
    and not exists (select 1 from public.profiles p where p.id = u.id) and not exists (select 1 from private.allowed_emails a where a.email = u.email))
$$;

-- As before, and open to everybody with an address from Google for as long as there is a link that lets people in.
-- user.email has to be what Google wrote for them as well: is_stranger looks for it on the list.
create or replace function private.allow_listed(event jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mail text := event #>> '{user,email}';
begin
  if event #>> '{user,app_metadata,provider}' = 'google' and event #>> '{user,user_metadata,email_verified}' = 'true'
    and mail <> '' and mail = lower(event #>> '{user,user_metadata,email}' collate "C")
    and (exists (select 1 from private.allowed_emails a where a.email = mail) or exists (select 1 from public.invites i where i.expires_at > now() and private.lets_in(i.group_id))) then
    return jsonb '{}';
  end if;
  return jsonb '{"error": {"http_code": 422, "message": "email_not_allowed"}}'; -- the app knows it by this message
exception when others then
  raise warning 'allow_listed: % %', sqlstate, sqlerrm;
  return jsonb '{"error": {"http_code": 500, "message": "allow_list_failed"}}';
end $$;

create or replace function private.new_account() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_stranger(new.id) then
    perform private.make_account(new.id);
  end if;
  return null;
exception when others then
  raise warning 'no profile for %: % %', new.id, sqlstate, sqlerrm; -- never a reason to refuse the sign-up; ensure_account repairs it
  return null;
end $$;

create or replace function public.ensure_account() returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.is_stranger(auth.uid()) then
    raise sqlstate 'PGRST' using message = '{"code":"not_invited","message":"not invited"}', detail = '{"status":403,"headers":{}}';
  end if;
  perform private.make_account(auth.uid());
end $$;

create or replace function public.join_group(token text) returns uuid language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  -- the lock makes a removal that revokes the links wait, and then see the new member
  select i.group_id into gid from public.invites i where i.token_hash = sha256(convert_to(join_group.token, 'UTF8')) and i.expires_at > now() for share;
  if gid is null then
    raise sqlstate 'PGRST' using message = '{"code":"invite_not_found","message":"invite not found"}', detail = '{"status":404,"headers":{}}';
  end if;
  if private.is_stranger(auth.uid()) then
    if not private.lets_in(gid) then
      raise sqlstate 'PGRST' using message = '{"code":"not_invited","message":"not invited"}', detail = '{"status":403,"headers":{}}';
    end if;
    perform private.make_account(auth.uid());
  end if;
  insert into public.members (group_id, user_id) values (gid, auth.uid()) on conflict do nothing;
  return gid;
end $$;
