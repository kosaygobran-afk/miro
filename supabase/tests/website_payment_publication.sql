begin;

insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values
 ('e4100000-0000-4000-8000-000000000001', 'payment-ceo@example.invalid', now(), '{}'),
 ('e4100000-0000-4000-8000-000000000002', 'payment-admin@example.invalid', now(), '{}'),
 ('e4100000-0000-4000-8000-000000000003', 'payment-buyer@example.invalid', now(), '{}'),
 ('e4100000-0000-4000-8000-000000000004', 'payment-worker@example.invalid', now(), '{}');
update public.user_roles set role = 'ceo' where user_id = 'e4100000-0000-4000-8000-000000000001';
update public.user_roles set role = 'admin' where user_id = 'e4100000-0000-4000-8000-000000000002';
update public.user_roles set role = 'worker' where user_id = 'e4100000-0000-4000-8000-000000000004';
insert into public.categories(id, slug, name_en, name_he)
values ('e4100000-0000-4000-8000-000000000010','test-policy-camera','Policy test','בדיקת מדיניות');
insert into public.products(id, category_id, slug, name_en, name_he, price, tracking_mode, sales_channel)
values ('e4100000-0000-4000-8000-000000000011','e4100000-0000-4000-8000-000000000010',
 'test-policy-camera','Policy test camera','מצלמת בדיקה',100,'serial','pos_and_online');
insert into public.product_variants(id, product_id, sku, is_default, is_active, stock_qty)
values ('e4100000-0000-4000-8000-000000000012','e4100000-0000-4000-8000-000000000011','TEST-PAY-POLICY',true,true,3);
update public.products set status = 'active' where id = 'e4100000-0000-4000-8000-000000000011';

-- Confirm that a failed mandatory audit insert rolls back publication.
create function pg_temp.reject_test_payment_audit() returns trigger language plpgsql as $$
begin
  if new.action = 'website_test_payment_policy_published'
    and current_setting('test.reject_payment_audit', true) = 'on' then
    raise exception 'Synthetic audit failure' using errcode = 'PT418';
  end if;
  return new;
end $$;
create trigger reject_test_payment_audit before insert on public.audit_events
for each row execute function pg_temp.reject_test_payment_audit();

select set_config('test.payment_payload',
  '{"channel":"website","idempotency_key":"publication-fixture-001","items":[{"variant_id":"e4100000-0000-4000-8000-000000000012","quantity":1}]}',
  true);
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','e4100000-0000-4000-8000-000000000001',true);
do $$ begin
  begin
    perform public.publish_test_website_payments(auth.uid(),0,false,array['credit_card'],1);
    raise exception 'Direct authenticated publish accepted';
  exception when insufficient_privilege then null; end;
  begin
    update public.website_payment_publication set paused = false;
    raise exception 'Direct authenticated update accepted';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','e4100000-0000-4000-8000-000000000003',true);
do $$ begin
  begin
    perform public.commerce_create_intent(current_setting('test.payment_payload')::jsonb);
    raise exception 'Direct authenticated website create accepted';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claim.sub','',true);
do $$
declare
  ceo uuid := 'e4100000-0000-4000-8000-000000000001';
  admin uuid := 'e4100000-0000-4000-8000-000000000002';
  buyer uuid := 'e4100000-0000-4000-8000-000000000003';
  worker uuid := 'e4100000-0000-4000-8000-000000000004';
  merchant text;
  payload jsonb := current_setting('test.payment_payload')::jsonb;
  intent uuid;
  attempt uuid;
  terms jsonb;
  invalid_terms jsonb;
  capture jsonb;
