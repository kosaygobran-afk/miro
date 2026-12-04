-- The directory filters and paginates in SQL and requires an active manager.
begin;

insert into auth.users(id, email, email_confirmed_at)
select ('ff710000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       'search-account-' || n || '@example.invalid', now()
from generate_series(1, 1002) n;
update public.user_roles set role = 'admin' where user_id in (
  'ff710000-0000-4000-8000-000000000001',
  'ff710000-0000-4000-8000-000000000002'
);
update public.profiles set account_status = 'suspended'
where id = 'ff710000-0000-4000-8000-000000000002';
update public.profiles set full_name = 'Fixture Directory %', phone = '055-000-1002'
where id = 'ff710000-0000-4000-8000-000000001002';

set local role authenticated;
select set_config('request.jwt.claim.sub', 'ff710000-0000-4000-8000-000000000001', true);

do $$
declare result jsonb;
begin
  result := public.management_user_directory('ACCOUNT-1002', 'customer', 'active', 1, 0);
  if result->>'totalCount' <> '1'
    or result->'users'->0->>'email' is distinct from 'search-account-1002@example.invalid' then
    raise exception 'Directory did not return the expected email match';
  end if;

  result := public.management_user_directory('directory %');
  if result->>'totalCount' <> '1'
    or result->'users'->0->>'full_name' is distinct from 'Fixture Directory %' then
    raise exception 'Directory name search did not treat punctuation literally';
  end if;
  if public.management_user_directory('055-000-1002')->>'totalCount' <> '1' then
    raise exception 'Directory phone search failed';
  end if;

  result := public.management_user_directory('example.invalid', 'customer', 'active', 1000, 995);
  if result->>'totalCount' <> '1000' or jsonb_array_length(result->'users') <> 5 then
    raise exception 'Directory lost eligible accounts across pages';
  end if;

  result := public.management_user_directory(p_role => 'admin', p_offset => 2);
  if result->>'totalCount' <> '2' or result->'users' <> '[]'::jsonb then
    raise exception 'An empty directory page must preserve the filtered total';
  end if;
end $$;

do $$
declare actor uuid;
begin
  foreach actor in array array[
    'ff710000-0000-4000-8000-000000000002'::uuid,
    'ff710000-0000-4000-8000-000000000003'::uuid
  ] loop
    perform set_config('request.jwt.claim.sub', actor::text, true);
    begin
      perform public.management_user_directory();
      raise exception 'The directory accepted an unauthorized account';
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;

rollback;
