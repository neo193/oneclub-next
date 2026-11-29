begin;

-- Published membership tiers for the invitation page. The invitee is not signed
-- in yet, so access is granted only to holders of an active, unexpired
-- invitation token. Invalid tokens receive an empty result.
create or replace function public.get_invitation_membership_tiers(p_token text)
returns table(id uuid,name text,description text,price_paise integer,validity_months integer,places_remaining integer)
language plpgsql stable security definer set search_path=public,extensions,pg_temp as $$
begin
  if p_token is null or not exists(
    select 1 from public.membership_invitations i
    where i.token_hash=encode(digest(p_token,'sha256'),'hex')
      and i.status='active' and i.expires_at>now()
  ) then
    return;
  end if;
  return query
  select t.id,t.name,t.description,t.price_paise,t.validity_months,
    case when t.allocation_limit is null then null
      else greatest(0,t.allocation_limit
        -(select count(*) from public.profiles p where p.membership_tier_id=t.id)
        -(select count(*) from public.founding_membership_reservations r where r.tier_id=t.id and r.expires_at>now()))::integer
    end
  from public.membership_tiers t
  where t.status='published'
  order by t.display_slot;
end $$;

revoke all on function public.get_invitation_membership_tiers(text) from public;
grant execute on function public.get_invitation_membership_tiers(text) to anon, authenticated;

commit;
