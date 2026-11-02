-- 0090: The secure beneficiary submission itself completes the published
-- pathway task. Completion is server-derived; applicants cannot self-mark
-- this financial/beneficiary form complete via the learning-step API.
create or replace function app_private.life_benefit_complete_pathway()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status <> 'submitted' then return new; end if;
 insert into public.applicant_pathway_step_progress(
  application_id,section_key,step_key,status,completed_at,completed_by)
 select new.application_id,section.section_key,'life_beneficiary',
        'complete',now(),(select auth.uid())
 from public.credential_applications application
 join public.pathway_sections section on section.pathway_version_id=application.pathway_version_id
 join public.pathway_steps step on step.pathway_section_id=section.id
 where application.id=new.application_id and step.step_key='life_beneficiary'
   and section.archived_at is null and step.archived_at is null
 on conflict(application_id,section_key,step_key) do update set
  status='complete',completed_at=excluded.completed_at,
  completed_by=excluded.completed_by,updated_at=now();
 return new;
end; $$;
revoke all on function app_private.life_benefit_complete_pathway() from public,anon,authenticated;
drop trigger if exists life_benefit_complete_pathway on app_private.life_benefit_designations;
create trigger life_benefit_complete_pathway after insert or update of status,submitted_at
on app_private.life_benefit_designations for each row
when (new.status='submitted') execute function app_private.life_benefit_complete_pathway();
