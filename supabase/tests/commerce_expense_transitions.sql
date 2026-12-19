begin;
insert into auth.users(id,raw_user_meta_data) values ('00000000-0000-0000-0000-000000000857','{"full_name":"Expense CEO"}');
update public.user_roles set role='ceo' where user_id='00000000-0000-0000-0000-000000000857';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000857',true);
do $$
declare
  draft jsonb:='{"supplier":{"name":"Test supplier"},"document":{"document_date":"2026-12-18","expense_date":"2026-12-18","category":"office","currency":"ILS","deductibility":"pending"},"items":[{"description":"test","quantity":2,"net_agorot":10000,"vat_agorot":1800,"gross_agorot":11800}]}';
  expense jsonb;
  payment jsonb;
  result jsonb;
begin
  result:=public.commerce_write('expense_save',draft);
  expense:=jsonb_build_object('expense_id',result->'data'->'id');
  begin
    perform public.commerce_write_with_replays('expense_submit',expense);
    raise exception 'Expense transition guard bypassed';
  exception when insufficient_privilege then null; end;
  perform public.commerce_write('expense_save',draft||jsonb_build_object('id',expense->'expense_id','expected_revision',1));
  begin
    perform public.commerce_write('expense_submit',expense||'{"expected_revision":1}');
    raise exception 'Stale submission accepted';
  exception when sqlstate 'PT409' then null; end;
  perform public.commerce_write('expense_submit',expense||'{"expected_revision":2}');
  begin
    perform public.commerce_write('expense_approve',expense||'{"decision":"approved"}');
    raise exception 'Approval without a revision accepted';
  exception when sqlstate 'PT409' then null; end;
  perform public.commerce_write('expense_approve',expense||'{"decision":"approved","expected_revision":3}');
  begin
    perform public.commerce_write('expense_void',expense||'{"expected_revision":3}');
    raise exception 'Stale void accepted';
  exception when sqlstate 'PT409' then null; end;
  payment:=expense||'{"amount_agorot":5000,"method":"cash","effect_key":"expense-test-857"}';
  result:=public.commerce_write('expense_pay',payment);
  if (result->'data'->>'paid_agorot')::int is distinct from 5000 then raise exception 'Partial payment missing'; end if;
  begin
    perform public.commerce_write('expense_void',expense||'{"expected_revision":5}');
    raise exception 'Voided an expense with an existing partial payment';
  exception when sqlstate 'PT409' then null; end;
  perform public.commerce_write('expense_pay',payment||'{"amount_agorot":6800,"effect_key":"expense-test-857-final"}');
  result:=public.commerce_write('expense_pay',payment);
  if result->>'replayed' is distinct from 'true' or (result->'data'->>'paid_agorot')::int is distinct from 11800
    or result->'data'->>'state' is distinct from 'paid' then raise exception 'Replay balance wrong'; end if;
  result:=public.commerce_write('expense_save',draft);
  result:=public.commerce_write('expense_void',jsonb_build_object('expense_id',result->'data'->'id','expected_revision',1));
  if result->'data'->>'state' is distinct from 'void' then raise exception 'Draft void failed'; end if;
end $$;
rollback;
