-- Persist image checks by source fingerprint. The catalog remains the authority
-- for which products and image slots a finding applies to.
create view public.catalog_image_health_sources as
select distinct on (p.id, s.source_url)
  p.id as product_id, p.name_he, p.name_en, s.source_url, s.gallery_position,
  encode(sha256(convert_to(s.source_url, 'UTF8')), 'hex') as source_key
from public.products p
cross join lateral (
  select nullif(btrim(p.image_url), '') as source_url, null::integer as gallery_position
  union all
  select nullif(btrim(i.image_url), ''), row_number() over (order by i.sort_order, i.id)::integer
  from public.product_images i where i.product_id = p.id
) s
where s.source_url is not null
order by p.id, s.source_url, s.gallery_position nulls last;
revoke all on public.catalog_image_health_sources from public, anon, authenticated, service_role;

create table public.catalog_image_health_checks (
  source_key text primary key,
  outcome text check (outcome in ('ok', 'missing', 'access_denied', 'invalid_image', 'source_not_allowed', 'upstream_error', 'unreachable')),
  http_status smallint check (http_status between 100 and 599),
  checked_at timestamptz,
  lease_id uuid,
  lease_until timestamptz
);
alter table public.catalog_image_health_checks enable row level security;
revoke all on public.catalog_image_health_checks from public, anon, authenticated, service_role;
grant select, update on public.catalog_image_health_checks to service_role;

create function public.catalog_image_health_claim(p_recheck boolean default false)
returns table (source_key text, source_url text, lease_id uuid)
language sql security definer set search_path = '' as $$
  with sources as materialized (
    select distinct s.source_key, s.source_url from public.catalog_image_health_sources s
  ), candidates as materialized (
    select s.source_key, s.source_url from sources s
    left join public.catalog_image_health_checks c using (source_key)
    where coalesce(c.lease_until <= now(), true)
      and (c.checked_at is null
        or c.checked_at <= now() - case when c.outcome = 'ok' then interval '1 day' else interval '30 minutes' end
        or (p_recheck and c.outcome <> 'ok' and c.checked_at <= now() - interval '2 minutes'))
    order by c.checked_at nulls first, s.source_key
    limit 12
  ), claimed as (
    insert into public.catalog_image_health_checks as c (source_key, lease_id, lease_until)
    select s.source_key, gen_random_uuid(), now() + interval '1 minute' from candidates s order by s.source_key
    on conflict on constraint catalog_image_health_checks_pkey do update
      set lease_id = excluded.lease_id, lease_until = excluded.lease_until
      where coalesce(c.lease_until <= now(), true)
        and (c.checked_at is null
          or c.checked_at <= now() - case when c.outcome = 'ok' then interval '1 day' else interval '30 minutes' end
          or (p_recheck and c.outcome <> 'ok' and c.checked_at <= now() - interval '2 minutes'))
    returning c.source_key, c.lease_id
  )
  select c.source_key, s.source_url, c.lease_id from claimed c join candidates s using (source_key);
$$;
revoke all on function public.catalog_image_health_claim(boolean) from public, anon, authenticated;
grant execute on function public.catalog_image_health_claim(boolean) to service_role;

create function public.catalog_image_health_report(p_offset integer default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  with sources as materialized (
    select * from public.catalog_image_health_sources
  ), checks as materialized (
    select c.* from (select distinct source_key from sources) s
    left join public.catalog_image_health_checks c using (source_key)
  ), issues as materialized (
    select s.product_id, s.name_he, s.name_en, s.gallery_position, s.source_key,
      substring(s.source_url from '^https://([a-zA-Z0-9.-]+)(?:[/?#]|$)') as host,
      c.outcome, c.http_status, c.checked_at
    from sources s join checks c using (source_key)
    where c.outcome <> 'ok'
  ), results as (
    select * from issues order by product_id, gallery_position nulls last, source_key
    limit 20 offset greatest(0, coalesce(p_offset,0))
  )
  select jsonb_build_object(
    'total_sources', (select count(*) from checks),
    'unchecked_sources', (select count(*) from checks where checked_at is null),
    'last_checked_at', (select max(checked_at) from checks),
    'issue_count', (select count(*) from issues),
    'issues', coalesce((select jsonb_agg(to_jsonb(r) order by r.product_id, r.gallery_position nulls last, r.source_key) from results r), '[]'::jsonb)
  );
$$;
revoke all on function public.catalog_image_health_report(integer) from public, anon, authenticated;
grant execute on function public.catalog_image_health_report(integer) to service_role;

-- Legacy references have no gallery row to delete in the editor. Let the CEO
-- clear the checked reference, through the existing audited product writer.
create function public.catalog_clear_checked_legacy_image(p_product_id uuid, p_source_key text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_source text;
begin
  if public.active_app_role() is distinct from 'ceo' then
    raise exception 'CEO permission required' using errcode = '42501';
  end if;
  select nullif(btrim(p.image_url), '') into v_source
    from public.products p where p.id = p_product_id for update;
  if v_source is null or encode(sha256(convert_to(v_source, 'UTF8')), 'hex') is distinct from p_source_key
    or not exists (select 1 from public.catalog_image_health_checks c where c.source_key = p_source_key and c.outcome <> 'ok') then
    raise exception 'Legacy image changed' using errcode = 'PT409';
  end if;
  perform public.update_product(p_product_id, '{"image_url": null}'::jsonb);
end;
$$;
revoke all on function public.catalog_clear_checked_legacy_image(uuid,text) from public, anon, service_role;
grant execute on function public.catalog_clear_checked_legacy_image(uuid,text) to authenticated;
