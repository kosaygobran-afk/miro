begin;

insert into auth.users(id, email) values
  ('bd900000-0000-4000-8000-000000000007','image-health-ceo@example.invalid'),
  ('bd900000-0000-4000-8000-000000000008','image-health-admin@example.invalid');
update public.user_roles set role='ceo' where user_id='bd900000-0000-4000-8000-000000000007';
update public.user_roles set role='admin' where user_id='bd900000-0000-4000-8000-000000000008';

insert into public.categories (id,slug,name_he,name_en)
values ('bd900000-0000-4000-8000-000000000001','image-health-fixture','תמונות','Images');
insert into public.products (id,category_id,slug,name_he,name_en,image_url)
values
  ('bd900000-0000-4000-8000-000000000002','bd900000-0000-4000-8000-000000000001','image-health-one','ראשון','First','https://example.invalid/gone.png?synthetic=1'),
  ('bd900000-0000-4000-8000-000000000003','bd900000-0000-4000-8000-000000000001','image-health-two','שני','Second',null);
insert into public.product_images (id,product_id,image_url,sort_order) values
  ('bd900000-0000-4000-8000-000000000004','bd900000-0000-4000-8000-000000000002','https://example.invalid/gone.png?synthetic=1',4),
  ('bd900000-0000-4000-8000-000000000005','bd900000-0000-4000-8000-000000000003','https://example.invalid/gone.png?synthetic=1',0),
  ('bd900000-0000-4000-8000-000000000006','bd900000-0000-4000-8000-000000000003','/images/catalog/switch-01.svg',1);

set local role authenticated;
do $$ begin
  begin perform public.catalog_image_health_report(); raise exception 'Authenticated client read private results'; exception when insufficient_privilege then null; end;
  begin perform public.catalog_image_health_claim(); raise exception 'Authenticated client claimed work'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.catalog_image_health_checks; raise exception 'Authenticated client read check rows'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role service_role;

do $$ declare report jsonb; src record; begin
  report:=public.catalog_image_health_report();
  if (report->>'total_sources')::int<>2 or (report->>'unchecked_sources')::int<>2 then raise exception 'Image sources should be unique'; end if;
  for src in select * from public.catalog_image_health_claim() loop
    update public.catalog_image_health_checks
      set outcome=case when src.source_url like 'https:%' then 'missing' else 'ok' end,
        http_status=case when src.source_url like 'https:%' then 404 else null end,
        checked_at=now(),lease_id=null,lease_until=null
    where source_key=src.source_key and lease_id=src.lease_id;
  end loop;
  if exists(select 1 from public.catalog_image_health_claim(true)) then raise exception 'Recheck disregarded cooldown'; end if;
  report:=public.catalog_image_health_report();
  if (report->>'unchecked_sources')::int<>0 or (report->>'issue_count')::int<>2 then raise exception 'One URL shared by two products must alert each product once'; end if;
  if report::text like '%synthetic=1%' or report->'issues'->0->>'gallery_position' <> '1' then raise exception 'Report exposed raw URL or did not prefer the gallery slot'; end if;
  update public.catalog_image_health_checks set checked_at=now()-interval '3 minutes' where outcome='missing';
  if (select count(*) from public.catalog_image_health_claim(true))<>1 then raise exception 'Existing failure did not recheck'; end if;
  if exists(select 1 from public.catalog_image_health_claim(true)) then raise exception 'A second scan obtained an active lease'; end if;
  update public.catalog_image_health_checks set lease_until=now()-interval '1 second';
  if (select count(*) from public.catalog_image_health_claim(true))<>1 then raise exception 'Expired lease did not recover'; end if;
end $$;
reset role;

delete from public.product_images where id in ('bd900000-0000-4000-8000-000000000004','bd900000-0000-4000-8000-000000000005');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bd900000-0000-4000-8000-000000000008', true);
do $$ begin
  begin perform public.catalog_clear_checked_legacy_image('bd900000-0000-4000-8000-000000000002',repeat('a',64)); raise exception 'Admin cleared CEO-only finding'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', 'bd900000-0000-4000-8000-000000000007', true);
do $$ declare key text:=encode(sha256(convert_to('https://example.invalid/gone.png?synthetic=1','UTF8')), 'hex'); begin
  begin perform public.catalog_clear_checked_legacy_image('bd900000-0000-4000-8000-000000000002',repeat('a',64)); raise exception 'Stale reference was removed'; exception when sqlstate 'PT409' then null; end;
  perform public.catalog_clear_checked_legacy_image('bd900000-0000-4000-8000-000000000002',key);
end $$;
reset role;
do $$ begin
  if (public.catalog_image_health_report()->>'issue_count')::int<>0 then raise exception 'Removed sources still show alerts'; end if;
end $$;
rollback;
