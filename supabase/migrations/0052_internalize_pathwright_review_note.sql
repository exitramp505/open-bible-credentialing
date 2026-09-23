-- Remove an internal migration-review note from applicant-facing draft content.
-- Keep the review concern in administrator-only version metadata instead.

do $$
declare
  v_draft uuid;
  v_removed int:=0;
begin
  select id into v_draft
  from public.pathway_versions
  where version_label='2026.1'
    and status='draft'
    and draft_kind='correction'
  order by revision_number desc
  limit 1;

  if v_draft is null then
    raise exception 'Pathway 2026.1 correction draft not found';
  end if;

  delete from public.pathway_step_blocks b
  using public.pathway_steps st, public.pathway_sections ps
  where b.pathway_step_id=st.id
    and st.pathway_section_id=ps.id
    and ps.pathway_version_id=v_draft
    and ps.section_key='pathway_to_credentials'
    and st.step_key='credential_levels'
    and b.block_type='callout'
    and b.content->>'title'='Course-link review before publication';

  get diagnostics v_removed=row_count;

  update public.pathway_versions
  set change_notes=concat_ws(
        E'\n',
        nullif(trim(coalesce(change_notes,'')),''),
        'Internal review before publication: reconcile the legacy Pathwright credential-level/course material with current Open Bible East requirements, including the current Specialized License listing, and verify any education/course links.'
      ),
      updated_at=now()
  where id=v_draft
    and position('Internal review before publication:' in coalesce(change_notes,''))=0;

  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(
    v_draft,
    null,
    'draft_review_note_internalized',
    jsonb_build_object(
      'removedApplicantFacingBlocks',v_removed,
      'review','Credential levels and legacy education/course links require verification before publication.'
    )
  );
end;
$$;
