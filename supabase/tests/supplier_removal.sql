begin;
insert into auth.users(id,email,email_confirmed_at)
values ('00000000-0000-4000-8000-000000007201','supplier-admin@example.invalid',now());
update public.user_roles set role='admin' where user_id='00000000-0000-4000-8000-000000007201';
insert into public.suppliers(id,company_name) values
('00000000-0000-4000-8000-000000007202','Expense supplier'),
('00000000-0000-4000-8000-000000007203','Unused supplier');
insert into public.commerce_expenses(supplier_id,expense_date,category)
values ('00000000-0000-4000-8000-000000007202',current_date,'test');

set local role service_role;
do $$
declare
  actor constant uuid := '00000000-0000-4000-8000-000000007201';
  used constant uuid := '00000000-0000-4000-8000-000000007202';
  unused constant uuid := '00000000-0000-4000-8000-000000007203';
begin
  if not public.remove_managed_supplier(used, actor) then
    raise exception 'Removed a linked supplier';
  end if;
  if public.remove_managed_supplier(unused, actor) then
    raise exception 'Failed to remove an unused supplier';
  end if;
  begin
    perform public.remove_managed_supplier(unused, actor);
    raise exception 'Reported success for a missing supplier';
  exception when no_data_found then null; end;
end $$;
reset role;

do $$ begin
  if not exists (select 1 from public.commerce_expenses e join public.suppliers s
      on e.supplier_id = s.id where s.id='00000000-0000-4000-8000-000000007202' and not s.is_active)
      or exists (select 1 from public.suppliers where id='00000000-0000-4000-8000-000000007203') then
    raise exception 'Supplier history or deletion mismatch';
  end if;
  if (select count(*) from public.audit_events where user_id='00000000-0000-4000-8000-000000007201'
      and action in ('supplier_deleted', 'supplier_deactivated')) <> 2 then
    raise exception 'Expected one audit per removal';
  end if;
end $$;
rollback;
