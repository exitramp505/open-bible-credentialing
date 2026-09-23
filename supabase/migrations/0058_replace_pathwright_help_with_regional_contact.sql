-- Replace the Pathwright-specific feedback instructions with the new regional help card
-- that appears consistently on every native pathway lesson.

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
    and st.step_key='introduction'
    and b.block_type='callout'
    and lower(coalesce(b.content->>'title',''))='need help?';

  get diagnostics v_removed=row_count;

  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(
    v_draft,
    null,
    'pathwright_help_replaced',
    jsonb_build_object(
      'removedLegacyHelpBlocks',v_removed,
      'replacement','Regional credentialing help card on every native pathway lesson'
    )
  );
end;
$$;
