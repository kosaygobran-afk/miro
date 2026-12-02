begin;
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
('00000000-0000-0000-0000-000000000801','design-ceo@example.invalid',now(),'{}'),
('00000000-0000-0000-0000-000000000802','design-admin@example.invalid',now(),'{}');
update public.user_roles set role='ceo' where user_id='00000000-0000-0000-0000-000000000801';
update public.user_roles set role='admin' where user_id='00000000-0000-0000-0000-000000000802';
set local role anon;
do $$ declare config jsonb; begin
 config := public.get_public_inventory_defaults();
 if config ? 'internal_note' or (select count(*) from jsonb_object_keys(config)) > 2 then raise exception 'Invalid public inventory projection';end if;
 config := public.get_public_storefront_design();
 if config->'hero' is null or config ? 'finance' or config ? 'public_contact' then raise exception 'Invalid public design projection'; end if;
 if public.get_public_storefront_design_with_brand_background()#>>'{brands,darkLogoBackground}' is distinct from 'theme'
 then raise exception 'Dark logo background should default to theme'; end if;
 if public.get_public_storefront_design_with_rail_settings()->>'railIdleSeconds' is distinct from '10'
 then raise exception 'Rail idle delay should default to ten seconds'; end if;
 begin perform public.update_storefront_design(config,now());raise exception 'Anon design write allowed';exception when insufficient_privilege then null;end;
 begin perform public.update_storefront_design_with_brand_background(config,now(),'white');raise exception 'Anon brand background write allowed';exception when insufficient_privilege then null;end;
 begin perform public.update_storefront_design_with_rail_settings(config,now(),null,20);raise exception 'Anon rail idle delay write allowed';exception when insufficient_privilege then null;end;
 begin perform public.update_storefront_design_with_fractional_rail_settings(config,now(),null,1.5);raise exception 'Anon fractional rail delay write allowed';exception when insufficient_privilege then null;end;
 begin perform value from public.business_settings;raise exception 'Anon settings read allowed';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000802',true);
do $$ declare config jsonb; rev timestamptz; begin
 select value,updated_at into config,rev from public.business_settings where key='storefront_design';
 begin perform public.update_storefront_design(config,rev);raise exception 'Admin design write allowed';exception when insufficient_privilege then null;end;
 begin perform public.update_storefront_design_with_brand_background(config,rev,'white');raise exception 'Admin brand background write allowed';exception when insufficient_privilege then null;end;
 begin perform public.update_storefront_design_with_rail_settings(config,rev,null,20);raise exception 'Admin rail idle delay write allowed';exception when insufficient_privilege then null;end;
 begin perform public.update_storefront_design_with_fractional_rail_settings(config,rev,null,1.5);raise exception 'Admin fractional rail delay write allowed';exception when insufficient_privilege then null;end;
 begin perform public.set_business_setting('storefront_design',config);raise exception 'Admin generic setting write allowed';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000801',true);
