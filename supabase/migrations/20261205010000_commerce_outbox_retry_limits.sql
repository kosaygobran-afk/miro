-- Interrupted jobs use the same attempt limit as jobs that report failure.
begin;
set local lock_timeout = '5s';

create or replace function public.commerce_claim_outbox(
  p_worker_id text,
  p_limit integer default 20,
  p_lease_seconds integer default 60
)
returns setof public.commerce_outbox
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service caller required' using errcode = '42501';
  end if;
  if length(coalesce(p_worker_id, '')) not between 1 and 120 then
    raise exception 'Invalid worker' using errcode = '22023';
  end if;

  with exhausted as (
    select id from public.commerce_outbox
    where attempts >= max_attempts
      and ((state = 'pending' and available_at <= now())
        or (state = 'leased' and leased_until <= now()))
    order by available_at, created_at, id
    for update skip locked
    limit 100
  )
  update public.commerce_outbox o
  set state = 'quarantined',
      last_error_code = case
        when o.state = 'leased' then 'outbox_lease_expired'
        else coalesce(o.last_error_code, 'outbox_attempts_exhausted')
      end,
      lease_token = null,
      leased_until = null,
      updated_at = now()
  from exhausted
  where o.id = exhausted.id;

  return query
  with picked as (
    select id from public.commerce_outbox
    where attempts < max_attempts
      and ((state = 'pending' and available_at <= now())
        or (state = 'leased' and leased_until <= now()))
    order by available_at, created_at, id
    for update skip locked
    limit least(100, greatest(1, coalesce(p_limit, 20)))
  )
  update public.commerce_outbox o
  set state = 'leased',
      lease_token = gen_random_uuid(),
      leased_until = now() + make_interval(
        secs => least(900, greatest(10, coalesce(p_lease_seconds, 60)))
      ),
      attempts = o.attempts + 1,
      updated_at = now()
  from picked
  where o.id = picked.id
  returning o.*;
end $$;

revoke all on function public.commerce_claim_outbox(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.commerce_claim_outbox(text, integer, integer)
  to service_role;

commit;
