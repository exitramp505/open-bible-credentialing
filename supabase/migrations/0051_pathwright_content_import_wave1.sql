-- Pathwright content migration wave 1.
-- Creates a correction draft for Pathway 2026.1 and loads the first native learning content
-- from the Pathwright screenshots supplied on 2026-09-23. This migration deliberately does
-- not publish the correction draft.

do $$
declare
  v_source uuid;
  v_draft uuid;
  v_revision int;
begin
  select id into v_draft
  from public.pathway_versions
  where version_label='2026.1'
    and status='draft'
    and draft_kind='correction'
  order by revision_number desc
  limit 1;

  if v_draft is null then
    select id into v_source
    from public.pathway_versions
    where version_label='2026.1'
      and status='published'
    order by revision_number desc
    limit 1;

    if v_source is null then
      raise exception 'Published Pathway 2026.1 not found';
    end if;

    select coalesce(max(revision_number),0)+1 into v_revision
    from public.pathway_versions
    where version_label='2026.1'
      and pathway_id=(select pathway_id from public.pathway_versions where id=v_source);

    v_draft:=app_private.clone_pathway_version(
      v_source,
      '2026.1',
      v_revision,
      'correction',
      'Pathwright content migration wave 1 from screenshots supplied September 23, 2026.',
      null
    );
  end if;

  -- Clear these draft-only content targets if this migration is intentionally replayed.
  delete from public.pathway_step_blocks b
  using public.pathway_steps st, public.pathway_sections ps
  where b.pathway_step_id=st.id
    and st.pathway_section_id=ps.id
    and ps.pathway_version_id=v_draft
    and (
      (ps.section_key='pathway_to_credentials' and st.step_key in ('introduction','credential_levels'))
      or
      (ps.section_key='our_statements' and st.step_key in ('open_bible_manual','our_statements','statement_of_faith'))
    );

  -- Introduction to Pathway to Credentials.
  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and ps.section_key='pathway_to_credentials'
      and st.step_key='introduction'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','Welcome'),10),
    ('paragraph',jsonb_build_object('text','You are on the next step of a journey that God has had you on. We do not know all that God has in store for you in this process, but we do want you to know that we are here to be a part of it.'),20),
    ('paragraph',jsonb_build_object('text','Credentials are much more than a piece of paper that hangs on the wall. If the paper were the most important part of this process, it would not amount to anything in comparison to the actual calling God has on your life.'),30),
    ('paragraph',jsonb_build_object('text','Pursuing credentials is like walking in Paul’s footsteps. Paul describes going to the church leadership in Jerusalem to make sure his ministry was in harmony with their teaching. In Galatians 2:9 he describes receiving the right hand of fellowship from James, Cephas, and John.'),40),
    ('paragraph',jsonb_build_object('text','Paul was called by God and recognized by the church. This credentialing process seeks the same goal: is your grace recognized and your message approved?'),50),
    ('paragraph',jsonb_build_object('text','Open Bible Churches is much more than a credentialing agency. We are a network of ministers and churches on a specific mission: to globally make disciples, develop leaders, and multiply churches. Being part of Open Bible means joining a family of believers united around the same mission.'),60),
    ('paragraph',jsonb_build_object('text','We are glad that you want to be a part of our family. This process helps us get to know you, and it will also help you get to know us. We want to discern together whether this is the best fit for where God has you on your journey.'),70),
    ('callout',jsonb_build_object('title','Need help?','text','If you have a question as you work through the pathway, contact your regional credentialing team. We want to be as helpful as possible throughout the process.'),80),
    ('acknowledgement',jsonb_build_object('text','I am ready to begin the Pathway to Credentials.','buttonLabel','Mark complete & continue'),90)
  ) as v(block_type,content,sort_order);

  -- Levels of Credentials.
  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and ps.section_key='pathway_to_credentials'
      and st.step_key='credential_levels'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','Levels of Credentials'),10),
    ('paragraph',jsonb_build_object('text','Below are the primary levels of ministerial credentialing. The Regional Executive Director determines the appropriate starting level. Most applicants begin with a Ministerial Credential.'),20),
    ('heading',jsonb_build_object('text','Ministerial Credential'),30),
    ('paragraph',jsonb_build_object('text','Our entry-level Ministerial Credential is the beginning in achieving competencies that are instrumental to effective, faithful, and fruitful ministerial leadership.'),40),
    ('heading',jsonb_build_object('text','Certified Ministerial Credential'),50),
    ('paragraph',jsonb_build_object('text','A Certified Ministerial Credential is for ministers with fruitful, seasoned experience and faithfully developed ministerial competencies.'),60),
    ('heading',jsonb_build_object('text','Ordination'),70),
    ('paragraph',jsonb_build_object('text','Ordination is the highest classification of ministerial credential in Open Bible Churches. It is conferred in recognition of diligent leadership, tenure of ministerial effectiveness, integrity in relationships, and an exemplary attitude as an Open Bible minister.'),80),
    ('heading',jsonb_build_object('text','Ministerial Credential requirements'),90),
    ('paragraph',jsonb_build_object('text','The entry-level credential develops core competencies through Christian higher education, ministry-school or approved online coursework, experience, and mentorship.'),100),
    ('checklist',jsonb_build_object('items',jsonb_build_array(
      'Bible Knowledge & Interpretation',
      'Spiritual Formation',
      'Theological Alignment',
      'Missional Passion',
      'Open Bible Orientation',
      'Leadership Skills',
      'Communication Skills',
      'Personalized Training / Mentor Track'
    )),110),
    ('heading',jsonb_build_object('text','Certified Ministerial Credential requirements'),120),
    ('paragraph',jsonb_build_object('text','The Certified Ministerial Credential is a leadership-level credential that provides eligibility to serve as a lead pastor or other ministry leader. Additional Bible knowledge, practical ministry, communication, coaching, and personalized training may be required.'),130),
    ('heading',jsonb_build_object('text','Ordination requirements'),140),
    ('paragraph',jsonb_build_object('text','Ordination recognizes demonstrated qualifications and normally follows at least three years of active, fruitful ministry, participation, full cooperation with Open Bible Churches, and continued relational, attitudinal, and leadership integrity.'),150),
    ('heading',jsonb_build_object('text','Yearly Credential Renewals'),160),
    ('paragraph',jsonb_build_object('text','Credentialed ministers renew their credentials annually. Renewal provides an opportunity to report fruitfulness in ministry and personal growth. Entry-level Ministerial Credentials are also reviewed for potential growth and advancement.'),170),
    ('callout',jsonb_build_object('title','Course-link review before publication','text','Legacy Pathwright course links are being verified against the current Open Bible education options before this corrected revision is published.'),180),
    ('acknowledgement',jsonb_build_object('text','I understand that credential levels have different competency and experience requirements.','buttonLabel','Mark complete & continue'),190)
  ) as v(block_type,content,sort_order);

  -- Open Bible Manual.
  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and ps.section_key='our_statements'
      and st.step_key='open_bible_manual'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','Learning the Open Bible Manual'),10),
    ('paragraph',jsonb_build_object('text','Families have “rules of the road”: guiding principles that reflect their values. Too many rules can be burdensome, while too few can lead to disconnection. Healthy families focus on what is most important without overemphasizing minor matters.'),20),
    ('paragraph',jsonb_build_object('text','The Open Bible family of churches and ministers aims to be healthy in this regard. We believe in balancing affiliation and freedom, providing accountability without undue control. The Open Bible Manual outlines our principles, beliefs, bylaws, policies, procedures, ministries, leadership covenants, and positions on current issues.'),30),
    ('paragraph',jsonb_build_object('text','Our mission is to globally make disciples, develop leaders, and multiply churches. The Open Bible Manual provides the framework for fulfilling this mission and for understanding the spiritual, legal, and relational boundaries of our association.'),40),
    ('paragraph',jsonb_build_object('text','The exercises in this section are designed to help you navigate and understand the Open Bible Manual. They will not cover the whole manual, but they will help you learn where important material is located.'),50),
    ('heading',jsonb_build_object('text','Accessing the Manual'),60),
    ('link',jsonb_build_object('url','https://www.openbible.org/resources/open-bible-manual','label','Open the current Open Bible Manual'),70),
    ('heading',jsonb_build_object('text','Page numbers'),80),
    ('paragraph',jsonb_build_object('text','The manual does not use ordinary sequential page numbers. It uses a double-numbering system: the first number represents the category and the second number identifies the page within that category. For example, the Statement of Faith begins in category 2, with pages such as 2.1, 2.2, and 2.3.'),90),
    ('callout',jsonb_build_object('title','Exercise 1','text','Open the current manual, find the Statement of Faith, and locate the statement titled “Heaven.” Note the corresponding page number. This exercise is for navigation practice; no answer needs to be submitted here.'),100),
    ('acknowledgement',jsonb_build_object('text','I located the Open Bible Manual and practiced using its table of contents and page-number system.','buttonLabel','Mark complete & continue'),110)
  ) as v(block_type,content,sort_order);

  -- Our Statements overview.
  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and ps.section_key='our_statements'
      and st.step_key='our_statements'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','Our Statements'),10),
    ('paragraph',jsonb_build_object('text','The Bible is the Word of God and our standard of truth. Faithful believers can still disagree on some matters of interpretation, so Open Bible identifies biblically essential beliefs and ethical commitments on which its ministers agree.'),20),
    ('paragraph',jsonb_build_object('text','In the sections ahead, you will review the essential statements that every Open Bible minister is expected to understand and affirm. These documents are available in the current Open Bible Manual.'),30),
    ('heading',jsonb_build_object('text','How to find these statements'),40),
    ('paragraph',jsonb_build_object('text','Use the Open Bible Manual and its table of contents to locate the Statement of Faith, Ministerial Covenant of Ethics, and Official Statements.'),50),
    ('link',jsonb_build_object('url','https://www.openbible.org/resources/open-bible-manual','label','Open the current Open Bible Manual'),60),
    ('heading',jsonb_build_object('text','Statement of Faith'),70),
    ('paragraph',jsonb_build_object('text','These are the concise statements of doctrine that Open Bible holds to be true. They express the association’s shared biblical and Pentecostal convictions.'),80),
    ('heading',jsonb_build_object('text','Ministerial Covenant of Ethics'),90),
    ('paragraph',jsonb_build_object('text','The covenant of ethics defines and protects personal life, family, ministry, and relationships for Open Bible ministers. It is rooted in biblical principles and establishes expectations for ministerial conduct.'),100),
    ('heading',jsonb_build_object('text','Official Statements'),110),
    ('paragraph',jsonb_build_object('text','Official Statements are position papers adopted by Open Bible Churches on issues that call for biblical clarity beyond the Bylaws, Statement of Faith, and Covenant of Ethics.'),120),
    ('heading',jsonb_build_object('text','Affirmation of the Statements'),130),
    ('paragraph',jsonb_build_object('text','Your formal subscription to the Statements of Faith, Ministerial Covenant of Ethics, and Official Statements is recorded in the ministerial application. If you have questions or concerns while reviewing them, contact your regional credentialing team before submitting the application.'),140),
    ('acknowledgement',jsonb_build_object('text','I understand the three statement areas I am expected to review before completing the formal application affirmations.','buttonLabel','Mark complete & continue'),150)
  ) as v(block_type,content,sort_order);

  -- Statement of Faith reading step.
  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and ps.section_key='our_statements'
      and st.step_key='statement_of_faith'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','Statement of Faith'),10),
    ('paragraph',jsonb_build_object('text','Carefully read the current Open Bible Churches Statement of Faith. This is an opportunity to identify questions before you complete the formal ministerial application.'),20),
    ('link',jsonb_build_object('url','https://www.openbible.org/resources/open-bible-manual','label','Read the current Statement of Faith in the Open Bible Manual'),30),
    ('heading',jsonb_build_object('text','Statement topics'),40),
    ('checklist',jsonb_build_object('items',jsonb_build_array(
      'The Bible',
      'God',
      'The Fall of Mankind',
      'The Plan of Redemption',
      'Salvation',
      'Water Baptism',
      'Communion',
      'Baptism in the Holy Spirit',
      'Spirit-Filled Life',
      'Divine Healing',
      'Second Coming of Christ',
      'Church Relationship',
      'Civil Government',
      'Final Judgment & Hell',
      'Heaven',
      'Evangelism & Missions'
    )),50),
    ('callout',jsonb_build_object('title','Formal affirmation happens in the application','text','The ministerial application is the source of truth for your formal subscription to Open Bible’s Statements of Faith and for any required explanations. This learning step prepares you to answer those application questions thoughtfully.'),60),
    ('acknowledgement',jsonb_build_object('text','I have reviewed the current Statement of Faith and am ready to continue.','buttonLabel','Mark complete & continue'),70)
  ) as v(block_type,content,sort_order);

  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(
    v_draft,
    null,
    'pathwright_content_imported',
    jsonb_build_object(
      'wave',1,
      'source','Pathway Acquire.zip screenshots supplied 2026-09-23',
      'stepsImported',jsonb_build_array(
        'pathway_to_credentials/introduction',
        'pathway_to_credentials/credential_levels',
        'our_statements/open_bible_manual',
        'our_statements/our_statements',
        'our_statements/statement_of_faith'
      )
    )
  );
end;
$$;
