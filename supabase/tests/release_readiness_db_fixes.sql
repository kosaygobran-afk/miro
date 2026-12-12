-- Regression probes for the 2026-12-01 release-readiness forward migration
-- (20261201010000_release_readiness_db_fixes.sql): DB-01 webhook notification
-- timestamp, DB-02 expense attachment role ambiguity, DB-03 untyped
-- capture-exception metadata, DB-04 obsolete intake function removal.
-- Disposable fixtures only; everything rolls back.
begin;

insert into auth.users(id,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000aa01','{"full_name":"Readiness CEO"}'),
 ('00000000-0000-0000-0000-00000000aa02','{"full_name":"Readiness Customer"}');
update public.user_roles set role='ceo' where user_id='00000000-0000-0000-0000-00000000aa01';

insert into public.categories(id,slug,name_he,name_en,is_active)
values ('00000000-0000-0000-0000-00000000aa10','readiness-fixture','בדיקת שחרור','Readiness fixture',true);
insert into public.products(id,category_id,slug,name_he,name_en,price,inventory_count,tracking_mode,sales_channel)
values ('00000000-0000-0000-0000-00000000aa11','00000000-0000-0000-0000-00000000aa10','readiness-prod','מוצר בדיקה','Readiness product',100,10,'serial','pos_and_online');
update public.products set status='active' where id='00000000-0000-0000-0000-00000000aa11';
insert into public.product_variants(id,product_id,sku,is_default,is_active,stock_qty,pos_enabled,pos_price)
values ('00000000-0000-0000-0000-00000000aa13','00000000-0000-0000-0000-00000000aa11','RR-1',true,true,10,true,100);

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000aa01',true);

do $$ declare a jsonb; begin
  a:=public.commerce_create_intent(jsonb_build_object('channel','pos','idempotency_key','readiness-intent-001','customer_snapshot',jsonb_build_object('name','Fictional buyer'),
    'items',jsonb_build_array(jsonb_build_object('variant_id','00000000-0000-0000-0000-00000000aa13','quantity',2))));
  perform set_config('rr.intent',(a->'intent'->>'id'),true);
end $$;

reset role;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claim.sub','',true);

-- Provider attempt used by the webhook and capture-exception probes.
do $$ declare x jsonb; begin
  x:=public.commerce_start_provider_attempt(jsonb_build_object('intent_id',current_setting('rr.intent')::uuid,'method','bit','idempotency_key','readiness-provider-001','amount_agorot',20000,'provider','payplus','environment','sandbox','merchant_ref','rr-merchant'),'00000000-0000-0000-0000-00000000aa01',null);
  perform set_config('rr.attempt',(x->'attempt'->>'id'),true);
end $$;

-- DB-01: a verified webhook notification returns JSON with a boolean replayed
-- value (no 42703 from a nonexistent created_at) and replay keeps one
-- event/outbox effect.
do $$ declare r jsonb; v_attempt uuid:=current_setting('rr.attempt')::uuid; v_ref jsonb; v_outbox_id text; begin
  v_ref:=jsonb_build_object('signature_verified',true,'provider','payplus','environment','sandbox','merchant_ref','rr-merchant','raw_body_hash','rr-hash-1');
  r:=public.commerce_queue_notification(v_attempt,'evt-rr-001',v_ref);
  if (r->>'replayed') is null or (r->>'replayed')::boolean is not false then raise exception 'First notification must report replayed=false'; end if;
  if (select count(*) from public.payment_events where event_key='notify:evt-rr-001')<>1 then raise exception 'Notification event not recorded exactly once'; end if;
  if (select count(*) from public.commerce_outbox where effect_type='payment.query')<>1 then raise exception 'Notification outbox row not recorded exactly once'; end if;
  v_outbox_id:=r->>'outbox_id';
  r:=public.commerce_queue_notification(v_attempt,'evt-rr-001',v_ref);
  if (r->>'replayed')::boolean is distinct from true then raise exception 'Immediate duplicate must report replayed=true'; end if;
  if (r->>'event_id') is distinct from (select id::text from public.payment_events where event_key='notify:evt-rr-001') then raise exception 'Replay must return the original event id'; end if;
  if v_outbox_id is null or (r->>'outbox_id') is distinct from v_outbox_id then raise exception 'Replay must return the original outbox id'; end if;
  if (select count(*) from public.payment_events where event_key='notify:evt-rr-001')<>1 or (select count(*) from public.commerce_outbox where effect_type='payment.query')<>1 then raise exception 'Replay duplicated event or outbox effect'; end if;
  begin
    perform public.commerce_queue_notification(v_attempt,'evt-rr-002',jsonb_build_object('signature_verified',false,'provider','payplus','environment','sandbox'));
    raise exception 'Unverified notification was accepted';
  exception when sqlstate '42501' then null; end;
end $$;

-- DB-01 guard: browser roles stay denied.
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000aa02',true);
do $$ begin
  begin
    perform public.commerce_queue_notification(current_setting('rr.attempt')::uuid,'evt-rr-003',jsonb_build_object('signature_verified',true));
    raise exception 'Non-service caller queued a notification';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claim.sub','',true);

-- DB-03: when finalization raises PT409, the capture-exception path must record
-- typed safe metadata (no 42804), mark attempt/intent/event as exception and
-- emit exactly one capture-exception outbox row.
do $$ declare v_attempt uuid:=current_setting('rr.attempt')::uuid; v_intent uuid:=current_setting('rr.intent')::uuid; r jsonb; begin
  update public.commerce_intents set status='cancelled' where id=v_intent;
  r:=public.commerce_provider_result(v_attempt,'capture-rr-exception',jsonb_build_object('verified',true,'verification_source','server_query','provider','payplus','environment','sandbox','merchant_ref','rr-merchant','amount_agorot',20000,'currency','ILS','state','captured','transaction_uid','rr-tx-001','transaction_kind','charge','safe_metadata','{}'::jsonb));
  if (select state from public.payment_attempts where id=v_attempt)<>'exception' then raise exception 'Capture exception did not mark attempt as exception'; end if;
  if (select safe_metadata->>'fulfillment_exception' from public.payment_attempts where id=v_attempt)<>'captured_without_order' then raise exception 'Capture exception metadata missing typed reason'; end if;
  if (select processing_state from public.payment_events where event_key='capture-rr-exception')<>'exception' then raise exception 'Capture exception event not marked exception'; end if;
  if (select status from public.commerce_intents where id=v_intent)<>'exception' then raise exception 'Capture exception intent not marked exception'; end if;
  if (select count(*) from public.commerce_outbox where effect_type='payment.capture_exception' and aggregate_id=v_attempt)<>1 then raise exception 'Exactly one capture-exception outbox row required'; end if;
end $$;

-- DB-02: active CEO add/remove succeed (no 42702 ambiguous role); a customer
-- actor is denied; posted evidence stays immutable.
do $$ declare v_expense uuid; v_att uuid; v_meta jsonb; begin
  insert into public.commerce_expenses(expense_date,category,net_agorot,vat_agorot,gross_agorot,created_by)
  values (current_date,'readiness-fixture',100,18,118,'00000000-0000-0000-0000-00000000aa01') returning id into v_expense;
  v_meta:=jsonb_build_object('storage_key','00000000-0000-0000-0000-00000000aa01/rr.pdf','original_name','rr.pdf','detected_mime','application/pdf','byte_size',1024,'sha256',repeat('a',64));
  v_att:=(public.commerce_expense_attachment_add(v_expense,'00000000-0000-0000-0000-00000000aa01',v_meta)->>'id')::uuid;
  if v_att is null then raise exception 'CEO attachment add did not return an id'; end if;
  if (public.commerce_expense_attachment_remove(v_att,'00000000-0000-0000-0000-00000000aa01')->>'deleted')::boolean is not true then raise exception 'CEO attachment remove did not delete'; end if;
  begin
    perform public.commerce_expense_attachment_add(v_expense,'00000000-0000-0000-0000-00000000aa02',v_meta);
    raise exception 'Non-management actor attached evidence';
  exception when sqlstate '42501' then null; end;
  v_att:=(public.commerce_expense_attachment_add(v_expense,'00000000-0000-0000-0000-00000000aa01',v_meta)->>'id')::uuid;
  update public.commerce_expenses set state='paid' where id=v_expense;
  begin
    perform public.commerce_expense_attachment_remove(v_att,'00000000-0000-0000-0000-00000000aa01');
    raise exception 'Posted evidence was mutated';
  exception when sqlstate 'PT409' then null; end;
end $$;

-- DB-04: the obsolete intake function is gone from the schema.
do $$ begin
  if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='create_product_intake') then
    raise exception 'Obsolete create_product_intake still present';
  end if;
end $$;

rollback;
