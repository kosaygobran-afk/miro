-- Test using the authenticated database role so the same session can observe
-- a role change, suspension, block and reactivation without a new token.
begin;

insert into auth.users(id, email, email_confirmed_at) values
  ('dd710000-0000-4000-8000-000000000001', 'privacy-worker@example.invalid', now()),
  ('dd710000-0000-4000-8000-000000000002', 'privacy-customer@example.invalid', now()),
  ('dd710000-0000-4000-8000-000000000003', 'privacy-admin@example.invalid', now()),
  ('dd710000-0000-4000-8000-000000000004', 'privacy-ceo@example.invalid', now());
update public.user_roles set role = 'worker' where user_id = 'dd710000-0000-4000-8000-000000000001';
update public.user_roles set role = 'admin' where user_id = 'dd710000-0000-4000-8000-000000000003';
update public.user_roles set role = 'ceo' where user_id = 'dd710000-0000-4000-8000-000000000004';

insert into public.categories(id, slug, name_he, name_en) values
  ('dd720000-0000-4000-8000-000000000001', 'account-privacy-test', 'בדיקה', 'Privacy test');
insert into public.products(id, category_id, slug, name_he, name_en, price) values
  ('dd730000-0000-4000-8000-000000000001', 'dd720000-0000-4000-8000-000000000001',
    'privacy-test', 'בדיקה', 'Privacy test', 100);
update public.products set status = 'active' where id = 'dd730000-0000-4000-8000-000000000001';
insert into public.product_prices(product_id, role, price) values
  ('dd730000-0000-4000-8000-000000000001', 'worker', 80),
  ('dd730000-0000-4000-8000-000000000001', 'customer', 95);
insert into public.saved_products(user_id, product_id) values
  ('dd710000-0000-4000-8000-000000000001', 'dd730000-0000-4000-8000-000000000001');
insert into public.orders(id, user_id, order_number, status, total) values
  ('dd740000-0000-4000-8000-000000000001', 'dd710000-0000-4000-8000-000000000001', 'ACCOUNT-PRIVACY-1', 'paid', 80),
  ('dd740000-0000-4000-8000-000000000002', 'dd710000-0000-4000-8000-000000000002', 'ACCOUNT-PRIVACY-2', 'paid', 95);
insert into public.order_items(order_id, product_id, quantity, unit_price, total_price)
  select id, 'dd730000-0000-4000-8000-000000000001', 1, total, total
  from public.orders where order_number in ('ACCOUNT-PRIVACY-1', 'ACCOUNT-PRIVACY-2');
insert into public.invoices(user_id, order_id, invoice_number) values
  ('dd710000-0000-4000-8000-000000000001', 'dd740000-0000-4000-8000-000000000001', 'FIXTURE-PRIVACY-1');
insert into public.service_requests(id, customer_id, name, email, message) values
  ('dd750000-0000-4000-8000-000000000001', 'dd710000-0000-4000-8000-000000000001',
    'Fixture worker', 'privacy-worker@example.invalid', 'Worker request'),
  ('dd750000-0000-4000-8000-000000000002', 'dd710000-0000-4000-8000-000000000002',
    'Fixture customer', 'privacy-customer@example.invalid', 'Customer request');
update public.service_requests set assigned_to = 'dd710000-0000-4000-8000-000000000001'
  where id = 'dd750000-0000-4000-8000-000000000002';
insert into public.audit_events(user_id, action, details) values
  ('dd710000-0000-4000-8000-000000000001', 'account_fixture', '{"access":"internal"}');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dd710000-0000-4000-8000-000000000001', true);
do $$ begin
  if (select array_agg(price) from public.product_prices) is distinct from array[80::numeric]
    or (select array_agg(total) from public.orders) is distinct from array[80::numeric]
    or (select array_agg(unit_price) from public.order_items) is distinct from array[80::numeric]
    or (select count(id) from public.invoices) <> 1
    or (select count(product_id) from public.saved_products) <> 1
    or (select array_agg(id) from public.service_requests) is distinct from array['dd750000-0000-4000-8000-000000000001'::uuid] then
    raise exception 'Worker account rows or price are missing or include another account';
  end if;
  if exists (select 1 from public.audit_events) then
    raise exception 'Worker can read an internal audit event';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'dd710000-0000-4000-8000-000000000002', true);
do $$ begin
  if (select array_agg(price) from public.product_prices) is distinct from array[95::numeric]
    or (select array_agg(total) from public.orders) is distinct from array[95::numeric]
    or (select array_agg(unit_price) from public.order_items) is distinct from array[95::numeric]
    or exists (select id from public.invoices)
    or exists (select product_id from public.saved_products)
    or (select array_agg(id) from public.service_requests) is distinct from array['dd750000-0000-4000-8000-000000000002'::uuid] then
    raise exception 'Customer and worker account data are not isolated';
  end if;
end $$;

do $$
declare actor uuid;
begin
  foreach actor in array array['dd710000-0000-4000-8000-000000000003'::uuid, 'dd710000-0000-4000-8000-000000000004'::uuid] loop
    perform set_config('request.jwt.claim.sub', actor::text, true);
    if (select count(id) from public.orders) <> 2
      or (select count(id) from public.order_items) <> 2
      or not exists (
        select 1 from public.service_requests
        where id = 'dd750000-0000-4000-8000-000000000002'
          and assigned_to = 'dd710000-0000-4000-8000-000000000001'
      ) then
      raise exception 'Active management lost order or historical request access';
    end if;
  end loop;
end $$;

reset role;
-- Match projects where Supabase's default privileges were granted to anon.
grant select on public.product_prices, public.user_roles to anon;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  if exists (select 1 from public.product_prices) then
    raise exception 'Anonymous caller can read account pricing';
  end if;
end $$;
reset role;

do $$
declare status text;
begin
  foreach status in array array['suspended', 'blocked'] loop
    reset role;
    update public.profiles set account_status = status where id = 'dd710000-0000-4000-8000-000000000001';
    set local role authenticated;
    perform set_config('request.jwt.claim.sub', 'dd710000-0000-4000-8000-000000000001', true);
    if not exists (select id from public.profiles where id = auth.uid() and account_status = status) then
      raise exception 'Login cannot read the current account status';
    end if;
    if exists (select 1 from public.product_prices)
      or exists (select id from public.orders)
      or exists (select id from public.order_items)
      or exists (select id from public.invoices)
      or exists (select id from public.service_requests)
      or exists (select product_id from public.saved_products)
      or exists (select id from public.audit_events) then
      raise exception 'Inactive account (%) retained private access', status;
    end if;
    begin
      perform public.customer_shopping(auth.uid(), 'read');
      raise exception 'Inactive account (%) can read shopping selections', status;
    exception when insufficient_privilege then null; end;
    begin
      insert into public.saved_products(user_id, product_id) values
        (auth.uid(), 'dd730000-0000-4000-8000-000000000001');
      raise exception 'Inactive account (%) can save products', status;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;
reset role;

update public.profiles set account_status = 'active' where id = 'dd710000-0000-4000-8000-000000000001';
update public.user_roles set role = 'customer' where user_id = 'dd710000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ begin
  if (select array_agg(price) from public.product_prices) is distinct from array[95::numeric]
    or (select array_agg(total) from public.orders) is distinct from array[80::numeric]
    or (select count(id) from public.service_requests) <> 1
    or (select count(product_id) from public.saved_products) <> 1 then
    raise exception 'Reactivation failed to restore data or role change altered a historical amount';
  end if;
end $$;

rollback;
