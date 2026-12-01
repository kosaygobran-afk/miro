-- Release-readiness forward fixes (2026-12-01 audit, DB-01..DB-04).
-- Forward-only: applied migrations are never rewritten. Each fix replaces the
-- current function body and preserves signature, security, locking, grants and
-- behavior except the exact defect called out.

-- DB-01: webhook notification response selected created_at from payment_events,
-- which has no such column (42703). Use received_at, matching the table.
create or replace function public.commerce_queue_notification(p_attempt_id uuid,p_event_key text,p_reference jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.payment_attempts%rowtype; v_event uuid; v_outbox uuid; v_provider_event text; v_safe jsonb; v_hash text; v_key text;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Service caller required' using errcode='42501'; end if;
  if length(coalesce(p_event_key,'')) not between 1 and 255 or coalesce((p_reference->>'signature_verified')::boolean,false) is not true then raise exception 'Verified notification required' using errcode='42501'; end if;
  select * into a from public.payment_attempts where id=p_attempt_id for update;
  if not found or a.collection_kind<>'provider_collected' then raise exception 'Attempt not found' using errcode='22023'; end if;
  if p_reference->>'provider' is distinct from a.provider or p_reference->>'environment' is distinct from a.environment or (nullif(p_reference->>'merchant_ref','') is not null and p_reference->>'merchant_ref' is distinct from a.merchant_ref) then raise exception 'Notification binding mismatch' using errcode='PT409'; end if;
  v_provider_event:='notify:'||p_event_key;
  v_safe:=jsonb_build_object('event_type',left(coalesce(p_reference->>'event_type','payment.notification'),80),'received_at',now(),'verification_source','signature');
  v_hash:=encode(public.commerce_digest(coalesce(p_reference->>'raw_body_hash',p_event_key),'sha256'),'hex');
  insert into public.payment_events(provider,environment,merchant_ref,event_key,attempt_id,verified_at,payload_hash,safe_metadata,processing_state,result_state)
  values(a.provider,a.environment,a.merchant_ref,v_provider_event,a.id,now(),v_hash,v_safe,'received','query_queued')
  on conflict(provider,environment,merchant_ref,event_key) do nothing returning id into v_event;
  if v_event is null then select id into v_event from public.payment_events where provider=a.provider and environment=a.environment and merchant_ref=a.merchant_ref and event_key=v_provider_event; end if;
  v_key:='payment-query:'||a.id||':'||v_provider_event;
  insert into public.commerce_outbox(effect_type,aggregate_type,aggregate_id,effect_key,payload)
  values('payment.query','payment_attempt',a.id,v_key,jsonb_build_object('attempt_id',a.id,'event_key',v_provider_event))
  on conflict(effect_key) do nothing returning id into v_outbox;
  if v_outbox is null then select id into v_outbox from public.commerce_outbox where effect_key=v_key; end if;
  return jsonb_build_object('event_id',v_event,'outbox_id',v_outbox,'attempt_id',a.id,'state',a.state,'replayed',(select received_at<now()-interval '1 second' from public.payment_events where id=v_event));
end $$;
revoke all on function public.commerce_queue_notification(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.commerce_queue_notification(uuid,text,jsonb) to service_role;

-- DB-03: capture-exception metadata used to_jsonb('captured_without_order') whose
-- unknown literal made the whole expression fail with 42804. Type it as text.
-- The function was renamed to _core by 20261007010000_pos_integrity_hardening.sql,
-- which wraps it with the intent lock; only the core expression is fixed here and
-- the wrapper's locking and grants are untouched.
create or replace function public.commerce_provider_result_core(p_attempt_id uuid,p_event_key text,p_result jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.payment_attempts%rowtype; i public.commerce_intents%rowtype; ev uuid; v_state text; v_hash text; v_order uuid;
begin
  if auth.role() is distinct from 'service_role' or coalesce((p_result->>'verified')::boolean,false) is not true then raise exception 'Verified service result required' using errcode='42501'; end if;
  if p_result->>'verification_source' is distinct from 'server_query' then raise exception 'Authoritative server status query required' using errcode='42501'; end if;
  select * into a from public.payment_attempts where id=p_attempt_id for update;
  if not found or a.collection_kind<>'provider_collected' then raise exception 'Attempt unavailable' using errcode='22023'; end if;
  if p_result->>'provider' is distinct from a.provider or p_result->>'environment' is distinct from a.environment or p_result->>'merchant_ref' is distinct from a.merchant_ref or p_result->>'currency' is distinct from a.currency or (p_result->>'amount_agorot')::bigint is distinct from a.amount_agorot then raise exception 'Provider binding mismatch' using errcode='PT409'; end if;
  if p_result->>'state'='captured' and nullif(p_result->>'transaction_uid','') is null then raise exception 'Captured payment requires provider transaction UID' using errcode='22023'; end if;
  if nullif(p_result->>'transaction_uid','') is not null and a.transaction_uid is not null and p_result->>'transaction_uid'<>a.transaction_uid then raise exception 'Provider transaction UID is immutable' using errcode='PT409'; end if;
  v_hash:=encode(public.commerce_digest(p_result::text,'sha256'),'hex');
  insert into public.payment_events(provider,environment,merchant_ref,event_key,attempt_id,verified_at,payload_hash,safe_metadata,processing_state,result_state)
  values(a.provider,a.environment,a.merchant_ref,p_event_key,a.id,now(),v_hash,coalesce(p_result->'safe_metadata','{}'::jsonb),'received',p_result->>'state') on conflict(provider,environment,merchant_ref,event_key) do nothing returning id into ev;
  if ev is null then
    if (select payload_hash from public.payment_events where provider=a.provider and environment=a.environment and merchant_ref=a.merchant_ref and event_key=p_event_key) is distinct from v_hash then raise exception 'Provider event key payload conflict' using errcode='PT409'; end if;
    return jsonb_build_object('attempt_id',a.id,'state',a.state,'order_id',(select finalized_order_id from public.commerce_intents where id=a.intent_id),'replayed',true);
  end if;
  v_state:=p_result->>'state';
  if v_state not in ('pending','authorized','captured','declined','voided','unknown') then raise exception 'Invalid provider state' using errcode='22023'; end if;
  if a.state='authorized' and v_state not in ('authorized','captured','voided','unknown') then raise exception 'Non-monotonic provider result' using errcode='PT409'; end if;
  if v_state='captured' and p_result->>'transaction_kind' is distinct from 'charge' then raise exception 'Only a verified charge can finalize an order' using errcode='PT409'; end if;
  if a.state in ('captured','refunded','partially_refunded') and v_state<>'captured' then raise exception 'Non-monotonic provider result' using errcode='PT409'; end if;
  if a.state in ('declined','voided') and v_state not in (a.state) then raise exception 'Non-monotonic provider result' using errcode='PT409'; end if;
  update public.payment_attempts set state=case when a.state in ('refunded','partially_refunded') and v_state='captured' then a.state else v_state end,verified_collection_state=v_state,transaction_uid=coalesce(nullif(p_result->>'transaction_uid',''),transaction_uid),safe_metadata=coalesce(p_result->'safe_metadata','{}'::jsonb),updated_at=now() where id=a.id;
  update public.payment_events set processing_state='applied' where id=ev;
  if v_state='captured' then
    begin
      v_order:= (public.commerce_finalize_intent(a.intent_id)->>'order_id')::uuid;
    exception when sqlstate 'PT409' or sqlstate '22023' then
      update public.payment_attempts set state='exception',safe_metadata=jsonb_set(coalesce(safe_metadata,'{}'::jsonb),'{fulfillment_exception}',to_jsonb('captured_without_order'::text),true),updated_at=now() where id=a.id;
      update public.commerce_intents set status='exception',updated_at=now() where id=a.intent_id;
      update public.payment_events set processing_state='exception' where id=ev;
      insert into public.commerce_outbox(effect_type,aggregate_type,aggregate_id,effect_key,payload) values('payment.capture_exception','payment_attempt',a.id,'capture-exception:'||a.id,jsonb_build_object('attempt_id',a.id,'intent_id',a.intent_id,'transaction_uid',p_result->>'transaction_uid')) on conflict(effect_key) do nothing;
    end;
  end if;
  return jsonb_build_object('attempt_id',a.id,'state',v_state,'order_id',v_order,'replayed',false);
end $$;
revoke all on function public.commerce_provider_result_core(uuid,text,jsonb) from public,anon,authenticated,service_role;

-- DB-02: both expense attachment functions selected a bare "role" from a join of
-- user_roles and profiles, which both define (42702 ambiguous). Qualify ur.role.
create or replace function public.commerce_expense_attachment_add(p_expense_id uuid,p_actor_id uuid,p_metadata jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.commerce_expenses%rowtype; r public.commerce_expense_attachments%rowtype; v_role text;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Service caller required' using errcode='42501'; end if;
  select ur.role into v_role from public.user_roles ur join public.profiles p on p.id=ur.user_id where ur.user_id=p_actor_id and p.account_status='active';
  if coalesce(v_role,'') not in ('admin','ceo') then raise exception 'Active management actor required' using errcode='42501'; end if;
  select * into e from public.commerce_expenses where id=p_expense_id for update;
  if not found or e.state in ('paid','void','corrected') then raise exception 'Expense unavailable for attachment' using errcode='PT409'; end if;
  if (p_metadata->>'storage_key') not like p_actor_id::text||'/%' or (p_metadata->>'byte_size')::bigint not between 1 and 5242880 or p_metadata->>'detected_mime' not in ('application/pdf','image/jpeg','image/png','image/webp') or (p_metadata->>'sha256') !~ '^[0-9a-f]{64}$' then raise exception 'Invalid private attachment metadata' using errcode='22023'; end if;
  insert into public.commerce_expense_attachments(expense_id,storage_key,original_name,detected_mime,byte_size,sha256,uploaded_by)
  values(p_expense_id,p_metadata->>'storage_key',left(p_metadata->>'original_name',255),p_metadata->>'detected_mime',(p_metadata->>'byte_size')::bigint,p_metadata->>'sha256',p_actor_id) returning * into r;
  return jsonb_build_object('id',r.id,'expense_id',r.expense_id,'storage_key',r.storage_key,'original_name',r.original_name,'detected_mime',r.detected_mime,'byte_size',r.byte_size,'sha256',r.sha256,'created_at',r.created_at);
end $$;
revoke all on function public.commerce_expense_attachment_add(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.commerce_expense_attachment_add(uuid,uuid,jsonb) to service_role;

create or replace function public.commerce_expense_attachment_remove(p_attachment_id uuid,p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.commerce_expense_attachments%rowtype; e public.commerce_expenses%rowtype; v_role text;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Service caller required' using errcode='42501'; end if;
  select ur.role into v_role from public.user_roles ur join public.profiles p on p.id=ur.user_id where ur.user_id=p_actor_id and p.account_status='active';
  if coalesce(v_role,'') not in ('admin','ceo') then raise exception 'Active management actor required' using errcode='42501'; end if;
  select * into a from public.commerce_expense_attachments where id=p_attachment_id for update;
  if not found then raise exception 'Attachment not found' using errcode='22023'; end if;
  select * into e from public.commerce_expenses where id=a.expense_id for update;
  if e.state in ('paid','void','corrected') then raise exception 'Posted evidence is immutable' using errcode='PT409'; end if;
  delete from public.commerce_expense_attachments where id=a.id;
  return jsonb_build_object('id',a.id,'storage_key',a.storage_key,'deleted',true);
end $$;
revoke all on function public.commerce_expense_attachment_remove(uuid,uuid) from public,anon,authenticated;
grant execute on function public.commerce_expense_attachment_remove(uuid,uuid) to service_role;

-- DB-04: obsolete product-intake function exists only in the linked database (its
-- source migration was removed); it references nonexistent public.digest(text,unknown)
-- and has no callers in the current source, scripts or tests. Drop every overload.
do $$
declare r record;
begin
  for r in
    select pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='create_product_intake'
  loop
    execute format('drop function if exists public.create_product_intake(%s)',r.args);
  end loop;
end $$;
