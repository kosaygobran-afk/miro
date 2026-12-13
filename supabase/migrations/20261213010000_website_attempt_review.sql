-- Deploy before enabling local website collection with the matching page.
-- Status, prior provider callbacks, and POS splits retain the existing flow.

create or replace function public.commerce_start_provider_attempt(p_payload jsonb,p_actor_id uuid default null,p_capability text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  i public.commerce_intents%rowtype;
  v_role text;
  p jsonb;
  v_captured bigint;
  v_unresolved boolean;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Service caller required' using errcode='42501'; end if;
  select * into i from public.commerce_intents where id=(p_payload->>'intent_id')::uuid for update;
  if not found or i.expires_at<=now() then raise exception 'Intent unavailable' using errcode='PT409'; end if;
  if i.channel='pos' then
    if p_actor_id is null then
      if i.guest_capability_digest is null or encode(public.commerce_digest(coalesce(p_capability,''),'sha256'),'hex') is distinct from i.guest_capability_digest or not exists(select 1 from public.commerce_payment_links l where l.intent_id=i.id and l.capability_digest=i.guest_capability_digest and l.claimed_at is not null and l.expires_at>now()) then raise exception 'Remote payment capability invalid' using errcode='42501'; end if;
    else
      select r.role into v_role from public.user_roles r join public.profiles pr on pr.id=r.user_id where r.user_id=p_actor_id and pr.account_status='active';
      if coalesce(v_role,'') not in ('admin','ceo') or i.actor_id is distinct from p_actor_id then raise exception 'POS actor forbidden' using errcode='42501'; end if;
    end if;
  elsif i.customer_id is not null then
    if p_actor_id is null or p_actor_id<>i.customer_id then raise exception 'Customer binding mismatch' using errcode='42501'; end if;
  else
    if i.guest_capability_digest is null or encode(public.commerce_digest(coalesce(p_capability,''),'sha256'),'hex')<>i.guest_capability_digest then raise exception 'Guest capability invalid' using errcode='42501'; end if;
  end if;
  -- The core validates identical replays. Apply the full-balance and open
  -- attempt checks to new website operations while holding the intent lock.
  if i.channel='website' then
    if p_payload->'expected_intent_revision' is distinct from to_jsonb(i.revision)
      or i.currency is distinct from 'ILS' then
      raise exception 'Website payment terms changed' using errcode='PT409';
    end if;
    if not exists(
      select 1 from public.payment_attempts a
      where a.intent_id=i.id and a.idempotency_actor_id is not distinct from p_actor_id
        and a.idempotency_key=p_payload->>'idempotency_key'
    ) then
      select coalesce(sum(a.amount_agorot) filter (where a.state in ('captured','partially_refunded','refunded')),0),
        coalesce(bool_or(a.state not in ('captured','declined','voided','partially_refunded','refunded')),false)
      into v_captured,v_unresolved from public.payment_attempts a where a.intent_id=i.id;
      if v_unresolved then
        raise exception 'Website payment remains unresolved' using errcode='PT409';
      end if;
      if i.total_agorot<=v_captured
        or p_payload->'amount_agorot' is distinct from to_jsonb(i.total_agorot-v_captured) then
        raise exception 'Website payment terms changed' using errcode='PT409';
      end if;
    end if;
  end if;
  p:=p_payload||jsonb_build_object('collection_kind','provider_collected','actor_id',p_actor_id,'_guest_capability',p_capability);
  return public.commerce_start_attempt(p);
end $$;
revoke all on function public.commerce_start_provider_attempt(jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.commerce_start_provider_attempt(jsonb,uuid,text) to service_role;
