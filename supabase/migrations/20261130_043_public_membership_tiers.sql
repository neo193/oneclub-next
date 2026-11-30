begin;

-- Public summary of the currently published membership tiers for the
-- marketing /membership page. Exposes only what a prospective member needs:
-- name, description, price, term and whether places are limited. Tier codes,
-- ids, seat counts, upgrade rules and allocation figures stay private.
create or replace function public.get_public_membership_tiers()
returns table(name text, description text, price_paise integer, validity_months integer, limited boolean)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select t.name::text, t.description::text, t.price_paise, t.validity_months,
    (t.allocation_limit is not null)
  from public.membership_tiers t
  where t.status = 'published'
  order by t.display_slot asc, t.id asc;
$$;

revoke all on function public.get_public_membership_tiers() from public, anon;
grant execute on function public.get_public_membership_tiers() to anon, authenticated;

commit;
