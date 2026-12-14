-- This publication belongs exclusively to the isolated mock runtime.
-- PayPlus sandbox and production require separate merchant verification and gates.
create table public.website_payment_publication (
  singleton boolean primary key default true check (singleton),
  merchant_ref text not null,
  revision integer not null default 0 check (revision >= 0),
  paused boolean not null default true,
  requested_methods text[] not null default '{}'
    check (requested_methods <@ array['credit_card', 'bit']::text[]),
  max_card_installments integer not null default 1 check (max_card_installments between 1 and 12),
  updated_at timestamptz,
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.website_payment_publication enable row level security;
revoke all on public.website_payment_publication from public, anon, authenticated, service_role;
grant select on public.website_payment_publication to service_role;

insert into public.website_payment_publication(merchant_ref)
values (encode(public.commerce_digest('mock:sandbox:mock-merchant', 'sha256'), 'hex'));

alter table public.commerce_intents add column website_test_merchant_ref text
  check (website_test_merchant_ref is null or
    (channel = 'website' and website_test_merchant_ref ~ '^[a-f0-9]{64}$'));

create function public.publish_test_website_payments(
  p_actor_id uuid, p_expected_revision integer, p_paused boolean,
  p_requested_methods text[], p_max_card_installments integer
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_current public.website_payment_publication%rowtype;
  v_methods text[];
  v_role text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service caller required' using errcode = '42501';
  end if;
  select r.role into v_role
    from public.user_roles r join public.profiles p on p.id = r.user_id
    where r.user_id = p_actor_id and p.account_status = 'active'
    for share of r, p;
  if v_role is distinct from 'ceo' then
    raise exception 'Active CEO required' using errcode = '42501';
  end if;
  if p_paused is null or p_expected_revision is null or p_expected_revision < 0
    or p_requested_methods is null or array_position(p_requested_methods, null) is not null
    or not (p_requested_methods <@ array['credit_card', 'bit']::text[])
    or p_max_card_installments is null or p_max_card_installments not between 1 and 12
    or (not p_paused and cardinality(p_requested_methods) = 0)
    or (not ('credit_card' = any(p_requested_methods)) and p_max_card_installments <> 1) then
    raise exception 'Invalid test payment settings' using errcode = '22023';
  end if;
  select array(select method from unnest(array['credit_card', 'bit']) method
    where method = any(p_requested_methods)) into v_methods;
  if cardinality(v_methods) <> cardinality(p_requested_methods) then
    raise exception 'Duplicate test payment method' using errcode = '22023';
  end if;
  select * into strict v_current from public.website_payment_publication where singleton for update;
  if v_current.revision <> p_expected_revision then
    raise exception 'Payment publication changed' using errcode = 'PT409';
  end if;
  update public.website_payment_publication set
    revision = v_current.revision + 1,
    paused = p_paused, requested_methods = v_methods,
    max_card_installments = p_max_card_installments,
    updated_at = clock_timestamp(), updated_by = p_actor_id
    where singleton;
  insert into public.audit_events(action, user_id, details, entity_type)
  values ('website_test_payment_policy_published', p_actor_id, jsonb_build_object(
    'previous_revision', v_current.revision, 'revision', v_current.revision + 1,
    'before', jsonb_build_object('paused', v_current.paused,
      'methods', v_current.requested_methods, 'max_card_installments', v_current.max_card_installments),
    'after', jsonb_build_object('paused', p_paused,
      'methods', v_methods, 'max_card_installments', p_max_card_installments)
  ), 'website_payment_publication');
end $$;
revoke all on function public.publish_test_website_payments(uuid, integer, boolean, text[], integer)
  from public, anon, authenticated;
grant execute on function public.publish_test_website_payments(uuid, integer, boolean, text[], integer)
  to service_role;

create function public.require_test_website_payment_publication(
  p_revision jsonb, p_merchant_ref text
) returns public.website_payment_publication
language plpgsql security definer set search_path = '' as $$
declare v_policy public.website_payment_publication%rowtype;
begin
  select * into v_policy from public.website_payment_publication where singleton for share;
  if not found or v_policy.paused or cardinality(v_policy.requested_methods) = 0
    or v_policy.merchant_ref is distinct from p_merchant_ref then
    raise exception 'Website payment collection paused' using errcode = 'PT409';
  end if;
  if to_jsonb(v_policy.revision) is distinct from p_revision then
    raise exception 'Website payment terms changed' using errcode = 'PT409';
  end if;
  return v_policy;
end $$;
revoke all on function public.require_test_website_payment_publication(jsonb, text)
  from public, anon, authenticated, service_role;

-- Authenticated legacy POS uses the existing intent RPC. Website reservations
-- require the trusted server entry point, which holds the publication lock.
create function public.guard_website_intent_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.channel = 'website' and auth.role() is distinct from 'service_role' then
    raise exception 'Website intent service caller required' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_website_intent_insert() from public, anon, authenticated, service_role;
create trigger website_intent_service_caller before insert on public.commerce_intents
for each row execute function public.guard_website_intent_insert();

revoke execute on function public.commerce_create_guest_intent(jsonb),
  public.commerce_create_guest_optional_offers_intent(jsonb) from service_role;
revoke execute on function public.commerce_create_optional_offers_intent(jsonb) from authenticated;

create function public.commerce_create_website_intent(
  p_payload jsonb, p_actor_id uuid, p_optional_offers boolean,
  p_policy_revision integer, p_merchant_ref text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_result jsonb;
begin
  if auth.role() is distinct from 'service_role' or auth.uid() is not null then
    raise exception 'Service caller required' using errcode = '42501';
  end if;
  if p_payload->>'channel' is distinct from 'website' then
    raise exception 'Website intent required' using errcode = '22023';
  end if;
  perform public.require_test_website_payment_publication(to_jsonb(p_policy_revision), p_merchant_ref);
  if p_actor_id is null then
    if p_optional_offers then
      v_result := public.commerce_create_guest_optional_offers_intent(p_payload);
    else
      v_result := public.commerce_create_guest_intent(p_payload);
    end if;
  else
    -- Reuse the existing customer identity and price/stock checks with the
    -- server-verified actor. Restore both Supabase claim representations on exit.
    perform set_config('request.jwt.claim.sub', p_actor_id::text, true);
    perform set_config('request.jwt.claims', (coalesce(nullif(v_claims, ''), '{}')::jsonb
      || jsonb_build_object('role', 'service_role', 'sub', p_actor_id::text))::text, true);
    if p_optional_offers then
      v_result := public.commerce_create_optional_offers_intent(p_payload);
    else
      v_result := public.commerce_create_intent(p_payload);
    end if;
    perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  end if;

  if (v_result->>'replayed')::boolean is false then
    update public.commerce_intents set website_test_merchant_ref = p_merchant_ref
      where id = (v_result->'intent'->>'id')::uuid and channel = 'website';
  elsif not exists (select 1 from public.commerce_intents
    where id = (v_result->'intent'->>'id')::uuid and website_test_merchant_ref = p_merchant_ref) then
    raise exception 'Website payment collection paused' using errcode = 'PT409';
  end if;
  return v_result;
end $$;
revoke all on function public.commerce_create_website_intent(jsonb, uuid, boolean, integer, text)
  from public, anon, authenticated;
grant execute on function public.commerce_create_website_intent(jsonb, uuid, boolean, integer, text)
  to service_role;

alter function public.commerce_start_provider_attempt(jsonb, uuid, text)
  rename to commerce_start_provider_attempt_before_publication;
revoke all on function public.commerce_start_provider_attempt_before_publication(jsonb, uuid, text)
  from public, anon, authenticated, service_role;

create function public.commerce_start_provider_attempt(
  p_payload jsonb, p_actor_id uuid default null, p_capability text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_policy public.website_payment_publication%rowtype;
  v_intent_merchant_ref text;
  v_method text := p_payload->>'method';
  v_installments jsonb := coalesce(p_payload->'installments', '1'::jsonb);
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service caller required' using errcode = '42501';
  end if;
  select website_test_merchant_ref into v_intent_merchant_ref from public.commerce_intents
    where id = (p_payload->>'intent_id')::uuid and channel = 'website';
  if found then
    if p_payload->>'provider' is distinct from 'mock' or p_payload->>'environment' is distinct from 'sandbox' then
      raise exception 'Website payment collection paused' using errcode = 'PT409';
    end if;
    v_policy := public.require_test_website_payment_publication(
      p_payload->'expected_policy_revision', p_payload->>'merchant_ref');
    if v_intent_merchant_ref is distinct from v_policy.merchant_ref then
      raise exception 'Website payment collection paused' using errcode = 'PT409';
    end if;
    if (v_method = any(v_policy.requested_methods)) is not true then
      raise exception 'Website payment method unavailable' using errcode = 'PT409';
    end if;
    if not exists (select 1 from generate_series(1,
      case when v_method = 'credit_card' then v_policy.max_card_installments else 1 end
      ) n where to_jsonb(n) = v_installments) then
      raise exception 'Website installments unavailable' using errcode = 'PT409';
    end if;
    if p_actor_id is not null and not exists (
      select 1 from public.user_roles r join public.profiles p on p.id = r.user_id
      where r.user_id = p_actor_id and r.role = 'customer' and p.account_status = 'active'
    ) then
      raise exception 'Customer required' using errcode = '42501';
    end if;
  end if;
  return public.commerce_start_provider_attempt_before_publication(p_payload, p_actor_id, p_capability);
end $$;
revoke all on function public.commerce_start_provider_attempt(jsonb, uuid, text)
  from public, anon, authenticated;
grant execute on function public.commerce_start_provider_attempt(jsonb, uuid, text)
  to service_role;