do $$ declare config jsonb; rev timestamptz; next_rev timestamptz; old_version bigint; begin
 select value,updated_at into config,rev from public.business_settings where key='storefront_design';
 select version into old_version from public.store_catalog_version where id=1;
 config := jsonb_set(config,'{hero,intervalSeconds}','12');
 next_rev := public.update_storefront_design_with_brand_background(config,rev,'white');
 if public.get_public_storefront_design_with_brand_background()#>>'{brands,darkLogoBackground}' is distinct from 'white'
 then raise exception 'CEO brand background change not public'; end if;
 if public.get_public_storefront_design()#>'{brands,darkLogoBackground}' is not null
 then raise exception 'Legacy design projection changed shape'; end if;
 if public.get_public_storefront_design()#>>'{hero,intervalSeconds}' <> '12' then raise exception 'CEO changes not public';end if;
 if (select version from public.store_catalog_version where id=1) <= old_version then raise exception 'Design failed to refresh catalog';end if;
 if not exists (
   select from public.audit_events
   where action='setting_changed' and details#>>'{new_value,brands,darkLogoBackground}'='white'
 ) then raise exception 'Brand background change was not audited'; end if;
 begin perform public.update_storefront_design_with_brand_background(config,rev - interval '1 second','theme');raise exception 'Stale brand background write allowed';exception when sqlstate 'PT409' then null;end;
 begin perform public.update_storefront_design_with_brand_background(config,next_rev,'red');raise exception 'Invalid brand background allowed';exception when invalid_parameter_value then null;end;
 next_rev := public.update_storefront_design(config,next_rev);
 if public.get_public_storefront_design_with_brand_background()#>>'{brands,darkLogoBackground}' is distinct from 'white'
 then raise exception 'Legacy writer reset the logo background'; end if;
 next_rev := public.update_storefront_design_with_rail_settings(config,next_rev,null,20);
 if public.get_public_storefront_design_with_rail_settings()->>'railIdleSeconds' is distinct from '20'
    or public.get_public_storefront_design_with_rail_settings()#>>'{brands,darkLogoBackground}' is distinct from 'white'
 then raise exception 'CEO rail idle delay changed unrelated settings or was not published'; end if;
 if (public.get_public_storefront_design() ? 'railIdleSeconds')
    or (public.get_public_storefront_design_with_brand_background() ? 'railIdleSeconds')
 then raise exception 'Earlier public design projection changed shape'; end if;
 if not exists (
   select from public.audit_events
   where action='setting_changed' and details#>>'{new_value,railIdleSeconds}'='20'
 ) then raise exception 'Rail idle delay change was not audited'; end if;
 begin perform public.update_storefront_design_with_rail_settings(config,rev - interval '1 second',null,10);raise exception 'Stale rail idle delay write allowed';exception when sqlstate 'PT409' then null;end;
 begin perform public.update_storefront_design_with_rail_settings(config,next_rev,null,0);raise exception 'Out-of-range rail idle delay allowed';exception when invalid_parameter_value then null;end;
 begin perform public.update_storefront_design_with_rail_settings(config,next_rev,null,301);raise exception 'Out-of-range rail idle delay allowed';exception when invalid_parameter_value then null;end;
 next_rev := public.update_storefront_design_with_brand_background(config,next_rev,'theme');
 if public.get_public_storefront_design_with_brand_background()#>>'{brands,darkLogoBackground}' is distinct from 'theme'
 then raise exception 'CEO could not restore the dark logo background'; end if;
 if public.get_public_storefront_design_with_rail_settings()->>'railIdleSeconds' is distinct from '20'
 then raise exception 'Earlier brand background writer reset the rail idle delay'; end if;
 next_rev := public.update_storefront_design(config,next_rev);
 if public.get_public_storefront_design_with_rail_settings()->>'railIdleSeconds' is distinct from '20'
 then raise exception 'Legacy writer reset the rail idle delay'; end if;
 next_rev := public.update_storefront_design_with_fractional_rail_settings(config,next_rev,null,1.5);
 if public.get_public_storefront_design_with_fractional_rail_settings()->>'railIdleSeconds' is distinct from '1.5'
    or public.get_public_storefront_design_with_rail_settings()->>'railIdleSeconds' is distinct from '2'
 then raise exception 'Fractional delay or legacy projection is incorrect'; end if;
 if not exists (
   select from public.audit_events
   where action='setting_changed' and details#>>'{new_value,railIdleSeconds}'='1.5'
 ) then raise exception 'Exact rail delay was not audited'; end if;
 begin perform public.update_storefront_design_with_fractional_rail_settings(config,rev - interval '1 second',null,2);raise exception 'Stale fractional rail write allowed';exception when sqlstate 'PT409' then null;end;
 begin perform public.update_storefront_design_with_fractional_rail_settings(config,next_rev,null,1.25);raise exception 'Invalid quarter-second delay allowed';exception when invalid_parameter_value then null;end;
 next_rev := public.update_storefront_design_with_rail_settings(config,next_rev,null,2);
 if public.get_public_storefront_design_with_fractional_rail_settings()->>'railIdleSeconds' is distinct from '1.5'
 then raise exception 'Earlier editor reset the fractional delay on an unrelated save'; end if;
 next_rev := public.update_storefront_design_with_rail_settings(config,next_rev,null,3);
 if public.get_public_storefront_design_with_fractional_rail_settings()->>'railIdleSeconds' is distinct from '3'
 then raise exception 'Earlier editor could not change the published delay'; end if;
 begin perform public.update_storefront_design(config,rev - interval '1 second');raise exception 'Stale write allowed';exception when sqlstate 'PT409' then null;end;
 begin perform public.update_storefront_design(jsonb_set(config,'{hero,intervalSeconds}','0'),next_rev);raise exception 'Invalid duration allowed';exception when invalid_parameter_value then null;end;
 begin perform public.set_business_setting('storefront_design',config || '{"private_note":"must never be public"}'::jsonb);raise exception 'Unrecognised public fields allowed';exception when invalid_parameter_value then null;end;
 begin perform public.update_storefront_design(jsonb_set(config,'{hero,slides,0,imageUrl}','"javascript:alert(1)"'),next_rev);raise exception 'Unsafe image URL allowed';exception when invalid_parameter_value then null;end;
end $$;
reset role;
rollback;
