-- Staff read of genuine native applicant lesson completion.
-- No manual verification, lesson records, workflow decisions or privileges change.
-- The RPC only exposes counts for learning sections to authorized staff.
create or replace function app_private.current_staff_applicant_learning_progress(p_application_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path=''
as $$
declare v_result jsonb;
begin
  if (select auth.uid()) is null
    or not app_private.current_staff_can_view_application(p_application_id) then
    raise exception 'Credentialing file unavailable for this staff role';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'sectionKey',progress.section_key,
    'completed',progress.completed_count,
    'total',progress.total_count
  ) order by progress.section_order),'[]'::jsonb)
  into v_result
  from (
    select ps.section_key,ps.sort_order as section_order,
      count(st.id)::integer as total_count,
      count(pr.id)::integer as completed_count
    from public.credential_applications a
    join public.pathway_sections ps
      on ps.pathway_version_id=a.pathway_version_id
      and ps.section_key in (
        'pathway_to_credentials',
        'our_statements',
        'orientation_who_we_are',
        'orientation_how_we_function',
        'orientation_how_we_minister',
        'open_bible_east'
      )
      and ps.is_enabled and ps.archived_at is null
    join public.pathway_steps st
      on st.pathway_section_id=ps.id
      and st.is_enabled and st.archived_at is null
      and st.owner_kind in ('applicant','shared')
      and st.step_type in ('content','video','external_link','acknowledgement')
    left join public.applicant_pathway_step_progress pr
      on pr.application_id=a.id
      and pr.section_key=ps.section_key
      and pr.step_key=st.step_key
      and pr.status='complete'
    where a.id=p_application_id
    group by ps.section_key,ps.sort_order
  ) progress;

  return coalesce(v_result,'[]'::jsonb);
end;
$$;
revoke all on function app_private.current_staff_applicant_learning_progress(uuid)
  from public,anon,authenticated;
grant execute on function app_private.current_staff_applicant_learning_progress(uuid)
  to authenticated;

create or replace function public.current_staff_applicant_learning_progress(p_application_id uuid)
returns jsonb
language sql stable security invoker
set search_path=''
as $$
  select app_private.current_staff_applicant_learning_progress(p_application_id);
$$;
revoke all on function public.current_staff_applicant_learning_progress(uuid)
  from public,anon;
grant execute on function public.current_staff_applicant_learning_progress(uuid)
  to authenticated;
