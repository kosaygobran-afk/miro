-- Outbox health, failure visibility, role gating and reviewed requeue.
begin;

insert into auth.users(id, email, email_confirmed_at) values
  ('ee710000-0000-4000-8000-000000000001', 'outbox-admin@example.invalid', now()),
  ('ee710000-0000-4000-8000-000000000002', 'outbox-ceo@example.invalid', now()),
  ('ee710000-0000-4000-8000-000000000003', 'outbox-customer@example.invalid', now());
update public.user_roles set role = 'admin' where user_id = 'ee710000-0000-4000-8000-000000000001';
update public.user_roles set role = 'ceo' where user_id = 'ee710000-0000-4000-8000-000000000002';

insert into public.commerce_outbox
  (id, effect_type, aggregate_type, aggregate_id, effect_key, state, created_at, attempts, last_error_code, completed_at)
values
  ('ee720000-0000-4000-8000-000000000001', 'payment.query', 'payment_attempt',
   'ee730000-0000-4000-8000-000000000001', 'outbox-test-pending', 'pending',
   now() - interval '2 hours', 1, null, null),
  ('ee720000-0000-4000-8000-000000000002', 'payment.refund.reconcile', 'payment_refund',
   'ee730000-0000-4000-8000-000000000002', 'outbox-test-quarantined', 'quarantined',
   now() - interval '3 hours', 12, 'provider_rejected', null),
  ('ee720000-0000-4000-8000-000000000003', 'document.create', 'order',
   'ee730000-0000-4000-8000-000000000003', 'outbox-test-done', 'done',
   now() - interval '4 hours', 1, null, now());

set local role authenticated;

select set_config('request.jwt.claim.sub', 'ee710000-0000-4000-8000-000000000001', true);
do $$
declare s jsonb;
begin
  s := public.commerce_outbox_status();
  if (s->>'pending')::int <> 1
    or (s->>'quarantined')::int <> 1
    or (s->>'done_24h')::int <> 1
    or (s->>'oldest_pending_age_seconds')::bigint < 7100
    or s->>'checked_at' is null then
    raise exception 'Outbox status counts are incorrect: %', s;
  end if;
  if (select count(*) from public.commerce_outbox_failures(10)) <> 1 then
    raise exception 'Quarantined failure list is incorrect';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'ee710000-0000-4000-8000-000000000003', true);
do $$
begin
  begin
    perform public.commerce_outbox_status();
    raise exception 'Customer read the outbox status';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.commerce_outbox_failures(10);
    raise exception 'Customer read quarantined jobs';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', 'ee710000-0000-4000-8000-000000000001', true);
do $$
begin
  begin
    perform public.commerce_requeue_outbox(
      'ee720000-0000-4000-8000-000000000002', 'admin attempt');
    raise exception 'Admin requeued a quarantined job';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', 'ee710000-0000-4000-8000-000000000002', true);
do $$
declare result jsonb;
begin
  result := public.commerce_requeue_outbox(
    'ee720000-0000-4000-8000-000000000002', 'Reviewed synthetic failure');
  if result->>'state' <> 'pending' then
    raise exception 'Requeue did not restore a pending state: %', result;
  end if;
  if (public.commerce_outbox_status()->>'pending')::int <> 2
    or (public.commerce_outbox_status()->>'quarantined')::int <> 0
    or (select count(*) from public.commerce_outbox_failures(10)) <> 0 then
    raise exception 'Requeued job did not return to the pending queue';
  end if;
  if not exists (
    select 1 from public.audit_events
    where action = 'commerce_outbox_requeued'
      and entity_id = 'ee720000-0000-4000-8000-000000000002'
  ) then
    raise exception 'Requeue audit event is missing';
  end if;
end $$;

reset role;
update public.profiles set account_status = 'suspended'
where id = 'ee710000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'ee710000-0000-4000-8000-000000000001', true);
do $$
begin
  begin
    perform public.commerce_outbox_status();
    raise exception 'Suspended management account retained access';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.commerce_outbox_failures(10);
    raise exception 'Suspended management account retained access';
  exception when insufficient_privilege then null;
  end;
end $$;

-- A worker may resume an expired lease within the retry limit. Exhausted
-- jobs go to quarantine even when the interrupted worker never finished.
reset role;
update public.commerce_outbox set available_at = now() + interval '1 day'
where state = 'pending';

insert into public.commerce_outbox
  (id, effect_type, aggregate_type, aggregate_id, effect_key, state,
   attempts, max_attempts, lease_token, leased_until)
values
  ('ee720000-0000-4000-8000-000000000004', 'payment.query', 'payment_attempt',
   'ee730000-0000-4000-8000-000000000004', 'expired-retry', 'leased', 1, 2,
   'ee740000-0000-4000-8000-000000000004', now() - interval '1 second'),
  ('ee720000-0000-4000-8000-000000000005', 'payment.query', 'payment_attempt',
   'ee730000-0000-4000-8000-000000000005', 'expired-exhausted', 'leased', 2, 2,
   'ee740000-0000-4000-8000-000000000005', now() - interval '1 second');

set local role service_role;
do $$
declare
  job public.commerce_outbox%rowtype;
  result jsonb;
begin
  select * into strict job from public.commerce_claim_outbox('fixture-worker', 1, 120);
  if job.effect_key <> 'expired-retry'
    or job.lease_token = 'ee740000-0000-4000-8000-000000000004'
    or job.attempts <> 2 then
    raise exception 'The recoverable job did not receive a new lease';
  end if;
  if exists (select 1 from public.commerce_claim_outbox('another-fixture-worker', 1, 120)) then
    raise exception 'An active or exhausted lease was delivered to a second worker';
  end if;
  begin
    perform public.commerce_finish_outbox(
      job.id, 'ee740000-0000-4000-8000-000000000004', true);
    raise exception 'The worker accepted an expired lease token';
  exception when sqlstate 'PT409' then null;
  end;
  result := public.commerce_finish_outbox(job.id, job.lease_token, true);
  if result->>'state' <> 'done' then
    raise exception 'The recovered job failed to reach its terminal state';
  end if;
end $$;

reset role;
do $$
begin
  if not exists (
    select 1 from public.commerce_outbox
    where effect_key = 'expired-exhausted' and state = 'quarantined'
      and last_error_code = 'outbox_lease_expired'
      and attempts = 2 and lease_token is null and leased_until is null
  ) then
    raise exception 'The exhausted job was not quarantined';
  end if;
end $$;

rollback;
