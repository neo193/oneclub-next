begin;

-- Optional short public summary for each tier, used on the home page card.
alter table public.membership_tiers add column if not exists short_summary text;
alter table public.membership_tiers drop constraint if exists membership_tiers_short_summary_check;
alter table public.membership_tiers add constraint membership_tiers_short_summary_check
  check (short_summary is null or char_length(trim(short_summary)) between 10 and 160);

-- Admin list gains short_summary (return columns change, so drop first).
drop function if exists public.list_membership_tiers_for_admin();
create function public.list_membership_tiers_for_admin()
returns table(id uuid,code text,name text,description text,short_summary text,classification text,price_paise integer,validity_months integer,allocation_limit integer,allocated integer,status text,display_slot smallint,upgrades_enabled boolean,active_term_credit_enabled boolean,published_at timestamptz,retired_at timestamptz,created_at timestamptz)
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not public.is_membership_tier_admin() then raise exception 'Administrator permission required'; end if;
 return query select t.id,t.code,t.name,t.description,t.short_summary,t.classification,t.price_paise,t.validity_months,t.allocation_limit,
   count(p.id)::integer,t.status,t.display_slot,t.upgrades_enabled,t.active_term_credit_enabled,t.published_at,t.retired_at,t.created_at
 from public.membership_tiers t left join public.profiles p on p.membership_tier_id=t.id
 group by t.id order by case t.status when 'published' then 1 when 'draft' then 2 else 3 end,t.display_slot nulls last,t.created_at desc;
end $$;

-- Save gains p_short_summary (defaulted, so callers that omit it keep working).
drop function if exists public.save_membership_tier(uuid,text,text,text,integer,integer,integer,boolean,boolean);
create function public.save_membership_tier(
 p_id uuid,p_name text,p_description text,p_classification text,p_price_paise integer,
 p_validity_months integer,p_allocation_limit integer,p_upgrades_enabled boolean,p_active_term_credit_enabled boolean,
 p_short_summary text default null
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare v_id uuid;v_status text;v_code text;v_summary text:=nullif(trim(coalesce(p_short_summary,'')),'');
begin
 if not public.is_membership_tier_admin() then raise exception 'Administrator permission required'; end if;
 if char_length(trim(p_name)) not between 3 and 80 or char_length(trim(p_description)) not between 10 and 1000 then raise exception 'Complete the tier name and description'; end if;
 if v_summary is not null and char_length(v_summary) not between 10 and 160 then raise exception 'Short summary must be between 10 and 160 characters, or left blank'; end if;
 if p_classification not in ('standard','premium') then raise exception 'Select a valid internal classification'; end if;
 if p_price_paise<=0 then raise exception 'Price must be greater than zero'; end if;
 if p_validity_months is not null and p_validity_months not between 1 and 120 then raise exception 'Validity must be between 1 and 120 months'; end if;
 if p_allocation_limit is not null and p_allocation_limit not between 1 and 100000 then raise exception 'Allocation limit is invalid'; end if;
 if p_classification='standard' and p_upgrades_enabled then raise exception 'Only premium tiers can be upgrade targets'; end if;
 if p_id is null then
   v_code:=regexp_replace(lower(trim(p_name)),'[^a-z0-9]+','_','g')||'_'||substr(replace(gen_random_uuid()::text,'-',''),1,8);
   insert into public.membership_tiers(code,name,description,short_summary,classification,price_paise,validity_months,allocation_limit,upgrades_enabled,active_term_credit_enabled,created_by)
   values(v_code,trim(p_name),trim(p_description),v_summary,p_classification,p_price_paise,p_validity_months,p_allocation_limit,p_upgrades_enabled,p_active_term_credit_enabled,auth.uid()) returning id into v_id;
 else
   select status into v_status from public.membership_tiers where id=p_id for update;
   if not found or v_status in ('sold_out','retired','archived') then raise exception 'This tier can no longer be edited'; end if;
   if exists(select 1 from public.membership_tiers where id=p_id and code='founding_lifetime') and p_allocation_limit is distinct from 500 then raise exception 'The original Founding Membership allocation is fixed at 500'; end if;
   if exists(select 1 from public.profiles where membership_tier_id=p_id) and (select validity_months from public.membership_tiers where id=p_id) is distinct from p_validity_months then raise exception 'Validity cannot change after memberships have been allocated'; end if;
   if p_allocation_limit is not null and p_allocation_limit<(select count(*) from public.profiles where membership_tier_id=p_id) then raise exception 'Allocation limit cannot be lower than memberships already allocated'; end if;
   update public.membership_tiers set name=trim(p_name),description=trim(p_description),short_summary=v_summary,classification=p_classification,price_paise=p_price_paise,validity_months=p_validity_months,allocation_limit=p_allocation_limit,upgrades_enabled=p_upgrades_enabled,active_term_credit_enabled=p_active_term_credit_enabled,updated_at=now() where id=p_id returning id into v_id;
 end if;
 insert into public.audit_log(actor_id,action,entity_type,entity_id,details) values(auth.uid(),'membership_tier.saved','membership_tier',v_id::text,jsonb_build_object('name',trim(p_name),'price_paise',p_price_paise,'classification',p_classification));
 return v_id;
end $$;

-- Home page card: one published tier, premium first (slot order breaks ties),
-- otherwise the first published standard tier. No price, code or
-- classification leaves the database; other_options says whether more than
-- one tier is published.
create or replace function public.get_public_featured_membership_tier()
returns table(name text, summary text, validity_months integer, limited boolean, other_options boolean)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select t.name::text,
    coalesce(t.short_summary, t.description)::text,
    t.validity_months,
    (t.allocation_limit is not null),
    (select count(*) from public.membership_tiers o where o.status = 'published') > 1
  from public.membership_tiers t
  where t.status = 'published'
  order by (t.classification = 'premium') desc, t.display_slot asc, t.id asc
  limit 1;
$$;

revoke all on function public.list_membership_tiers_for_admin(),public.save_membership_tier(uuid,text,text,text,integer,integer,integer,boolean,boolean,text) from public,anon;
grant execute on function public.list_membership_tiers_for_admin(),public.save_membership_tier(uuid,text,text,text,integer,integer,integer,boolean,boolean,text) to authenticated;
revoke all on function public.get_public_featured_membership_tier() from public, anon;
grant execute on function public.get_public_featured_membership_tier() to anon, authenticated;

commit;
