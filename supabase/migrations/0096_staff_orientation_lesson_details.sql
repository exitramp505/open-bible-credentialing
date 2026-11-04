-- Extend staff's existing native learning read with individual lessons and only
-- applicant-authored orientation written responses. Never expose answer keys,
-- objective answer selections, or doctrinal assessment essays here.
-- Existing summary fields remain backwards compatible.
create or replace function app_private.current_staff_applicant_learning_progress(
  p_application_id uuid
) returns jsonb
language plpgsql stable security definer
set search_path=''
as $$
declare
  v_result jsonb;
begin
  if (select auth.uid()) is null
    or not app_private.current_staff_can_view_application(p_application_id) then
    raise exception 'Credentialing file unavailable for this staff role';
  end if;

  with lesson_rows as (
    select ps.section_key,
      ps.sort_order as section_order,
      st.step_key,
      st.title as step_title,
      st.sort_order as step_order,
      (pr.id is not null) as is_complete,
      pr.completed_at,
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'question',q.question->>'prompt',
            'answer',qa.answers->>(q.question->>'id')
          ) order by q.ordinality
        )
        from app_private.pathway_lesson_quizzes bank,
          lateral jsonb_array_elements(bank.questions)
            with ordinality as q(question,ordinality)
        where bank.pathway_version_id=a.pathway_version_id
          and bank.section_key=ps.section_key
          and bank.step_key=st.step_key
          and q.question->>'type'='open_response'
          and nullif(trim(coalesce(qa.answers->>(q.question->>'id'),'')),'') is not null
      ),'[]'::jsonb) as written_answers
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
    left join app_private.applicant_lesson_quiz_answers qa
      on qa.application_id=a.id
      and qa.section_key=ps.section_key
      and qa.step_key=st.step_key
    where a.id=p_application_id
  ), grouped as (
    select section_key,
      min(section_order) as section_order,
      count(*)::integer as total_count,
      count(*) filter (where is_complete)::integer as completed_count,
      jsonb_agg(jsonb_build_object(
        'stepKey',step_key,
        'title',step_title,
        'complete',is_complete,
        'completedAt',completed_at,
        'writtenAnswers',written_answers
      ) order by step_order) as lessons
    from lesson_rows
    group by section_key
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'sectionKey',section_key,
    'completed',completed_count,
    'total',total_count,
    'lessons',lessons
  ) order by section_order),'[]'::jsonb)
  into v_result from grouped;

  return coalesce(v_result,'[]'::jsonb);
end;
$$;

revoke all on function app_private.current_staff_applicant_learning_progress(uuid)
  from public,anon,authenticated;
grant execute on function app_private.current_staff_applicant_learning_progress(uuid)
  to authenticated;

-- Public wrapper already exists with execute granted only to authenticated.
-- Its implementation still forwards to the protected private RPC.
