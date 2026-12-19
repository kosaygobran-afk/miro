-- Preserve the payment replay lock and all existing commerce actions. Check
-- revisions while holding the same expense lock as the underlying transition.
alter function public.commerce_write(text,jsonb) rename to commerce_write_with_replays;
revoke all on function public.commerce_write_with_replays(text,jsonb) from public,anon,authenticated;

create function public.commerce_write(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_expense public.commerce_expenses%rowtype;
  v_result jsonb;
  v_result_row jsonb;
begin
  if p_action in ('expense_submit','expense_approve','expense_void') then
    if auth.uid() is null or coalesce(public.active_app_role(),'') not in ('admin','ceo') then
      raise exception 'Forbidden' using errcode='42501';
    end if;
    select * into v_expense from public.commerce_expenses
      where id=(p_payload->>'expense_id')::uuid for update;
    if not found or v_expense.revision is distinct from (p_payload->>'expected_revision')::integer then
      raise exception 'Expense revision conflict' using errcode='PT409';
    end if;
    if p_action='expense_void' and (v_expense.state='partially_paid' or exists (
      select 1 from public.commerce_expense_payments where expense_id=v_expense.id
    )) then
      raise exception 'Posted expense requires reversal workflow' using errcode='PT409';
    end if;
  end if;

  v_result:=public.commerce_write_with_replays(p_action,p_payload);
  if p_action='expense_pay' then
    -- Return a current balance on both first submission and exact replay.
    select to_jsonb(e) || jsonb_build_object('paid_agorot', (
      select coalesce(sum(amount_agorot),0) from public.commerce_expense_payments where expense_id=e.id
    )) into strict v_result_row from public.commerce_expenses e where e.id=(v_result->'data'->>'id')::uuid;
    v_result:=v_result || jsonb_build_object('data',v_result_row,'revision',v_result_row->'revision');
  end if;
  return v_result;
end $$;
revoke all on function public.commerce_write(text,jsonb) from public,anon;
grant execute on function public.commerce_write(text,jsonb) to authenticated;
