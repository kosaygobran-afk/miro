-- The isolated shopping fixtures must load against the current catalog schema.
begin;
\ir ../../scripts/shopping-review-fixtures.sql

set local role anon;
do $$
declare offers jsonb;
begin
  if (select count(*) from public.products
      where slug in ('review-camera', 'review-mount')) <> 2 then
    raise exception 'Shopping fixture products are missing from the public catalog';
  end if;
  offers := public.get_public_product_optional_offers('00000000-0000-4000-8000-000000008011');
  if jsonb_array_length(offers->'offers') <> 1 then
    raise exception 'Shopping fixture optional offer is missing';
  end if;
end $$;
rollback;
