-- Align website reservations with catalog pricing. Existing orders and intent
-- replays keep their stored amounts. POS continues using its installed prices.
begin;
set local lock_timeout = '5s';

create or replace function public.optional_offer_variant_visible(p_variant_id uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_product uuid; allowed boolean;
begin
  select v.product_id into v_product
  from public.product_variants v
  join public.products p on p.id = v.product_id
  join public.categories root on root.id = p.category_id and root.is_active and root.parent_id is null
  left join public.categories child on child.id = p.subcategory_id and child.is_active and child.parent_id = root.id
  where v.id = p_variant_id and v.is_active and p.status = 'active'
    and (p.subcategory_id is null or child.id is not null);
  if not found then return false; end if;
  if to_regprocedure('public.catalog_product_visible(uuid)') is not null then
    execute 'select public.catalog_product_visible($1)' into allowed using v_product;
    if allowed is not true then return false; end if;
  end if;
  if to_regprocedure('public.catalog_variant_visible(uuid)') is not null then
    execute 'select public.catalog_variant_visible($1)' into allowed using p_variant_id;
    if allowed is not true then return false; end if;
  end if;
  return true;
end $$;

-- Internal callers supply a verified role, or null for the public retail
-- price. The public scalar below continues to derive the role from auth.
create function public.website_catalog_price_agorot(p_variant_id uuid, p_role text)
returns table(unit_price_agorot bigint, payable_agorot bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_product uuid;
  v_base numeric;
  v_payable numeric;
  promo record;
  query text;
  scoped boolean;
begin
  if not public.optional_offer_variant_visible(p_variant_id) then return; end if;
  select v.product_id, coalesce(v.price_override, pp.price, p.price)
    into v_product, v_base
    from public.product_variants v join public.products p on p.id = v.product_id
    left join public.product_prices pp on pp.product_id = v.product_id and pp.role = p_role
    where v.id = p_variant_id;
  if v_base is null or v_base <= 0 then return; end if;

  query := '
    select pr.promotion_type, pr.value from public.product_public_promotions pr
    where pr.product_id = $1 and pr.is_active
    and (pr.scheduled_from is null or pr.scheduled_from <= now())
    and (pr.scheduled_until is null or pr.scheduled_until >= now())';
  scoped := exists(select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'product_public_promotions' and column_name = 'variant_id');
  if scoped then
    query := query || ' and (pr.variant_id is null or pr.variant_id = $2)';
  end if;
  if to_regclass('public.product_promotion_audiences') is not null then
    query := query || ' and exists(select 1 from public.product_promotion_audiences a where a.promotion_id = pr.id and a.role = $3)';
  end if;
  query := query || ' order by ';
  if scoped then
    query := query || ' case when pr.variant_id = $2 then 0 else 1 end,';
  end if;
  if exists(select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'product_public_promotions' and column_name = 'priority') then
    query := query || ' pr.priority desc nulls last,';
  end if;
  execute query || ' pr.id limit 1' into promo using v_product, p_variant_id, coalesce(p_role, 'customer');

  v_payable := case promo.promotion_type
    when 'percent' then v_base * (1 - promo.value / 100)
    when 'fixed' then v_base - promo.value
    when 'final_price' then promo.value
    else v_base
  end;
  if round(v_payable * 100) < 1 or round(greatest(v_base, v_payable) * 100) > 999999999999 then
    return;
  end if;
  return query select round(greatest(v_base, v_payable) * 100)::bigint, round(v_payable * 100)::bigint;
end $$;
revoke all on function public.website_catalog_price_agorot(uuid, text)
  from public, anon, authenticated, service_role;

create or replace function public.optional_offer_catalog_price_agorot(p_variant_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select p.payable_agorot from public.website_catalog_price_agorot(p_variant_id, public.active_app_role()) p
  where p.payable_agorot <= 100000000;
$$;

-- Patch the checked website price branch in the installed core. This keeps
-- POS pricing, stock locks, VAT, replay and any unrelated changes intact.
do $migration$
declare
  installed text := pg_get_functiondef('public.commerce_create_intent_core(jsonb)'::regprocedure);
  before_price text := $before$
      v_money_per_unit:=round(coalesce(v_variant.price_override,v_variant.sale_price,(select pp.price from public.product_prices pp where pp.product_id=v_variant.product_id and pp.role='customer'),v_variant.price)*100)::bigint;
$before$;
  after_price text := $after$
      select p.unit_price_agorot, p.unit_price_agorot - p.payable_agorot
        into v_money_per_unit, v_discount
        from public.website_catalog_price_agorot(v_vid, v_role) p;
$after$;
begin
  if length(installed) - length(replace(installed, before_price, '')) <> length(before_price) then
    raise exception 'Review the installed website pricing branch before applying this migration';
  end if;
  execute replace(installed, before_price, after_price);
end $migration$;

-- The aggregated core already resolved the public price for this exact
-- variant. Reuse that snapshot when pricing an option in the same checkout.
do $migration$
declare
  installed text := pg_get_functiondef('public.commerce_create_optional_offers_intent_impl(jsonb,boolean)'::regprocedure);
  before_price text := $before$
      v_catalog:=public.optional_offer_catalog_price_agorot(offer.target_variant_id);
$before$;
  after_price text := $after$
      v_catalog:=v_unit-v_discount;
      if v_catalog>100000000 then v_catalog:=null; end if;
$after$;
begin
  if length(installed) - length(replace(installed, before_price, '')) <> length(before_price) then
    raise exception 'Review the installed optional-offer pricing branch before applying this migration';
  end if;
  execute replace(installed, before_price, after_price);
end $migration$;

-- Advisory only. The reservation procedure rechecks under its normal locks.
create function public.commerce_website_items_quoteable(p_items jsonb, p_customer_id uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_role text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service caller required' using errcode = '42501';
  end if;
  if p_customer_id is not null then
    select r.role into v_role from public.user_roles r join public.profiles p on p.id = r.user_id
      where r.user_id = p_customer_id and p.account_status = 'active';
    if v_role is distinct from 'customer' then return false; end if;
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'Invalid items' using errcode = '22023';
  end if;
  return not exists (
    select 1
    from (select (line->>'variant_id')::uuid as variant_id, sum((line->>'quantity')::integer) as quantity
      from jsonb_array_elements(p_items) line group by 1) items
    left join public.product_variants v on v.id = items.variant_id
    left join public.products p on p.id = v.product_id
    left join lateral public.website_catalog_price_agorot(items.variant_id, v_role) price on true
    where p.sales_channel is null or p.sales_channel not in ('online_checkout', 'pos_and_online')
      or price.payable_agorot is null
      or (p.tracking_mode <> 'none' and v.stock_qty < items.quantity)
  );
end $$;
revoke all on function public.commerce_website_items_quoteable(jsonb, uuid)
  from public, anon, authenticated;
grant execute on function public.commerce_website_items_quoteable(jsonb, uuid)
  to service_role;

commit;
