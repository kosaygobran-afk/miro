-- Catalog quality report counts synthetic defects without changing them.
begin;

insert into auth.users(id, email, email_confirmed_at) values
  ('aa810000-0000-4000-8000-000000000001', 'catalog-audit-admin@example.invalid', now()),
  ('aa810000-0000-4000-8000-000000000002', 'catalog-audit-customer@example.invalid', now());
update public.user_roles set role = 'admin' where user_id = 'aa810000-0000-4000-8000-000000000001';

insert into public.categories(id, slug, name_he, name_en, parent_id) values
  ('aa820000-0000-4000-8000-000000000001', 'audit-root', 'שורש', 'Root', null),
  ('aa820000-0000-4000-8000-000000000002', 'audit-empty-root', 'שורש ריק', 'Empty root', null),
  ('aa820000-0000-4000-8000-000000000003', 'audit-child', 'ילד', 'Child', 'aa820000-0000-4000-8000-000000000002');

insert into public.products
  (id, category_id, subcategory_id, slug, name_he, name_en, status, price,
   image_url, short_description_he, short_description_en)
values
  ('aa830000-0000-4000-8000-000000000001', 'aa820000-0000-4000-8000-000000000001',
   null, 'audit-missing', '  ', 'Missing fields', 'draft', null, null, null, null),
  ('aa830000-0000-4000-8000-000000000002', 'aa820000-0000-4000-8000-000000000001',
   null, 'audit-image', 'תמונה', 'Image', 'draft', 20, null, 'קצר', 'Short'),
  ('aa830000-0000-4000-8000-000000000003', 'aa820000-0000-4000-8000-000000000001',
   null, 'audit-drift', 'סטייה', 'Drift', 'draft', 30, 'https://example.invalid/drift.png', 'קצר', 'Short'),
  ('aa830000-0000-4000-8000-000000000004', 'aa820000-0000-4000-8000-000000000001',
   null, 'audit-mismatch', 'אי התאמה', 'Mismatch', 'draft', 40,
   'https://example.invalid/mismatch.png', 'קצר', 'Short');

-- New products must be inserted as draft; the audit only reads the result.
update public.products set status = 'active'
where id in (
  'aa830000-0000-4000-8000-000000000001',
  'aa830000-0000-4000-8000-000000000003',
  'aa830000-0000-4000-8000-000000000004'
);

-- Simulate a legacy row that predates the hierarchy trigger so the report's
-- drift detector is exercised. The transaction rolls back.
alter table public.products disable trigger products_guard_category_hierarchy_trg;
update public.products
set subcategory_id = 'aa820000-0000-4000-8000-000000000003'
where id = 'aa830000-0000-4000-8000-000000000004';
alter table public.products enable trigger products_guard_category_hierarchy_trg;

insert into public.product_images(product_id, image_url, sort_order, alt_he, alt_en) values
  ('aa830000-0000-4000-8000-000000000002', 'https://example.invalid/image.png', 0, null, 'Image');

insert into public.product_variants
  (id, product_id, sku, barcode, is_default, is_active, stock_qty)
values
  ('aa840000-0000-4000-8000-000000000001', 'aa830000-0000-4000-8000-000000000002',
   'AUDIT-IMAGE', null, true, true, 0),
  ('aa840000-0000-4000-8000-000000000002', 'aa830000-0000-4000-8000-000000000003',
   'AUDIT-DRIFT', 'B3', true, true, 5);

insert into public.stock_movements
  (variant_id, delta, previous_qty, resulting_qty, type)
values
  ('aa840000-0000-4000-8000-000000000002', 1, 3, 4, 'purchase_receipt');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aa810000-0000-4000-8000-000000000001', true);

do $$
declare report jsonb := public.catalog_quality_report();
begin
  if (report->'products'->>'total')::int <> 4
    or (report->'products'->>'active')::int <> 3
    or (report->'products'->>'draft')::int <> 1
    or (report->'products'->>'missing_name_he')::int <> 1
    or (report->'products'->>'missing_name_en')::int <> 0
    or (report->'products'->>'missing_short_description_he')::int <> 1
    or (report->'products'->>'missing_short_description_en')::int <> 1
    or (report->'products'->>'missing_image')::int <> 1
    or (report->'products'->>'without_variant')::int <> 2
    or (report->'products'->>'active_without_price')::int <> 1 then
    raise exception 'Product counts are incorrect: %', report->'products';
  end if;
  if (report->'images'->>'total')::int <> 1
    or (report->'images'->>'missing_alt_he')::int <> 1
    or (report->'images'->>'missing_alt_en')::int <> 0 then
    raise exception 'Image counts are incorrect: %', report->'images';
  end if;
  if (report->'variants'->>'total')::int <> 2
    or (report->'variants'->>'zero_stock')::int <> 1
    or (report->'variants'->>'negative_stock')::int <> 0
    or (report->'variants'->>'missing_barcode')::int <> 1
    or (report->'variants'->>'stock_ledger_drift')::int <> 1 then
    raise exception 'Variant counts are incorrect: %', report->'variants';
  end if;
  if (report->'categories'->>'total')::int <> 3
    or (report->'categories'->>'roots')::int <> 2
    or (report->'categories'->>'children')::int <> 1
    or (report->'categories'->>'subcategory_parent_mismatch')::int <> 1
    or (report->'categories'->>'root_without_products')::int <> 0 then
    raise exception 'Category counts are incorrect: %', report->'categories';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'aa810000-0000-4000-8000-000000000002', true);
do $$
begin
  begin
    perform public.catalog_quality_report();
    raise exception 'Customer read the catalog quality report';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
update public.profiles set account_status = 'suspended'
where id = 'aa810000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aa810000-0000-4000-8000-000000000001', true);
do $$
begin
  begin
    perform public.catalog_quality_report();
    raise exception 'Suspended management account retained access';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;
