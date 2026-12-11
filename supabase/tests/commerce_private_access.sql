-- Disposable evidence for private Storage RLS and direct commerce RPC bounds.
begin;

insert into auth.users(id, email, email_confirmed_at) values
  ('ee780000-0000-4000-8000-000000000001', 'private-access-admin@example.invalid', now()),
  ('ee780000-0000-4000-8000-000000000002', 'private-access-ceo@example.invalid', now()),
  ('ee780000-0000-4000-8000-000000000003', 'private-access-customer@example.invalid', now()),
  ('ee780000-0000-4000-8000-000000000004', 'private-access-worker@example.invalid', now()),
  ('ee780000-0000-4000-8000-000000000005', 'private-access-inactive@example.invalid', now());
update public.user_roles set role = 'admin' where user_id in (
  'ee780000-0000-4000-8000-000000000001', 'ee780000-0000-4000-8000-000000000005');
update public.user_roles set role = 'ceo' where user_id = 'ee780000-0000-4000-8000-000000000002';
update public.user_roles set role = 'worker' where user_id = 'ee780000-0000-4000-8000-000000000004';
update public.profiles set account_status = 'suspended' where id = 'ee780000-0000-4000-8000-000000000005';

insert into storage.objects(bucket_id, name) values ('commerce-private', 'private-sql-fixture.pdf');
do $$
declare
  protected_relation text;
begin
  if not exists (select from storage.buckets where id = 'commerce-private' and not public) then
    raise exception 'Commerce evidence bucket lost its private flag';
  end if;
  foreach protected_relation in array array[
    'public.commerce_expense_attachments', 'public.fiscal_documents',
    'public.fiscal_document_items', 'public.fiscal_document_artifacts']
  loop
    if has_table_privilege('anon', protected_relation, 'SELECT')
      or has_table_privilege('authenticated', protected_relation, 'SELECT') then
      raise exception 'End users can read private evidence relation %', protected_relation;
    end if;
  end loop;
end $$;

set local role anon;
do $$
begin
  if exists (select from storage.objects where bucket_id = 'commerce-private') then
    raise exception 'Anonymous direct Storage read exposed private evidence';
  end if;
  begin
    perform public.commerce_read('documents');
    raise exception 'Anonymous user called management commerce read';
  exception when insufficient_privilege then null;
  end;
end $$;

set local role authenticated;
do $$
declare
  actor uuid;
begin
  foreach actor in array array[
    'ee780000-0000-4000-8000-000000000003',
    'ee780000-0000-4000-8000-000000000004',
    'ee780000-0000-4000-8000-000000000005']::uuid[]
  loop
    perform set_config('request.jwt.claim.sub', actor::text, true);
    begin
      perform public.commerce_read('expenses');
      raise exception 'Non-management actor read private expenses';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.commerce_write('expense_save', '{}'::jsonb);
      raise exception 'Non-management actor reached private writes';
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;

select set_config('request.jwt.claim.sub', 'ee780000-0000-4000-8000-000000000001', true);
do $$
declare
  line jsonb := '{"description":"Synthetic line","quantity":1,"net_agorot":100,"vat_agorot":18,"gross_agorot":118}';
  payload jsonb := '{"supplier":{"name":"Private evidence fixture"},"document":{"expense_date":"2026-12-01","category":"office","currency":"ILS","deductibility":"pending"}}';
  result jsonb;
begin
  if exists (select from storage.objects where bucket_id = 'commerce-private') then
    raise exception 'Active staff bypassed the signed-link API via direct Storage reads';
  end if;
  begin
    perform public.commerce_write_core('expense_save', '{}'::jsonb);
    raise exception 'Authenticated actor called unbounded commerce core';
  exception when insufficient_privilege then null;
  end;
  payload := payload || jsonb_build_object('items', jsonb_build_array(line));
  begin
    perform public.commerce_write('expense_save', jsonb_set(payload, '{items}',
      (select jsonb_agg(line) from generate_series(1, 101))));
    raise exception 'Expense item limit was bypassed';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.commerce_write('expense_save', payload || jsonb_build_object('extra', repeat('a', 131072)));
    raise exception 'Commerce write payload limit was bypassed';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.commerce_write('expense_save', payload || '{"attachments":[{}]}'::jsonb);
    raise exception 'Generic expense save accepted attachment metadata';
  exception when insufficient_privilege then null;
  end;
  result := public.commerce_write('expense_save', payload || '{"attachments":[]}'::jsonb);
  if result->'data'->>'state' is distinct from 'draft' then
    raise exception 'Valid expense save stopped working';
  end if;
  perform set_config('miro.security.test_expense', result->'data'->>'id', true);
  begin
    perform public.commerce_expense_attachment_add(
      (result->'data'->>'id')::uuid, auth.uid(), '{}'::jsonb);
    raise exception 'Authenticated staff called the private attachment writer directly';
  exception when insufficient_privilege then null;
  end;
end $$;

set local role service_role;
do $$
declare
  actor uuid := 'ee780000-0000-4000-8000-000000000001';
  expense uuid := current_setting('miro.security.test_expense')::uuid;
  result jsonb;
begin
  result := public.commerce_expense_attachment_add(expense, actor,
    jsonb_build_object('original_name', 'synthetic.pdf',
      'storage_key', actor::text || '/expenses/' || expense::text || '/fixture.pdf',
      'detected_mime', 'application/pdf', 'byte_size', 20, 'sha256', repeat('a',64)));
  if result->>'expense_id' is distinct from expense::text then
    raise exception 'The dedicated private attachment writer rejected authorized metadata';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'ee780000-0000-4000-8000-000000000002', true);
do $$
begin
  if current_setting('miro.security.test_expense') is distinct from
    public.commerce_read('expenses', jsonb_build_object('id', current_setting('miro.security.test_expense')))->'rows'->0->>'id' then
    raise exception 'Authorized staff could not read the expense through its projection';
  end if;
  if exists (select from storage.objects where bucket_id = 'commerce-private') then
    raise exception 'CEO could read the bucket through the direct Storage row path';
  end if;
end $$;

rollback;
