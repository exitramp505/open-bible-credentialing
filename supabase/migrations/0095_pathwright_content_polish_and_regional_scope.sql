
-- Review of the 108 Pathwright screenshots covering 31 pathway steps.
-- Create a new correction draft; never change published revision 2 or applicant progress.
-- This migration is intentionally UNPUBLISHED and depends on applying 0093 + 0094
-- only after the compatible applicant quiz interface is live.
create or replace function app_private.pathway_visibility_rule_matches(
  p_application_id uuid,
  p_rule jsonb
)
returns boolean
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_item jsonb;
  v_answers jsonb;
  v_value jsonb;
  v_operator text;
  v_field text;
  v_source text;
  v_text text;
begin
  if p_rule is null or p_rule='{}'::jsonb then
    return true;
  end if;

  if jsonb_typeof(p_rule->'all')='array' then
    for v_item in select value from jsonb_array_elements(p_rule->'all')
    loop
      if not app_private.pathway_visibility_rule_matches(p_application_id,v_item) then
        return false;
      end if;
    end loop;
    return true;
  end if;

  if jsonb_typeof(p_rule->'any')='array' then
    for v_item in select value from jsonb_array_elements(p_rule->'any')
    loop
      if app_private.pathway_visibility_rule_matches(p_application_id,v_item) then
        return true;
      end if;
    end loop;
    return false;
  end if;

  v_source:=nullif(trim(coalesce(p_rule->>'source','')),'');
  v_field:=nullif(trim(coalesce(p_rule->>'field','')),'');
  v_operator:=coalesce(nullif(trim(coalesce(p_rule->>'operator','')),''),'equals');

  if v_source is null or v_field is null then
    return true;
  end if;

  if v_source='region' then
    if v_field<>'code' then return false; end if;
    select to_jsonb(r.code) into v_value
    from public.credential_applications a
    join public.regions r on r.id=a.region_id
    where a.id=p_application_id;
  else
    v_answers:=app_private.pathway_rule_source_answers(p_application_id,v_source);
    v_value:=v_answers #> string_to_array(v_field,'.');
  end if;
  v_text:=case when v_value is null or v_value='null'::jsonb then null else v_value #>> '{}' end;

  if v_operator='equals' then
    return v_value is not distinct from p_rule->'value';
  elsif v_operator='not_equals' then
    return v_value is distinct from p_rule->'value';
  elsif v_operator='is_true' then
    return v_value='true'::jsonb;
  elsif v_operator='is_false' then
    return v_value='false'::jsonb;
  elsif v_operator='is_set' then
    return v_value is not null
      and v_value<>'null'::jsonb
      and (jsonb_typeof(v_value)<>'string' or nullif(trim(coalesce(v_text,'')),'') is not null);
  elsif v_operator='is_not_set' then
    return v_value is null
      or v_value='null'::jsonb
      or (jsonb_typeof(v_value)='string' and nullif(trim(coalesce(v_text,'')),'') is null);
  end if;

  return false;
end;
$$;