begin
  select merchant_ref into strict merchant from public.website_payment_publication;
  begin
    perform public.commerce_create_website_intent(payload,buyer,false,0,merchant);
    raise exception 'Default paused policy wrote an intent';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.publish_test_website_payments(admin,0,false,array['credit_card'],3);
    raise exception 'Admin published';
  exception when insufficient_privilege then null; end;
  begin
    perform public.publish_test_website_payments(ceo,0,false,array['apple_pay'],1);
    raise exception 'Unsupported method published';
  exception when invalid_parameter_value then null; end;
  perform set_config('test.reject_payment_audit','on',true);
  begin
    perform public.publish_test_website_payments(ceo,0,false,array['credit_card'],3);
    raise exception 'Publish succeeded without audit';
  exception when sqlstate 'PT418' then null; end;
  if (select revision from public.website_payment_publication) <> 0 then
    raise exception 'Failed audit left a publication revision';
  end if;
  perform set_config('test.reject_payment_audit','off',true);
  perform public.publish_test_website_payments(ceo,0,false,array['credit_card'],3);
  begin
    perform public.publish_test_website_payments(ceo,0,true,array['credit_card'],3);
    raise exception 'Stale publish accepted';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.commerce_create_website_intent(payload,worker,false,1,merchant);
    raise exception 'Worker created payment reservation';
  exception when insufficient_privilege then null; end;
  begin
    perform public.commerce_create_website_intent(payload,buyer,false,0,merchant);
    raise exception 'Stale policy reserved stock';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.commerce_create_website_intent(payload,buyer,false,1,'other-binding');
    raise exception 'Stale merchant reserved stock';
  exception when sqlstate 'PT409' then null; end;
  if exists (select 1 from public.commerce_intents where idempotency_key = payload->>'idempotency_key') then
    raise exception 'Rejected checkout wrote an intent';
  end if;
  intent := (public.commerce_create_website_intent(payload,buyer,false,1,merchant)->'intent'->>'id')::uuid;
  if auth.uid() is not null then raise exception 'RPC leaked customer identity'; end if;
  if (select website_test_merchant_ref from public.commerce_intents where id = intent) is distinct from merchant then
    raise exception 'Website intent has no saved provider binding';
  end if;
  terms := jsonb_build_object('intent_id',intent,'method','credit_card','installments',3,
    'expected_policy_revision',1,'expected_intent_revision',1,'amount_agorot',10000,
    'idempotency_key','test-publication-payment','provider','mock','environment','sandbox','merchant_ref',merchant);
  -- Treat this disposable reservation as a row created before publication existed.
  update public.commerce_intents set website_test_merchant_ref = null where id = intent;
  begin
    perform public.commerce_create_website_intent(payload,buyer,false,1,merchant);
    raise exception 'Legacy reservation adopted the current publication binding';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.commerce_start_provider_attempt(terms,buyer,null);
    raise exception 'Legacy reservation started a mock payment';
  exception when sqlstate 'PT409' then null; end;
  update public.commerce_intents set website_test_merchant_ref = merchant where id = intent;
  foreach invalid_terms in array array[
    terms || '{"method":"bit","installments":1}', terms || '{"installments":4}',
    terms || '{"expected_policy_revision":0}', terms || '{"provider":"payplus"}'
  ] loop
    begin
      perform public.commerce_start_provider_attempt(invalid_terms,buyer,null);
      raise exception 'Rejected payment wrote an attempt';
    exception when sqlstate 'PT409' then null; end;
  end loop;
  if exists (select 1 from public.payment_attempts where intent_id = intent) then
    raise exception 'Rejected payment left an attempt';
  end if;
  attempt := (public.commerce_start_provider_attempt(terms,buyer,null)->'attempt'->>'id')::uuid;
  perform public.publish_test_website_payments(ceo,1,true,array['credit_card'],3);
  begin
    perform public.commerce_start_provider_attempt(terms,buyer,null);
    raise exception 'Paused policy returned a saved attempt';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.commerce_create_website_intent(
      payload || '{"idempotency_key":"publication-paused-fixture"}',null,false,2,merchant);
    raise exception 'Paused checkout wrote a guest intent';
  exception when sqlstate 'PT409' then null; end;
  capture := jsonb_build_object('verified',true,'verification_source','server_query',
    'provider','mock','environment','sandbox','merchant_ref',merchant,
    'amount_agorot',10000,'currency','ILS','state','captured',
    'transaction_uid','publication-fixture-tx','transaction_kind','charge');
  perform public.commerce_provider_result(attempt,'test-publication-capture',capture);
  perform public.commerce_provider_result(attempt,'test-publication-capture',capture);
  if (select count(*) from public.orders where commerce_intent_id = intent) <> 1
    or (select count(*) from public.order_payments where commerce_attempt_id = attempt) <> 1
    or (select stock_qty from public.product_variants where id = 'e4100000-0000-4000-8000-000000000012') <> 2 then
    raise exception 'Late capture did not settle exactly once';
  end if;
end $$;

reset role;
do $$ begin
  if (select count(*) from public.audit_events
      where action = 'website_test_payment_policy_published'
      and user_id = 'e4100000-0000-4000-8000-000000000001') <> 2 then
    raise exception 'Publish and pause did not leave exactly two audit events';
  end if;
end $$;
rollback;
