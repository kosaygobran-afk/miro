begin;
insert into auth.users(id,email,email_confirmed_at)
values ('00000000-0000-4000-8000-000000007301','rail-admin@example.invalid',now());
update public.user_roles set role='admin' where user_id='00000000-0000-4000-8000-000000007301';
insert into public.categories(id,slug,name_he,name_en)
values ('00000000-0000-4000-8000-000000007302','rail-test','בדיקה','Rail test');
insert into public.products(id,category_id,slug,name_he,name_en,price)
select ('00000000-0000-4000-8000-00000000731'||n)::uuid, '00000000-0000-4000-8000-000000007302',
  'rail-test-'||n, 'בדיקה', 'Rail test', 10 from generate_series(1,3) n;
insert into public.storefront_rail_items(id,product_id,sort_order,is_active,scheduled_from)
select ('00000000-0000-4000-8000-00000000732'||n)::uuid,
  ('00000000-0000-4000-8000-00000000731'||n)::uuid, 7, n <> 2, '2030-01-01T00:00:00Z'
from generate_series(1,3) n;

set local role service_role;
do $$
declare
  actor constant uuid := '00000000-0000-4000-8000-000000007301';
  original uuid[];
  moved uuid[];
begin
  select array_agg(id order by sort_order,id) into original from public.storefront_rail_items;
  perform public.move_storefront_rail_item(actor, original, 0);
  begin
    perform public.move_storefront_rail_item(actor, original, 0);
    raise exception 'Stale reorder should fail';
  exception when sqlstate 'PT409' then null; end;
  select array_agg(id order by sort_order,id) into moved from public.storefront_rail_items;
  if moved is distinct from array[original[2],original[1],original[3]]
     or not exists (select 1 from public.storefront_rail_items where id=original[2] and not is_active
         and sort_order=0 and scheduled_from='2030-01-01T00:00:00Z') then
    raise exception 'Wrong order or visibility changed';
  end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.audit_events where action='rail_items_reordered') <> 1 then
    raise exception 'Missing or duplicate rail audit';
  end if;
end $$;
rollback;
