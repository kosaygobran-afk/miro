-- The benchmark runner calls this only within its disposable loopback cluster.
begin;
insert into public.products (
  id, category_id, subcategory_id, slug, name_he, name_en,
  short_description_he, short_description_en, price, sort_order, is_featured
)
select md5('perf-product-' || n)::uuid,
  md5('perf-root-' || ((n - 1) % 12 + 1))::uuid,
  md5('perf-child-' || ((n - 1) % 12 + 1) || '-' || ((n - 1) / 12 % 4 + 1))::uuid,
  'perf-product-' || n, 'מצלמת בדיקה ' || n, 'Benchmark camera ' || n,
  'בדיקת ביצועים ' || n, 'Synthetic catalog performance item ' || n,
  100 + n % 50, n, n % 50 = 0
from generate_series(:first, :last) n;

insert into public.product_variants (
  product_id, sku, barcode, color_he, color_en, stock_qty, price_override, is_default
)
select md5('perf-product-' || n)::uuid, 'CATALOG-PRF-' || n || '-' || v,
  '66' || lpad(n::text, 9, '0') || v, 'צבע ' || v, 'Color ' || v,
  2 + n % 7, case when v = 2 then 149.50 end, v = 1
from generate_series(:first, :last) n cross join generate_series(1, 2) v;

insert into public.product_images (product_id, image_url, alt_he, alt_en, sort_order)
select md5('perf-product-' || n)::uuid, '/images/catalog/dome-0' || i || '.svg',
  'תמונת בדיקה', 'Benchmark photo', i
from generate_series(:first, :last) n cross join generate_series(1, 2) i
where i = 1 or n % 2 = 0;

insert into public.product_prices (product_id, role, price)
select md5('perf-product-' || n)::uuid, 'worker', 80
from generate_series(:first, :last) n where n % 5 = 0;

insert into public.product_public_promotions (product_id, promotion_type, value)
select md5('perf-product-' || n)::uuid, 'percent', 10
from generate_series(:first, :last) n where n % 20 = 0;

update public.products set status = 'active', is_active = true
where id in (select md5('perf-product-' || n)::uuid from generate_series(:first, :last) n);

insert into public.storefront_rail_items (product_id, sort_order)
select md5('perf-product-' || n)::uuid, n
from generate_series(:first, :last) n where n % 50 = 0;
commit;

analyze public.categories;
analyze public.products;
analyze public.product_variants;
analyze public.product_images;
analyze public.product_prices;
analyze public.product_public_promotions;
analyze public.storefront_rail_items;
