-- Getting Acquainted can flag a prior divorce before the applicant is routed
-- to a region. Assign the regional RED as soon as routing identifies the region.
-- Never replace an interviewer whom staff explicitly assigned.
create or replace function app_private.dr_assign_after_region_routing()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_case record;
begin
 if coalesce(new.region_id,new.suggested_region_id) is null
    or coalesce(new.region_id,new.suggested_region_id) is not distinct from
       coalesce(old.region_id,old.suggested_region_id)
 then return new; end if;

 for v_case in
   select c.subject_type,c.subject_name,c.trigger_source,c.exception_case_id
   from public.divorce_remarriage_cases c
   where c.application_id=new.id
     and c.status='awaiting_assignment'
     and c.assigned_interviewer_user_id is null
 loop
   perform app_private.ensure_divorce_remarriage_case(
     new.id,v_case.subject_type,v_case.subject_name,
     v_case.trigger_source,v_case.exception_case_id);
 end loop;
 return new;
end;
$$;
revoke all on function app_private.dr_assign_after_region_routing() from public,anon,authenticated;
drop trigger if exists dr_assign_after_region_routing on public.credential_applications;
create trigger dr_assign_after_region_routing
after update of region_id,suggested_region_id on public.credential_applications
for each row execute function app_private.dr_assign_after_region_routing();
