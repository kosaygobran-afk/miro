-- Isolated commerce verifier only. No production catalog or contact data.
insert into public.categories (id, slug, name_he, name_en)
values ('00000000-0000-4000-8000-000000008001', 'shopping-review', 'בדיקת חנות', 'Shopping review');

insert into public.products (id, category_id, slug, name_he, name_en, price, status, is_active, tracking_mode)
values
  ('00000000-0000-4000-8000-000000008011', '00000000-0000-4000-8000-000000008001', 'review-camera', 'מצלמת בדיקה', 'Review camera', 120.00, 'draft', false, 'none'),
  ('00000000-0000-4000-8000-000000008012', '00000000-0000-4000-8000-000000008001', 'review-mount', 'מתאם בדיקה', 'Review mount', 30.00, 'draft', false, 'none');

insert into public.product_variants (id, product_id, sku, color_he, color_en, price_override, stock_qty, is_default)
values
  ('00000000-0000-4000-8000-000000008021', '00000000-0000-4000-8000-000000008011', 'SHOP-CAM-BASE', 'שחור', 'Black', null, 30, true),
  ('00000000-0000-4000-8000-000000008022', '00000000-0000-4000-8000-000000008011', 'SHOP-CAM-ALT', 'לבן', 'White', 135.00, 30, false),
  ('00000000-0000-4000-8000-000000008023', '00000000-0000-4000-8000-000000008012', 'SHOP-MOUNT', 'שחור', 'Black', null, 30, true);

insert into public.product_public_promotions (product_id, promotion_type, value)
values ('00000000-0000-4000-8000-000000008011', 'percent', 10);

insert into public.product_prices(product_id, role, price)
values
  ('00000000-0000-4000-8000-000000008011', 'worker', 90.00),
  ('00000000-0000-4000-8000-000000008012', 'worker', 24.00);

insert into public.product_optional_offer_sets (parent_product_id, revision)
values ('00000000-0000-4000-8000-000000008011', 1);

insert into public.product_optional_offers
  (id, parent_product_id, target_product_id, target_variant_id, kind, label_he, label_en, pricing_mode, discount_bps)
values ('00000000-0000-4000-8000-000000008031', '00000000-0000-4000-8000-000000008011',
  '00000000-0000-4000-8000-000000008012', '00000000-0000-4000-8000-000000008023',
  'complementary', 'מתאם חיבור', 'Camera mount', 'percent', 2500);

update public.products set status = 'active', is_active = true
where id in (
  '00000000-0000-4000-8000-000000008011',
  '00000000-0000-4000-8000-000000008012'
);
