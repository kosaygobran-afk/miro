-- Synthetic website pricing, holds and replay. All rows roll back.
begin;

insert into auth.users(id, raw_user_meta_data)
values ('e5100000-0000-4000-8000-000000000001', '{"full_name":"Pricing fixture customer"}');

insert into public.categories(id, slug, name_he, name_en) values
 ('e5200000-0000-4000-8000-000000000001','test-checkout-prices','מחירי בדיקה','Checkout pricing fixture'),
 ('e5200000-0000-4000-8000-000000000002','test-checkout-hidden','קטגוריית בדיקה','Hidden pricing fixture');

insert into public.products(id, category_id, slug, name_he, name_en, price, sale_price, tracking_mode, sales_channel) values
 ('e5300000-0000-4000-8000-000000000001','e5200000-0000-4000-8000-000000000001','test-price-percent','אחוז','Percent',100,null,'serial','pos_and_online'),
 ('e5300000-0000-4000-8000-000000000002','e5200000-0000-4000-8000-000000000001','test-price-fixed','קבוע','Fixed',50,32,'serial','pos_and_online'),
 ('e5300000-0000-4000-8000-000000000003','e5200000-0000-4000-8000-000000000001','test-price-round','עיגול','Rounding',10.01,null,'serial','pos_and_online'),
 ('e5300000-0000-4000-8000-000000000004','e5200000-0000-4000-8000-000000000001','test-price-variant','וריאנט','Variant only',null,null,'serial','pos_and_online'),
 ('e5300000-0000-4000-8000-000000000005','e5200000-0000-4000-8000-000000000001','test-price-contact','בירור','No website price',null,12,'serial','pos_and_online'),
 ('e5300000-0000-4000-8000-000000000006','e5200000-0000-4000-8000-000000000002','test-price-hidden','מוסתר','Hidden',100,null,'serial','pos_and_online');

insert into public.product_variants(id, product_id, sku, is_default, is_active, stock_qty, price_override) values
 ('e5400000-0000-4000-8000-000000000001','e5300000-0000-4000-8000-000000000001','PRICING-TEST-1',true,true,12,null),
 ('e5400000-0000-4000-8000-000000000002','e5300000-0000-4000-8000-000000000002','PRICING-TEST-2',true,true,12,46.95),
 ('e5400000-0000-4000-8000-000000000003','e5300000-0000-4000-8000-000000000003','PRICING-TEST-3',true,true,12,null),
 ('e5400000-0000-4000-8000-000000000004','e5300000-0000-4000-8000-000000000004','PRICING-TEST-4',true,true,12,35),
 ('e5400000-0000-4000-8000-000000000005','e5300000-0000-4000-8000-000000000005','PRICING-TEST-5',true,true,12,null),
 ('e5400000-0000-4000-8000-000000000006','e5300000-0000-4000-8000-000000000006','PRICING-TEST-6',true,true,12,null),
 ('e5400000-0000-4000-8000-000000000007','e5300000-0000-4000-8000-000000000002','PRICING-TEST-7',false,true,12,null);
update public.products set status='active' where slug like 'test-price-%';
update public.categories set is_active=false where slug='test-checkout-hidden';

insert into public.product_prices(product_id, role, price) values
 ('e5300000-0000-4000-8000-000000000001','customer',80),
 ('e5300000-0000-4000-8000-000000000002','customer',40);
insert into public.product_public_promotions(product_id, promotion_type, value, scheduled_from, scheduled_until) values
 ('e5300000-0000-4000-8000-000000000001','percent',10,now()-interval '1 hour',now()+interval '1 hour'),
 ('e5300000-0000-4000-8000-000000000002','fixed',7.44,now()-interval '1 hour',null),
 ('e5300000-0000-4000-8000-000000000003','percent',50,null,null),
 ('e5300000-0000-4000-8000-000000000004','fixed',5,now()+interval '1 hour',null);
update public.tax_rates set is_active = false;
insert into public.tax_rates(name, rate, valid_from, is_active)
values ('Synthetic website pricing test rate',18,(now() at time zone 'Asia/Jerusalem')::date,true);
update public.website_payment_publication set paused=false, requested_methods=array['credit_card'];

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);

