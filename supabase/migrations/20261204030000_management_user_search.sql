-- Search and paginate the directory in one authorized query. Only the
-- current page contains private user data.
begin;

create or replace function public.management_user_directory(
  p_query text default null,
  p_role text default null,
  p_status text default null,
  p_limit integer default 100,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := public.active_app_role();
  v_query text := lower(btrim(coalesce(p_query, '')));
begin
  if v_role is null or v_role not in ('admin', 'ceo') then
    raise exception 'Management permission required' using errcode = '42501';
  end if;
  if length(v_query) > 100 then
    raise exception 'Invalid directory query' using errcode = '22023';
  end if;

  return (
    with matches as not materialized (
      select p.id, p.full_name, p.phone, p.account_status, p.created_at,
             coalesce(r.role, 'customer') as role, coalesce(u.email, '') as email
      from public.profiles p
      left join public.user_roles r on r.user_id = p.id
      left join auth.users u on u.id = p.id
      where (p_role is null or coalesce(r.role, 'customer') = p_role)
        and (p_status is null or p.account_status = p_status)
        and (v_query = ''
          or position(v_query in lower(p.full_name)) > 0
          or position(v_query in lower(p.phone)) > 0
          or position(v_query in lower(u.email)) > 0)
    ), page as (
      select * from matches
      order by created_at desc, id desc
      limit least(100, greatest(1, coalesce(p_limit, 100)))
      offset greatest(0, coalesce(p_offset, 0))
    )
    select jsonb_build_object(
      'users', coalesce((
        select jsonb_agg(to_jsonb(page) order by created_at desc, id desc) from page
      ), '[]'::jsonb),
      'totalCount', (select count(*) from matches)
    )
  );
end $$;

revoke all on function public.management_user_directory(text, text, text, integer, integer)
  from public, anon, service_role;
grant execute on function public.management_user_directory(text, text, text, integer, integer)
  to authenticated;

commit;
