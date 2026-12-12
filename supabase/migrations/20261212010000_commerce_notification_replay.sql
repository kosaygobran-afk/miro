-- Report a webhook replay when its event already exists, even in the same transaction.
-- Preserve the existing notification binding, outbox key and service-only grants.
create or replace function public.commerce_queue_notification(
  p_attempt_id uuid,
  p_event_key text,
  p_reference jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.payment_attempts%rowtype;
  v_event uuid;
  v_outbox uuid;
  v_provider_event text;
  v_safe jsonb;
  v_hash text;
  v_key text;
  v_replayed boolean;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service caller required' using errcode = '42501';
  end if;
  if length(coalesce(p_event_key, '')) not between 1 and 255
    or coalesce((p_reference->>'signature_verified')::boolean, false) is not true then
    raise exception 'Verified notification required' using errcode = '42501';
  end if;

  select * into a from public.payment_attempts where id = p_attempt_id for update;
  if not found or a.collection_kind <> 'provider_collected' then
    raise exception 'Attempt not found' using errcode = '22023';
  end if;
  if p_reference->>'provider' is distinct from a.provider
    or p_reference->>'environment' is distinct from a.environment
    or (nullif(p_reference->>'merchant_ref', '') is not null
      and p_reference->>'merchant_ref' is distinct from a.merchant_ref) then
    raise exception 'Notification binding mismatch' using errcode = 'PT409';
  end if;

  v_provider_event := 'notify:' || p_event_key;
  v_safe := jsonb_build_object(
    'event_type', left(coalesce(p_reference->>'event_type', 'payment.notification'), 80),
    'received_at', now(),
    'verification_source', 'signature'
  );
  v_hash := encode(
    public.commerce_digest(coalesce(p_reference->>'raw_body_hash', p_event_key), 'sha256'),
    'hex'
  );
  insert into public.payment_events(
    provider, environment, merchant_ref, event_key, attempt_id, verified_at,
    payload_hash, safe_metadata, processing_state, result_state
  )
  values (
    a.provider, a.environment, a.merchant_ref, v_provider_event, a.id, now(),
    v_hash, v_safe, 'received', 'query_queued'
  )
  on conflict (provider, environment, merchant_ref, event_key) do nothing
  returning id into v_event;

  v_replayed := v_event is null;
  if v_replayed then
    select id into v_event from public.payment_events
      where provider = a.provider and environment = a.environment
        and merchant_ref = a.merchant_ref and event_key = v_provider_event;
  end if;

  v_key := 'payment-query:' || a.id || ':' || v_provider_event;
  insert into public.commerce_outbox(
    effect_type, aggregate_type, aggregate_id, effect_key, payload
  )
  values (
    'payment.query', 'payment_attempt', a.id, v_key,
    jsonb_build_object('attempt_id', a.id, 'event_key', v_provider_event)
  )
  on conflict (effect_key) do nothing
  returning id into v_outbox;
  if v_outbox is null then
    select id into v_outbox from public.commerce_outbox where effect_key = v_key;
  end if;

  return jsonb_build_object(
    'event_id', v_event,
    'outbox_id', v_outbox,
    'attempt_id', a.id,
    'state', a.state,
    'replayed', v_replayed
  );
end;
$$;

revoke all on function public.commerce_queue_notification(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.commerce_queue_notification(uuid, text, jsonb) to service_role;
