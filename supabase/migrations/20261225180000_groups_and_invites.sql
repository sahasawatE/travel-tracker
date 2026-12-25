-- For the page of a group and the invitation. Only adds: an app that does not know these functions works as before.

-- A number and nothing else: the links themselves are readable by nobody.
create function public.count_invites(group_id uuid) returns int language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(count_invites.group_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (select count(*) from public.invites i where i.group_id = count_invites.group_id and i.expires_at > now());
end $$;

-- For a member who opens a link: the group it leads to. Null for everybody else, whether the link is alive or not.
create function public.invited_to(token text) returns uuid language sql stable security definer set search_path = '' as $$
  select i.group_id from public.invites i
  where i.token_hash = sha256(convert_to(invited_to.token, 'UTF8')) and i.expires_at > now() and private.is_member(i.group_id)
$$;

-- Deletes the group with exactly the trips and the people the owner has been shown. False, and nothing done, when they are others by now.
create function public.delete_group(group_id uuid, trips uuid[], people uuid[]) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  -- for update: whoever adds a trip or joins waits for this, or this for them
  perform 1 from public.groups g where g.id = delete_group.group_id and g.owner = auth.uid() and not g.private for update;
  if not found then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if array(select t.id from public.trips t where t.group_id = delete_group.group_id order by 1) is distinct from array(select distinct x from unnest(delete_group.trips) x order by 1)
    or array(select m.user_id from public.members m where m.group_id = delete_group.group_id order by 1) is distinct from array(select distinct x from unnest(delete_group.people) x order by 1) then
    return false;
  end if;
  delete from public.groups g where g.id = delete_group.group_id;
  return true;
end $$;

grant execute on function public.count_invites(uuid), public.invited_to(text), public.delete_group(uuid, uuid[], uuid[]) to authenticated;
