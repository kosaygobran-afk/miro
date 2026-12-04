-- Read-only catalog quality report for management review.
-- Counts only; it never rewrites products, media, prices or stock.
begin;

create or replace function public.catalog_quality_report()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.active_app_role();
begin
  if (v_role in ('admin', 'ceo') or auth.role() = 'service_role') is not true then
    raise exception 'Management permission required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'generated_at', now(),
    'products', jsonb_build_object(
      'total', (select count(*) from public.products),
      'active', (select count(*) from public.products where status = 'active'),
      'draft', (select count(*) from public.products where status = 'draft'),
      'hidden', (select count(*) from public.products where status = 'hidden'),
      'archived', (select count(*) from public.products where status = 'archived'),
      'missing_name_he', (select count(*) from public.products where btrim(name_he) = ''),
      'missing_name_en', (select count(*) from public.products where btrim(name_en) = ''),
      'missing_short_description_he', (
        select count(*) from public.products
        where coalesce(btrim(short_description_he), '') = ''
      ),
      'missing_short_description_en', (
        select count(*) from public.products
        where coalesce(btrim(short_description_en), '') = ''
      ),
      'missing_image', (
        select count(*) from public.products p
        where coalesce(btrim(p.image_url), '') = ''
          and not exists (
            select 1 from public.product_images i where i.product_id = p.id
          )
      ),
      'without_variant', (
        select count(*) from public.products p
        where not exists (
          select 1 from public.product_variants v where v.product_id = p.id
        )
      ),
      'active_without_price', (
        select count(*) from public.products p
        where p.status = 'active'
          and p.price is null
          and not exists (
            select 1 from public.product_variants v
            where v.product_id = p.id
              and v.is_active
              and v.price_override is not null
          )
      )
    ),
    'images', jsonb_build_object(
      'total', (select count(*) from public.product_images),
      'missing_alt_he', (
        select count(*) from public.product_images
        where coalesce(btrim(alt_he), '') = ''
      ),
      'missing_alt_en', (
        select count(*) from public.product_images
        where coalesce(btrim(alt_en), '') = ''
      )
    ),
    'variants', jsonb_build_object(
      'total', (select count(*) from public.product_variants),
      'active', (select count(*) from public.product_variants where is_active),
      'zero_stock', (
        select count(*) from public.product_variants
        where is_active and stock_qty = 0
      ),
      'negative_stock', (
        select count(*) from public.product_variants where stock_qty < 0
      ),
      'missing_barcode', (
        select count(*) from public.product_variants
        where coalesce(btrim(barcode), '') = ''
      ),
      'stock_ledger_drift', (
        select count(*) from public.product_variants v
        join lateral (
          select m.resulting_qty
          from public.stock_movements m
          where m.variant_id = v.id
          order by m.created_at desc, m.id desc
          limit 1
        ) latest on true
        where v.stock_qty is distinct from latest.resulting_qty
      )
    ),
    'categories', jsonb_build_object(
      'total', (select count(*) from public.categories),
      'roots', (select count(*) from public.categories where parent_id is null),
      'children', (select count(*) from public.categories where parent_id is not null),
      'subcategory_parent_mismatch', (
        select count(*) from public.products p
        join public.categories c on c.id = p.subcategory_id
        where c.parent_id is distinct from p.category_id
      ),
      'root_without_products', (
        select count(*) from public.categories c
        where c.parent_id is null
          and not exists (
            select 1 from public.products p
            where p.category_id = c.id
               or p.subcategory_id in (
                 select child.id from public.categories child
                 where child.parent_id = c.id
               )
          )
      )
    )
  );
end $$;

revoke all on function public.catalog_quality_report() from public, anon;
grant execute on function public.catalog_quality_report() to authenticated, service_role;

commit;