create or replace function public.save_pathway_step_visibility_rule(
  p_step_id uuid,
  p_rule jsonb
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version_id uuid;
  v_rule jsonb:=coalesce(p_rule,'{}'::jsonb);
  v_source text;
  v_field text;
  v_operator text;
begin
  select ps.pathway_version_id into v_version_id
  from public.pathway_steps st
  join public.pathway_sections ps on ps.id=st.pathway_section_id
  where st.id=p_step_id;

  if v_version_id is null then raise exception 'Pathway step not found'; end if;
  perform app_private.require_draft_pathway_version(v_version_id);

  if v_rule<>'{}'::jsonb then
    if v_rule ? 'all' or v_rule ? 'any' then
      raise exception 'Grouped rules are reserved for a future builder release';
    end if;

    v_source:=nullif(trim(coalesce(v_rule->>'source','')),'');
    v_field:=nullif(trim(coalesce(v_rule->>'field','')),'');
    v_operator:=coalesce(nullif(trim(coalesce(v_rule->>'operator','')),''),'equals');

    if v_source not in ('getting_acquainted','ministerial_application','region') then
      raise exception 'Unsupported conditional rule source';
    end if;
    if v_source='region' and v_field<>'code' then
      raise exception 'Region conditions must use the assigned region code';
    end if;
    if v_field is null or v_field !~ '^[A-Za-z0-9_.]+$' then
      raise exception 'Invalid conditional rule field';
    end if;
    if v_operator not in ('equals','not_equals','is_true','is_false','is_set','is_not_set') then
      raise exception 'Unsupported conditional rule operator';
    end if;
    if v_operator in ('equals','not_equals') and not (v_rule ? 'value') then
      raise exception 'A comparison value is required';
    end if;
  end if;

  update public.pathway_steps
  set visibility_rule=v_rule,
      updated_at=now()
  where id=p_step_id;
end;
$$;


do $polish$
declare
  v_published uuid;
  v_draft uuid;
  v_source_count int;
  v_draft_count int;
  v_next int;
begin
  select id into v_published
  from public.pathway_versions
  where version_label='2026.1' and revision_number=2 and status='published';

  if v_published is null then
    raise exception 'Expected published Pathway 2026.1 revision 2';
  end if;

  select id into v_draft
  from public.pathway_versions
  where version_label='2026.1' and revision_number=3 and status='draft'
    and draft_kind='correction';

  if v_draft is null then
    select coalesce(max(revision_number),0)+1 into v_next
    from public.pathway_versions where version_label='2026.1';
    if v_next<>3 then raise exception 'Expected revision 3 to be the next correction'; end if;
    v_draft:=app_private.clone_pathway_version(
      v_published,'2026.1',3,'correction',
      'Complete editorial review of all 31 Pathwright source steps; sharpen teaching and keep East-only regional requirements scoped.',null
    );
  end if;

  -- Replace only content blocks in the independent, unpublished correction draft.
  delete from public.pathway_step_blocks b
  using public.pathway_steps st, public.pathway_sections ps
  where b.pathway_step_id=st.id
    and st.pathway_section_id=ps.id
    and ps.pathway_version_id=v_draft
    and (ps.section_key,st.step_key) in (('pathway_to_credentials','introduction'),('our_statements','open_bible_manual'),('our_statements','our_statements'),('our_statements','official_statements'),('our_statements','ministerial_standards'),('credential_application','before_application'),('doctrine','prepare_doctrine'),('whats_next','approval_process'));

  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select st.id,c.block_type,c.content,c.sort_order
  from jsonb_to_recordset($lessoncontent$[{"section_key":"pathway_to_credentials","step_key":"introduction","block_type":"heading","content":{"text":"Welcome to the Pathway to Credentials"},"sort_order":10},{"section_key":"pathway_to_credentials","step_key":"introduction","block_type":"paragraph","content":{"text":"God calls people into ministry. Ministerial credentials do not create that calling; they recognize it and provide a community of accountability, encouragement, and partnership."},"sort_order":20},{"section_key":"pathway_to_credentials","step_key":"introduction","block_type":"paragraph","content":{"text":"In Galatians 2:9, Paul describes receiving the right hand of fellowship from recognized church leaders. He had already been called, but that relationship affirmed his ministry and shared mission. That is the spirit in which we approach credentialing."},"sort_order":30},{"section_key":"pathway_to_credentials","step_key":"introduction","block_type":"paragraph","content":{"text":"Open Bible Churches is more than a credentialing organization. We are a family of ministers and churches committed to making disciples, developing leaders, and multiplying churches around the world."},"sort_order":40},{"section_key":"pathway_to_credentials","step_key":"introduction","block_type":"paragraph","content":{"text":"As you move through this pathway, you will learn who we are, review our beliefs and ministerial standards, complete the required information, and meet with leaders who want to get to know you. The goal is mutual discernment, not simply completing forms."},"sort_order":50},{"section_key":"pathway_to_credentials","step_key":"introduction","block_type":"callout","content":{"title":"Your next step","text":"Start with the credential levels so you understand the preparation and expectations. Questions are welcome; contact your regional credentialing team at any point."},"sort_order":60},{"section_key":"pathway_to_credentials","step_key":"introduction","block_type":"acknowledgement","content":{"text":"I am ready to begin learning about Open Bible and the credentialing process.","buttonLabel":"Mark complete & continue"},"sort_order":70},{"section_key":"our_statements","step_key":"open_bible_manual","block_type":"heading","content":{"text":"Learning to Use the Open Bible Manual"},"sort_order":10},{"section_key":"our_statements","step_key":"open_bible_manual","block_type":"paragraph","content":{"text":"Being part of a family means sharing both freedom and responsibility. The Open Bible Manual describes our beliefs, how we govern ourselves, our ministerial commitments, and how we serve together."},"sort_order":20},{"section_key":"our_statements","step_key":"open_bible_manual","block_type":"paragraph","content":{"text":"You do not need to memorize the manual. You do need to know how to find its guidance and understand the commitments you will be asked to make."},"sort_order":30},{"section_key":"our_statements","step_key":"open_bible_manual","block_type":"link","content":{"label":"Open the current Open Bible Manual","url":"https://www.openbible.org/resources/open-bible-manual"},"sort_order":40},{"section_key":"our_statements","step_key":"open_bible_manual","block_type":"heading","content":{"text":"Understand how the manual is organized"},"sort_order":50},{"section_key":"our_statements","step_key":"open_bible_manual","block_type":"paragraph","content":{"text":"The manual uses section-based page numbers, such as 2.1, rather than one continuous page count. Its table of contents will help you move between statements, bylaws, policies, and ethical expectations."},"sort_order":60},{"section_key":"our_statements","step_key":"open_bible_manual","block_type":"callout","content":{"title":"Practice 1 · Find a belief","text":"In the Statement of Faith, find the section titled Heaven. Notice its section and page reference. This is a navigation exercise; you do not need to submit the number."},"sort_order":70},{"section_key":"our_statements","step_key":"open_bible_manual","block_type":"callout","content":{"title":"Practice 2 · Connect bylaws and policy","text":"Find the bylaw addressing ministerial financial participation or tithing, then locate related procedures or policies. Notice the difference: bylaws establish the governing requirement; policies explain how it is carried out. Use the current manual rather than relying on an old page reference."},"sort_order":80},{"section_key":"our_statements","step_key":"open_bible_manual","block_type":"callout","content":{"title":"Practice 3 · Apply the Covenant of Ethics","text":"Find the Covenant of Ethics. Consider one responsibility in each area: personal and family life, church relationships and ministry, and relationships with fellow ministers and Open Bible leadership. Think about why those commitments matter in your own ministry."},"sort_order":90},{"section_key":"our_statements","step_key":"open_bible_manual","block_type":"paragraph","content":{"text":"These exercises prepare you to make informed commitments. If you encounter something you cannot affirm or do not understand, note it and discuss it with your regional credentialing team before signing the application."},"sort_order":100},{"section_key":"our_statements","step_key":"open_bible_manual","block_type":"acknowledgement","content":{"text":"I have opened the current Open Bible Manual, practiced navigating it, and considered its governing and ethical expectations.","buttonLabel":"Mark complete & continue"},"sort_order":110},{"section_key":"our_statements","step_key":"our_statements","block_type":"heading","content":{"text":"Our Shared Statements"},"sort_order":10},{"section_key":"our_statements","step_key":"our_statements","block_type":"paragraph","content":{"text":"Open Bible ministers serve with a common biblical foundation. Three parts of the current Open Bible Manual describe the beliefs, positions, and ethical commitments that shape our life together."},"sort_order":20},{"section_key":"our_statements","step_key":"our_statements","block_type":"checklist","content":{"items":["Statement of Faith — the core biblical and Pentecostal doctrines we hold in common","Official Statements — positions adopted to give guidance on significant questions facing the church","Ministerial Covenant of Ethics — commitments about personal integrity, relationships, and ministry conduct"]},"sort_order":30},{"section_key":"our_statements","step_key":"our_statements","block_type":"link","content":{"label":"Read these statements in the current Open Bible Manual","url":"https://www.openbible.org/resources/open-bible-manual"},"sort_order":40},{"section_key":"our_statements","step_key":"our_statements","block_type":"paragraph","content":{"text":"The next lessons guide you through each area. Read the current official text, not just the summaries in this pathway. Your formal affirmations and any needed explanations are recorded in the credentialing application; you do not need to submit them twice."},"sort_order":50},{"section_key":"our_statements","step_key":"our_statements","block_type":"callout","content":{"title":"When you have a question","text":"Please ask your regional credentialing team for clarification before affirming a statement you do not understand."},"sort_order":60},{"section_key":"our_statements","step_key":"our_statements","block_type":"acknowledgement","content":{"text":"I understand which statements I will review and where my formal affirmations take place.","buttonLabel":"Mark complete & continue"},"sort_order":70},{"section_key":"our_statements","step_key":"official_statements","block_type":"heading","content":{"text":"Open Bible Official Statements"},"sort_order":10},{"section_key":"our_statements","step_key":"official_statements","block_type":"paragraph","content":{"text":"The Official Statements address issues that require additional biblical and pastoral guidance beyond the Statement of Faith. They can be revised through Open Bible's established process, so always read the current wording in the manual."},"sort_order":20},{"section_key":"our_statements","step_key":"official_statements","block_type":"link","content":{"label":"Read the current Official Statements","url":"https://www.openbible.org/resources/open-bible-manual"},"sort_order":30},{"section_key":"our_statements","step_key":"official_statements","block_type":"heading","content":{"text":"Four groups to review"},"sort_order":40},{"section_key":"our_statements","step_key":"official_statements","block_type":"paragraph","content":{"text":"Use the headings in the current manual to locate the statements. The groups below are a reading guide, not substitutes for the adopted text."},"sort_order":50},{"section_key":"our_statements","step_key":"official_statements","block_type":"checklist","content":{"items":["Life, creation, and responsible leadership: subjects such as abortion, creation, end-of-life decisions, gambling, and spiritual authority","Truth, unity, and ministry: subjects such as the Trinity, racism, the role of women in ministry, substance misuse, and unity within the body of Christ","Human sexuality: biblical teaching on sexuality, relationships, wholeness, and pastoral care","Marriage and family: marriage, divorce, remarriage, and responsibilities within family life"]},"sort_order":60},{"section_key":"our_statements","step_key":"official_statements","block_type":"heading","content":{"text":"Read with understanding"},"sort_order":70},{"section_key":"our_statements","step_key":"official_statements","block_type":"paragraph","content":{"text":"Consider not only what each statement says but how it should shape the way you lead, teach, and care for people. These topics can be personal and sensitive; take time to read carefully."},"sort_order":80},{"section_key":"our_statements","step_key":"official_statements","block_type":"callout","content":{"title":"Questions or concerns","text":"If a statement raises a question or a point of disagreement, write it down for discussion with your regional credentialing leaders. Your formal agreement, and any required explanation, belongs in the credentialing application."},"sort_order":90},{"section_key":"our_statements","step_key":"official_statements","block_type":"acknowledgement","content":{"text":"I have read the current Official Statements and understand where to raise any questions before making my formal affirmation.","buttonLabel":"Mark complete & continue"},"sort_order":100},{"section_key":"our_statements","step_key":"ministerial_standards","block_type":"heading","content":{"text":"Ministerial Covenant of Ethics"},"sort_order":10},{"section_key":"our_statements","step_key":"ministerial_standards","block_type":"paragraph","content":{"text":"Ministerial integrity is not limited to what we teach publicly. Our calling is reflected in how we care for our families, steward money and influence, protect confidences, and serve people."},"sort_order":20},{"section_key":"our_statements","step_key":"ministerial_standards","block_type":"link","content":{"label":"Read the current Ministerial Covenant of Ethics","url":"https://www.openbible.org/resources/open-bible-manual"},"sort_order":30},{"section_key":"our_statements","step_key":"ministerial_standards","block_type":"heading","content":{"text":"Three areas of responsibility"},"sort_order":40},{"section_key":"our_statements","step_key":"ministerial_standards","block_type":"checklist","content":{"items":["Personal and family life: cultivate spiritual health, honest relationships, appropriate boundaries, learning, and financial integrity","Church relationships and ministry: serve with accountability, faithful teaching, wise counseling, confidentiality, and responsible leadership","Fellow ministers and Open Bible leadership: practice honesty, cooperation, respect, and integrity through changes or transitions in ministry"]},"sort_order":50},{"section_key":"our_statements","step_key":"ministerial_standards","block_type":"callout","content":{"title":"Consider your ministry","text":"Identify one commitment in each area that calls for special attention in your own life and leadership. You do not need to submit a written assignment, but come prepared to discuss expectations at your credentialing interview."},"sort_order":60},{"section_key":"our_statements","step_key":"ministerial_standards","block_type":"paragraph","content":{"text":"Read and understand the full covenant before affirming it in your ministerial application. If a concern arises, ask for clarification rather than making an uninformed commitment."},"sort_order":70},{"section_key":"our_statements","step_key":"ministerial_standards","block_type":"acknowledgement","content":{"text":"I have read the Covenant of Ethics and understand that it sets expectations for my conduct as an Open Bible minister.","buttonLabel":"Mark complete & continue"},"sort_order":80},{"section_key":"credential_application","step_key":"before_application","block_type":"heading","content":{"text":"Before You Begin Your Application"},"sort_order":10},{"section_key":"credential_application","step_key":"before_application","block_type":"paragraph","content":{"text":"Your call to ministry is personal. This application helps Open Bible leaders understand your journey, preparation, experience, and willingness to serve in partnership with our churches."},"sort_order":20},{"section_key":"credential_application","step_key":"before_application","block_type":"paragraph","content":{"text":"Work carefully and answer openly. Your application saves automatically as a draft; you may return to it before submitting. After submission, the credentialing team may reopen it if a correction is necessary."},"sort_order":30},{"section_key":"credential_application","step_key":"before_application","block_type":"heading","content":{"text":"Have these ready"},"sort_order":40},{"section_key":"credential_application","step_key":"before_application","block_type":"checklist","content":{"items":["Your contact information and relevant ministry history","Education and ministry-training details","A recent personal photo, ministerial résumé, and transcripts or certificates for the document-upload step","Information about previous credentials, marital history, and any disclosures requested in the form","The names and contact information of people who can provide your required references"]},"sort_order":50},{"section_key":"credential_application","step_key":"before_application","block_type":"paragraph","content":{"text":"Some applicants may also be asked for immigration or legal-status documentation. The upload step will explain what applies to your circumstances."},"sort_order":60},{"section_key":"credential_application","step_key":"before_application","block_type":"callout","content":{"title":"What happens next","text":"Submit the application, follow your region's fee instructions, upload the required documents, and request your references through this platform. You can check what has been received without repeating a manual confirmation in Pathwright."},"sort_order":70},{"section_key":"credential_application","step_key":"before_application","block_type":"acknowledgement","content":{"text":"I understand what information I need and am ready to complete the ministerial application.","buttonLabel":"Mark complete & continue"},"sort_order":80},{"section_key":"doctrine","step_key":"prepare_doctrine","block_type":"heading","content":{"text":"Prepare for the Doctrinal Assessment"},"sort_order":10},{"section_key":"doctrine","step_key":"prepare_doctrine","block_type":"paragraph","content":{"text":"The doctrinal assessment helps Open Bible confirm your understanding of biblical teaching and alignment with its Statement of Faith. Review the Statement of Faith carefully before beginning; WE BELIEVE: Core Truths for Christian Living is a doctrinal study resource identified in Open Bible's credentialing guidance; your regional team can clarify required reading for your credential level."},"sort_order":20},{"section_key":"doctrine","step_key":"prepare_doctrine","block_type":"heading","content":{"text":"Before you start"},"sort_order":30},{"section_key":"doctrine","step_key":"prepare_doctrine","block_type":"checklist","content":{"items":["Choose a quiet place where you can complete the assessment without interruptions","Use a computer or tablet with a keyboard and reliable internet, if possible","Allow up to three uninterrupted hours once you start; the timer begins when you select Start assessment","Use only your Bible as a reference and complete your work independently","Expect 21 objective questions and eight essay responses; choose one essay option in each topic and answer in approximately one paragraph","Your answers save automatically. If the time limit expires, the saved work will be submitted for review"]},"sort_order":40},{"section_key":"doctrine","step_key":"prepare_doctrine","block_type":"callout","content":{"title":"Begin only when ready","text":"The assessment becomes available after the required reference process is underway. Reading this preparation page does not start your timer."},"sort_order":50},{"section_key":"doctrine","step_key":"prepare_doctrine","block_type":"acknowledgement","content":{"text":"I understand the assessment format, resources allowed, and time limit.","buttonLabel":"Mark complete & continue"},"sort_order":60},{"section_key":"whats_next","step_key":"approval_process","block_type":"heading","content":{"text":"What Happens Next?"},"sort_order":10},{"section_key":"whats_next","step_key":"approval_process","block_type":"paragraph","content":{"text":"Completing the applicant portion of your pathway is an important milestone. It prepares your credentialing file for review, but a credential is not issued automatically when the online steps are finished."},"sort_order":20},{"section_key":"whats_next","step_key":"approval_process","block_type":"heading","content":{"text":"1. A conversation with credentialing leaders"},"sort_order":30},{"section_key":"whats_next","step_key":"approval_process","block_type":"paragraph","content":{"text":"Your regional team will help arrange the interview when your materials are ready. The conversation is an opportunity to share your calling, talk through your preparation, and ask questions. Come ready to discuss your ministry journey, beliefs, character, and future growth."},"sort_order":40},{"section_key":"whats_next","step_key":"approval_process","block_type":"heading","content":{"text":"2. Regional review and decision"},"sort_order":50},{"section_key":"whats_next","step_key":"approval_process","block_type":"paragraph","content":{"text":"After your interview, regional leaders review the file and make their recommendation or decision. They may request clarification, further preparation, or follow-up."},"sort_order":60},{"section_key":"whats_next","step_key":"approval_process","block_type":"heading","content":{"text":"3. National review"},"sort_order":70},{"section_key":"whats_next","step_key":"approval_process","block_type":"paragraph","content":{"text":"Files approved for the next stage are forwarded for the appropriate National review. Regional approval is not the same as final credential issuance."},"sort_order":80},{"section_key":"whats_next","step_key":"approval_process","block_type":"heading","content":{"text":"4. Credential recognition and ongoing growth"},"sort_order":90},{"section_key":"whats_next","step_key":"approval_process","block_type":"paragraph","content":{"text":"Once final approval is recorded, your regional team will communicate credential issuance and any next steps for mentoring, participation, or annual renewal that apply."},"sort_order":100},{"section_key":"whats_next","step_key":"approval_process","block_type":"callout","content":{"title":"You are not navigating this alone","text":"Questions, recommendations, and opportunities for further growth are normal parts of credentialing. Your regional team will guide you through the remaining decisions and communicate what is needed next."},"sort_order":110},{"section_key":"whats_next","step_key":"approval_process","block_type":"acknowledgement","content":{"text":"I understand that my file continues through interview and approval after I complete the applicant requirements.","buttonLabel":"Mark complete & continue"},"sort_order":120}]$lessoncontent$::jsonb)
       as c(section_key text,step_key text,block_type text,content jsonb,sort_order int)
  join public.pathway_sections ps
    on ps.pathway_version_id=v_draft and ps.section_key=c.section_key
  join public.pathway_steps st
    on st.pathway_section_id=ps.id and st.step_key=c.step_key;

  -- Keep the real orientation videos and their completion history. Add only small
  -- supporting prompts to the cloned lessons, not to a published revision.
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select st.id,c.block_type,c.content,
    case when c.section_key='orientation_who_we_are' and c.step_key='we_believe' then 35 else 15 end
  from jsonb_to_recordset($orientationnotes$[{"section_key":"orientation_how_we_minister","step_key":"mission_venture_plan","block_type":"callout","content":{"title":"Think about your part","text":"Which mission venture captures your heart, and why? Consider a way you or your church could pray, give, or participate. This is a personal reflection; you do not need to submit a written answer."}},{"section_key":"orientation_how_we_minister","step_key":"global_missions","block_type":"callout","content":{"title":"Notice the whole mission","text":"The video shows mission through evangelism, caring for vulnerable people, training indigenous leaders, and planting local churches. Look for how these efforts work together to make disciples."}},{"section_key":"orientation_how_we_minister","step_key":"connections","block_type":"callout","content":{"title":"Connect with today's Open Bible family","text":"People and communication channels mentioned in this historical video may have changed. For current contacts, ministry resources, and updates, use openbible.org or contact your regional team."}},{"section_key":"orientation_who_we_are","step_key":"we_believe","block_type":"callout","content":{"title":"Study resource","text":"WE BELIEVE: Core Truths for Christian Living is identified as a doctrinal study text in Open Bible's national credentialing guidance. Follow your region's reading instructions; the current Statement of Faith remains the official standard."}}]$orientationnotes$::jsonb)
       as c(section_key text,step_key text,block_type text,content jsonb)
  join public.pathway_sections ps
    on ps.pathway_version_id=v_draft and ps.section_key=c.section_key
  join public.pathway_steps st
    on st.pathway_section_id=ps.id and st.step_key=c.step_key
  on conflict(pathway_step_id,sort_order) do update set
    block_type=excluded.block_type,content=excluded.content,archived_at=null,updated_at=now();

  -- The Pathwright Regional reading is replaced by an East-only Uniquely You
  -- requirement. Other regions must not see or be blocked by East-only lessons.
  update public.pathway_steps st
  set requirement_mode='conditional',
      visibility_rule='{"source":"region","field":"code","operator":"equals","value":"east"}'::jsonb,
      updated_at=now()
  from public.pathway_sections ps
  where st.pathway_section_id=ps.id and ps.pathway_version_id=v_draft
    and ((ps.section_key='information_forms' and st.step_key='uniquely_you')
      or (ps.section_key='open_bible_east' and st.step_key='pioneering_new_churches'));

  -- Region-specific copy is shown only to East applicants.
  update public.pathway_step_blocks b
  set content=jsonb_set(b.content,'{text}',
    to_jsonb('The Uniquely You Profiler is required for Open Bible East applicants. It combines a spiritual-gifts profile with DISC personality-temperament results. Complete the online profile and upload the entire report as a PDF; your regional team will verify it.'::text)),
    updated_at=now()
  from public.pathway_steps st join public.pathway_sections ps on ps.id=st.pathway_section_id
  where b.pathway_step_id=st.id and ps.pathway_version_id=v_draft
    and ps.section_key='information_forms' and st.step_key='uniquely_you'
    and b.block_type='paragraph' and b.archived_at is null;

  -- Correct an older imported label that called the WE BELIEVE book optional.
  -- National credentialing guidance identifies the book as a doctrinal study text.
  update public.pathway_step_blocks b
  set content=jsonb_set(b.content,'{text}',
    to_jsonb('WE BELIEVE: Core Truths for Christian Living explains the foundational doctrines reflected in Open Bible’s Statement of Faith. National credentialing guidance identifies it as a doctrinal study text. Your regional team can clarify the reading expected at your credential level.'::text)),
    updated_at=now()
  from public.pathway_steps st join public.pathway_sections ps on ps.id=st.pathway_section_id
  where b.pathway_step_id=st.id and ps.pathway_version_id=v_draft
    and ps.section_key='orientation_who_we_are' and st.step_key='we_believe'
    and b.block_type='paragraph' and b.archived_at is null
    and b.content->>'text' ilike '%optional%';

  -- The private quiz bank is version-scoped. Copy the entire complete nine-lesson
  -- bank into the new draft so publishing rev3 cannot make quizzes disappear.
  select count(*) into v_source_count from app_private.pathway_lesson_quizzes
  where pathway_version_id=v_published;
  if v_source_count<>9 then
    raise exception 'Full nine-lesson orientation quiz bank is required before creating the reviewed correction (have %)',v_source_count;
  end if;

  insert into app_private.pathway_lesson_quizzes
    (pathway_version_id,section_key,step_key,questions)
  select v_draft,q.section_key,q.step_key,q.questions
  from app_private.pathway_lesson_quizzes q
  where q.pathway_version_id=v_published
  on conflict(pathway_version_id,section_key,step_key)
    do update set questions=excluded.questions,updated_at=now();

  select count(*) into v_draft_count from app_private.pathway_lesson_quizzes
  where pathway_version_id=v_draft;
  if v_draft_count<>9 then raise exception 'Incomplete revision 3 quiz coverage'; end if;

  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(v_draft,null,'pathwright_content_review',
    jsonb_build_object('source','108 screenshots covering 31 Pathwright steps',
      'changedLessonCount',8,'regionalRule','East-only Uniquely You and Church Multiplication',
      'quizLessonCount',v_draft_count,'publication','draft only'));
end;
$polish$;
