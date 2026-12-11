-- Disposable fixture for the linked role-price policy's catalog visibility check.
begin;
set local search_path = '';

\if :verify_upgrade
set local role authenticated;
select set_config('request.jwt.claim.sub', 'dd910000-0000-4000-8000-000000000001', true);
do $$ begin
  if (select array_agg(price order by price) from public.product_prices
      where product_id in ('dd930000-0000-4000-8000-000000000001', 'dd930000-0000-4000-8000-000000000002'))
      is distinct from array[80::numeric] then
    raise exception 'Upgrade failed to preserve visible matching-role prices only';
  end if;
end $$;

reset role;
update public.profiles set account_status = 'suspended'
  where id = 'dd910000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ begin
  if exists (select 1 from public.product_prices where product_id = 'dd930000-0000-4000-8000-000000000001') then
    raise exception 'Suspended account retained access to the visible role price';
  end if;
end $$;
reset role;

-- Restore the source policy with the new active-role restriction for later suites.
do $$
declare original_predicate text;
begin
  select predicate into strict original_predicate from account_privacy_upgrade_fixture.original_policy;
  execute format(
    'alter policy "Users view their role prices" on public.product_prices to authenticated using ((%s) and role = (select public.active_app_role()))',
    original_predicate
  );
end $$;
drop table account_privacy_upgrade_fixture.original_policy;
drop schema account_privacy_upgrade_fixture;

delete from public.products where id in ('dd930000-0000-4000-8000-000000000001', 'dd930000-0000-4000-8000-000000000002');
delete from public.categories where id = 'dd920000-0000-4000-8000-000000000001';
delete from auth.users where id = 'dd910000-0000-4000-8000-000000000001';
\else
create schema account_privacy_upgrade_fixture;
create table account_privacy_upgrade_fixture.original_policy (predicate text not null);
insert into account_privacy_upgrade_fixture.original_policy (predicate)
  select pg_get_expr(polqual, polrelid) from pg_policy
  where polrelid = 'public.product_prices'::regclass and polname = 'Users view their role prices';

-- Model the installed catalog-product visibility predicate separately from role matching.
alter policy "Users view their role prices" on public.product_prices to authenticated
  using (role = public.active_app_role() and exists (
    select 1 from public.products p where p.id = product_prices.product_id and p.status = 'active'
  ));

insert into auth.users(id, email, email_confirmed_at) values
  ('dd910000-0000-4000-8000-000000000001', 'upgrade-privacy-worker@example.invalid', now());
update public.user_roles set role = 'worker' where user_id = 'dd910000-0000-4000-8000-000000000001';
insert into public.categories(id, slug, name_he, name_en) values
  ('dd920000-0000-4000-8000-000000000001', 'upgrade-catalog-pricing', 'בדיקה', 'Upgrade fixture');
insert into public.products(id, category_id, slug, name_he, name_en, price) values
  ('dd930000-0000-4000-8000-000000000001', 'dd920000-0000-4000-8000-000000000001', 'upgrade-public-price', 'בדיקה', 'Visible fixture', 100),
  ('dd930000-0000-4000-8000-000000000002', 'dd920000-0000-4000-8000-000000000001', 'upgrade-hidden-price', 'בדיקה', 'Hidden fixture', 100);
insert into public.product_variants(id, product_id, sku, barcode, is_active, is_default) values
  ('dd940000-0000-4000-8000-000000000001', 'dd930000-0000-4000-8000-000000000001', 'UPGRADE-PRIVACY-1', '9291234567015', true, true);
update public.products set status = 'active', is_active = true where id = 'dd930000-0000-4000-8000-000000000001';
insert into public.product_prices(product_id, role, price) values
  ('dd930000-0000-4000-8000-000000000001', 'worker', 80),
  ('dd930000-0000-4000-8000-000000000001', 'customer', 95),
  ('dd930000-0000-4000-8000-000000000002', 'worker', 70);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dd910000-0000-4000-8000-000000000001', true);
do $$ begin
  if (select array_agg(price order by price) from public.product_prices
      where product_id in ('dd930000-0000-4000-8000-000000000001', 'dd930000-0000-4000-8000-000000000002'))
      is distinct from array[80::numeric] then
    raise exception 'Upgrade fixture did not reproduce the linked product visibility check';
  end if;
end $$;
\endif

commit;