do $$
declare
  merchant text;
  customer uuid := 'e5100000-0000-4000-8000-000000000001';
  payload jsonb;
  result jsonb;
  item jsonb;
  row_data record;
  totals jsonb := '[]';
  guest_payload jsonb;
  first_result jsonb;
begin
  select merchant_ref into strict merchant from public.website_payment_publication;

  for row_data in
    select * from (values
      ('guest-percent',null::uuid,1,10000,1000,9000),
      ('customer-percent',customer,1,8000,800,7200),
      ('selected-fixed',customer,2,4695,744,3951),
      ('selected-sibling',null::uuid,7,5000,744,4256),
      ('half-agora',null::uuid,3,1001,500,501),
      ('variant-no-base',null::uuid,4,3500,0,3500)
    ) fixture(key, actor, variant_no, unit_price, unit_discount, total)
  loop
    payload := jsonb_build_object('channel','website','idempotency_key','pricing-fixture-'||row_data.key,
      'customer_snapshot',jsonb_build_object('name','Synthetic buyer'),
      'items',jsonb_build_array(jsonb_build_object(
        'variant_id', 'e5400000-0000-4000-8000-00000000000'||row_data.variant_no,
        'quantity',1)));
    if public.commerce_website_items_quoteable(payload->'items',row_data.actor) is not true then
      raise exception 'Priced cart was rejected by eligibility';
    end if;
    result := public.commerce_create_website_intent(payload,row_data.actor,false,0,merchant);
    item := result->'items'->0;
    if (item->>'unit_price_agorot')::bigint is distinct from row_data.unit_price
       or (item->>'discount_per_unit_agorot')::bigint is distinct from row_data.unit_discount
       or (item->>'gross_agorot')::bigint is distinct from row_data.total
       or (item->>'net_agorot')::bigint is distinct from round(row_data.total::numeric/1.18)::bigint
       or (item->>'vat_agorot')::bigint+(item->>'net_agorot')::bigint is distinct from row_data.total
       or (result->'intent'->>'total_agorot')::bigint is distinct from row_data.total then
      totals := totals || jsonb_build_array(jsonb_build_object('case',row_data.key,'expected',row_data.total,
        'actual',item->'gross_agorot','actual_unit',item->'unit_price_agorot','actual_discount',item->'discount_per_unit_agorot'));
    end if;
    if row_data.key='guest-percent' then
      guest_payload := payload;
      first_result := result;
    end if;
  end loop;

  if totals <> '[]'::jsonb then raise exception 'Checkout pricing according to published website rules diverged: %',totals; end if;

  for row_data in select * from (values (5,1),(6,1),(1,99)) invalid(variant_no,quantity)
  loop
    payload := jsonb_build_object('channel','website','idempotency_key','pricing-rejection-'||row_data.variant_no,
      'customer_snapshot',jsonb_build_object('name','Synthetic buyer'),
      'items',jsonb_build_array(jsonb_build_object(
        'variant_id','e5400000-0000-4000-8000-00000000000'||row_data.variant_no,
        'quantity',row_data.quantity)));
    if public.commerce_website_items_quoteable(payload->'items',null) is distinct from false then
      raise exception 'Unavailable cart passed advisory eligibility';
    end if;
    begin
      perform public.commerce_create_website_intent(payload,null,false,0,merchant);
      raise exception 'Unavailable cart created a reservation';
    exception when invalid_parameter_value or sqlstate 'PT409' then null; end;
  end loop;
  if exists(select 1 from public.commerce_intents where idempotency_key like 'pricing-rejection-%') then
    raise exception 'Rejected carts left persisted intents';
  end if;

  update public.product_public_promotions set value=20 where product_id='e5300000-0000-4000-8000-000000000001';
  result := public.commerce_create_website_intent(guest_payload,null,false,0,merchant);
  if result->'intent'->>'id' is distinct from first_result->'intent'->>'id'
    or result->'intent'->>'total_agorot' is distinct from '9000'
    or result->'replayed' is distinct from 'true'::jsonb then
    raise exception 'An identical submission did not recover the original price';
  end if;
  result := public.commerce_create_website_intent(guest_payload||'{"idempotency_key":"pricing-fixture-fresh"}',null,false,0,merchant);
  if result->'intent'->>'total_agorot' is distinct from '8000' then
    raise exception 'A new checkout did not include the current promotion';
  end if;
end $$;

rollback;
