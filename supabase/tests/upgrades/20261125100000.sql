-- Only run in the disposable PostgreSQL verifier. Seed a historical assignment
-- before the migration, then confirm the same row remains visible to management.
begin;

\if :verify_upgrade
set local role authenticated;
select set_config('request.jwt.claim.sub', 'dd810000-0000-4000-8000-000000000001', true);
do $$ begin
  if exists (
    select 1 from public.service_requests where id = 'dd850000-0000-4000-8000-000000000001'
  ) then
    raise exception 'Historical request is still visible to the assigned worker';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'dd810000-0000-4000-8000-000000000003', true);
do $$ begin
  if not exists (
    select 1 from public.service_requests
    where id = 'dd850000-0000-4000-8000-000000000001'
      and customer_id = 'dd810000-0000-4000-8000-000000000002'
      and assigned_to = 'dd810000-0000-4000-8000-000000000001'
      and message = 'Historical fixture request'
  ) then
    raise exception 'Historical request or its assignment changed during the upgrade';
  end if;
end $$;
reset role;

delete from public.service_requests where id = 'dd850000-0000-4000-8000-000000000001';
delete from auth.users where id in (
  'dd810000-0000-4000-8000-000000000001',
  'dd810000-0000-4000-8000-000000000002',
  'dd810000-0000-4000-8000-000000000003'
);
\else
insert into auth.users(id, email, email_confirmed_at) values
  ('dd810000-0000-4000-8000-000000000001', 'upgrade-worker@example.invalid', now()),
  ('dd810000-0000-4000-8000-000000000002', 'upgrade-customer@example.invalid', now()),
  ('dd810000-0000-4000-8000-000000000003', 'upgrade-admin@example.invalid', now());
update public.user_roles set role = 'worker' where user_id = 'dd810000-0000-4000-8000-000000000001';
update public.user_roles set role = 'admin' where user_id = 'dd810000-0000-4000-8000-000000000003';
insert into public.service_requests(id, customer_id, name, email, message) values
  ('dd850000-0000-4000-8000-000000000001', 'dd810000-0000-4000-8000-000000000002',
    'Upgrade fixture', 'upgrade-customer@example.invalid', 'Historical fixture request');
update public.service_requests set assigned_to = 'dd810000-0000-4000-8000-000000000001'
  where id = 'dd850000-0000-4000-8000-000000000001';

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dd810000-0000-4000-8000-000000000001', true);
do $$ begin
  if not exists (
    select 1 from public.service_requests where id = 'dd850000-0000-4000-8000-000000000001'
  ) then
    raise exception 'Upgrade fixture did not reproduce the legacy worker access';
  end if;
end $$;
\endif

commit;
