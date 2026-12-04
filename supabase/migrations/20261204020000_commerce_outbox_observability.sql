-- Management-visible outbox health and a reviewed manual requeue path.
-- No scheduler frequency or job semantics are changed by this migration.
begin;
set local lock_timeout = '5s';

create or replace function public.commerce_outbox_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.active_app_role();
begin
  if v_role is null or v_role not in ('admin', 'ceo') then
    raise exception 'Management permission required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'pending', (select count(*) from public.commerce_outbox where state = 'pending'),
    'leased', (select count(*) from public.commerce_outbox where state = 'leased'),
    'quarantined', (select count(*) from public.commerce_outbox where state = 'quarantined'),
    'done_24h', (
      select count(*) from public.commerce_outbox
      where state = 'done' and completed_at >= now() - interval '24 hours'
    ),
    'failed_last_24h', (
      select count(*) from public.commerce_outbox
      where state <> 'done' and last_error_code is not null
        and updated_at >= now() - interval '24 hours'
    ),
    'oldest_pending_age_seconds', coalesce((
      select extract(epoch from now() - min(created_at))::bigint
      from public.commerce_outbox where state = 'pending'
    ), 0),
    'oldest_leased_age_seconds', coalesce((
      select extract(epoch from now() - min(created_at))::bigint
      from public.commerce_outbox where state = 'leased'
    ), 0),
    'next_available_at', (
      select min(available_at) from public.commerce_outbox where state = 'pending'
    ),
    'checked_at', now()
  );
end $$;
revoke all on function public.commerce_outbox_status() from public, anon;
grant execute on function public.commerce_outbox_status() to authenticated;

create or replace function public.commerce_outbox_failures(p_limit integer default 20)
returns table (
  id uuid,
  effect_type text,
  aggregate_type text,
  aggregate_id uuid,
  attempts integer,
  max_attempts integer,
  last_error_code text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.active_app_role();
begin
  if v_role is null or v_role not in ('admin', 'ceo') then
    raise exception 'Management permission required' using errcode = '42501';
  end if;
  return query
    select o.id, o.effect_type, o.aggregate_type, o.aggregate_id,
           o.attempts, o.max_attempts, o.last_error_code,
           o.created_at, o.updated_at
    from public.commerce_outbox o
    where o.state = 'quarantined'
    order by o.updated_at desc
    limit least(100, greatest(1, coalesce(p_limit, 20)));
end $$;
revoke all on function public.commerce_outbox_failures(integer) from public, anon;
grant execute on function public.commerce_outbox_failures(integer) to authenticated;

create or replace function public.commerce_requeue_outbox(
  p_outbox_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.active_app_role();
  v_actor uuid := auth.uid();
  v_job public.commerce_outbox%rowtype;
begin
  if v_role is distinct from 'ceo' then
    raise exception 'CEO permission required' using errcode = '42501';
  end if;
  if length(coalesce(btrim(p_reason), '')) not between 3 and 500 then
    raise exception 'Invalid requeue reason' using errcode = '22023';
  end if;
  select * into v_job from public.commerce_outbox
    where id = p_outbox_id for update;
  if not found then
    raise exception 'Outbox job not found' using errcode = '22023';
  end if;
  if v_job.state <> 'quarantined' then
    raise exception 'Only quarantined jobs can be requeued' using errcode = 'PT409';
  end if;
  update public.commerce_outbox
    set state = 'pending',
        available_at = now(),
        attempts = 0,
        last_error_code = null,
        lease_token = null,
        leased_until = null,
        completed_at = null,
        updated_at = now()
    where id = p_outbox_id;
  insert into public.audit_events(action, user_id, details, entity_type, entity_id)
    values ('commerce_outbox_requeued', v_actor,
            jsonb_build_object('reason', btrim(p_reason),
                               'effect_type', v_job.effect_type,
                               'aggregate_type', v_job.aggregate_type,
                               'aggregate_id', v_job.aggregate_id),
            'commerce_outbox', p_outbox_id);
  return jsonb_build_object('id', p_outbox_id, 'state', 'pending', 'requeued', true);
end $$;
revoke all on function public.commerce_requeue_outbox(uuid, text) from public, anon;
grant execute on function public.commerce_requeue_outbox(uuid, text) to authenticated;

commit;
