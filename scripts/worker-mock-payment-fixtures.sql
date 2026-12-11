-- Only the disposable commerce integration runner installs these routines.
begin;

do $$ begin
  if inet_server_addr() is distinct from '127.0.0.1'::inet
    or not exists (
      select 1 from public.categories
      where id = '00000000-0000-4000-8000-000000008001' and slug = 'shopping-review'
    )
    or not exists (
      select 1 from auth.users
      where id = '00000000-0000-4000-8000-000000009905' and email = 'fixture-worker@local.test'
    ) then
    raise exception 'Worker mock checkout requires the disposable loopback fixture';
  end if;
end $$;

set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000009902';
update public.products set sales_channel = 'online_checkout', tracking_mode = 'serial'
where id in ('00000000-0000-4000-8000-000000008011', '00000000-0000-4000-8000-000000008012');
set local "request.jwt.claim.sub" = '';

create function public.worker_mock_checkout_actor_allowed()
returns boolean language sql stable set search_path = '' as $$
  select (
    auth.role() = 'service_role'
    and current_setting('miro.worker_mock_checkout', true) = 'on'
    and public.active_app_role() = 'worker'
  ) is true;
$$;
revoke all on function public.worker_mock_checkout_actor_allowed() from public, anon, authenticated, service_role;

-- Reuse the source functions for locks, stock, VAT, offer snapshots and replay.
-- Only the guarded fixture entry can substitute verified worker pricing.
do $$
declare
  patch record;
  v_definition text;
begin
  for patch in select * from (values
    ('public.commerce_create_intent(jsonb)',
      'v_role is distinct from ''customer''',
      '(v_role is distinct from ''customer'' and not public.worker_mock_checkout_actor_allowed())'),
    ('public.commerce_create_intent_core(jsonb)',
      'v_role is distinct from ''customer''',
      '(v_role is distinct from ''customer'' and not public.worker_mock_checkout_actor_allowed())'),
    ('public.commerce_create_intent_core(jsonb)',
      'r.user_id=v_customer_id and r.role=''customer''',
      'r.user_id=v_customer_id and (r.role=''customer'' or (v_channel=''website'' and r.user_id=v_actor and public.worker_mock_checkout_actor_allowed()))'),
    ('public.commerce_create_intent_core(jsonb)',
      'v_money_per_unit:=round(coalesce(v_variant.price_override,v_variant.sale_price,(select pp.price from public.product_prices pp where pp.product_id=v_variant.product_id and pp.role=''customer''),v_variant.price)*100)::bigint;',
      'if public.worker_mock_checkout_actor_allowed() then v_money_per_unit:=public.optional_offer_catalog_price_agorot(v_vid); else v_money_per_unit:=round(coalesce(v_variant.price_override,v_variant.sale_price,(select pp.price from public.product_prices pp where pp.product_id=v_variant.product_id and pp.role=''customer''),v_variant.price)*100)::bigint; end if;'),
    ('public.commerce_create_optional_offers_intent_impl(jsonb,boolean)',
      'public.active_app_role() is distinct from ''customer''',
      '(public.active_app_role() is distinct from ''customer'' and not public.worker_mock_checkout_actor_allowed())'),
    ('public.commerce_start_attempt(jsonb)',
      'v_role is distinct from ''customer''',
      '(v_role is distinct from ''customer'' and (public.worker_mock_checkout_actor_allowed() and v_kind = ''provider_collected'' and v_provider = ''mock'' and v_env = ''sandbox'' and coalesce((p_payload->>''amount_agorot'')::bigint, i.total_agorot) = i.total_agorot) is not true)')
  ) as patches(signature, previous, replacement) loop
    select pg_get_functiondef(patch.signature::regprocedure) into v_definition;
    if length(v_definition) - length(replace(v_definition, patch.previous, '')) <> length(patch.previous) then
      raise exception 'Unexpected checkout definition in worker mock fixture for %', patch.signature;
    end if;
    execute replace(v_definition, patch.previous, patch.replacement);
  end loop;
end $$;

create function public.commerce_create_mock_worker_intent(p_payload jsonb, p_actor_id uuid)
returns jsonb language plpgsql security definer
set search_path = ''
set "miro.worker_mock_checkout" = 'on'
as $$
declare
  previous_subject text := current_setting('request.jwt.claim.sub', true);
  result jsonb;
begin
  if auth.role() is distinct from 'service_role' or auth.uid() is not null or p_actor_id is null
    or p_payload->>'channel' is distinct from 'website' then
    raise exception 'Forbidden mock fixture call' using errcode = '42501';
  end if;
  perform set_config('request.jwt.claim.sub', p_actor_id::text, true);
  if not public.worker_mock_checkout_actor_allowed() then
    raise exception 'Active worker required' using errcode = '42501';
  end if;
  if exists (select 1 from jsonb_array_elements(p_payload->'items') line where line ? 'offer_id') then
    result := public.commerce_create_optional_offers_intent(p_payload);
  else
    result := public.commerce_create_intent(p_payload);
  end if;
  perform set_config('request.jwt.claim.sub', coalesce(previous_subject, ''), true);
  return result;
end $$;
revoke all on function public.commerce_create_mock_worker_intent(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.commerce_create_mock_worker_intent(jsonb, uuid) to service_role;

create function public.commerce_start_mock_worker_attempt(p_payload jsonb, p_actor_id uuid)
returns jsonb language plpgsql security definer
set search_path = ''
set "miro.worker_mock_checkout" = 'on'
as $$
declare
  previous_subject text := current_setting('request.jwt.claim.sub', true);
  result jsonb;
begin
  if auth.role() is distinct from 'service_role' or auth.uid() is not null or p_actor_id is null
    or p_payload->>'provider' is distinct from 'mock'
    or p_payload->>'environment' is distinct from 'sandbox' then
    raise exception 'Forbidden mock fixture call' using errcode = '42501';
  end if;
  perform set_config('request.jwt.claim.sub', p_actor_id::text, true);
  if not public.worker_mock_checkout_actor_allowed() or not exists (
    select 1 from public.commerce_intents
    where id = (p_payload->>'intent_id')::uuid and channel = 'website' and customer_id = p_actor_id
  ) then
    raise exception 'Active owning worker required' using errcode = '42501';
  end if;
  result := public.commerce_start_provider_attempt(p_payload, p_actor_id);
  perform set_config('request.jwt.claim.sub', coalesce(previous_subject, ''), true);
  return result;
end $$;
revoke all on function public.commerce_start_mock_worker_attempt(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.commerce_start_mock_worker_attempt(jsonb, uuid) to service_role;

commit;
