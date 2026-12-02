-- INFRA_DB regression: partial products(category_id) index for catalog lookups.
-- Disposable fixtures only; every mutation rolls back. Never connects to the
-- linked Supabase project (see scripts/verify-database.py).
begin;

insert into public.categories(id,slug,name_he,name_en,is_active,sort_order)
values
  ('00000000-0000-0000-0000-00000000c010','category-query-root','שורש שאילתה','Query root',true,1),
  ('00000000-0000-0000-0000-00000000c011','category-query-other','אחר','Other category',true,2);

-- New products enter as draft (trigger enforced); then they are set active.
insert into public.products(id,category_id,slug,name_he,name_en,price,inventory_count,is_active,status)
values
  ('00000000-0000-0000-0000-00000000c101','00000000-0000-0000-0000-00000000c010','query-active-a','מוצר פעיל א','Active product A',100,5,true,'draft'),
  ('00000000-0000-0000-0000-00000000c102','00000000-0000-0000-0000-00000000c010','query-active-b','מוצר פעיל ב','Active product B',200,3,true,'draft'),
  ('00000000-0000-0000-0000-00000000c103','00000000-0000-0000-0000-00000000c010','query-hidden','מוצר מוסתר','Hidden product',300,0,false,'draft'),
  ('00000000-0000-0000-0000-00000000c104','00000000-0000-0000-0000-00000000c011','query-other-active','מוצר פעיל אחר','Active product in other category',400,4,true,'draft');

update public.products set status='active' where id in (
  '00000000-0000-0000-0000-00000000c101',
  '00000000-0000-0000-0000-00000000c102',
  '00000000-0000-0000-0000-00000000c104'
);

do $$
declare v_index_def text; v_predicate text;
begin
  select indexdef into v_index_def
  from pg_indexes
  where schemaname='public' and tablename='products' and indexname='products_category_id_active_idx';
  if v_index_def is null then
    raise exception 'Partial category index products_category_id_active_idx is missing';
  end if;
  if v_index_def not ilike '%is_active%' then
    raise exception 'Partial category index is not restricted to active rows: %', v_index_def;
  end if;
  select indpred::text into v_predicate
  from pg_index i join pg_class c on c.oid=i.indexrelid join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='products_category_id_active_idx';
  if v_predicate is null then
    raise exception 'Category index has no partial predicate';
  end if;
end $$;

do $$
declare v_found integer; v_expected integer;
begin
  -- Only the two active products in the root category are returned.
  select count(*) into v_found
  from public.products
  where category_id='00000000-0000-0000-0000-00000000c010' and is_active = true;
  if v_found <> 2 then
    raise exception 'Expected 2 active products in query root, found %', v_found;
  end if;
  -- A hidden product in the same category must not leak into the active set.
  select count(*) into v_found
  from public.products
  where category_id='00000000-0000-0000-0000-00000000c010' and is_active = true and slug='query-hidden';
  if v_found <> 0 then
    raise exception 'Hidden product wrongly visible in active category set';
  end if;
end $$;

rollback;
