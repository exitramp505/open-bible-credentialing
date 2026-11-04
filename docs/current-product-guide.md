# Open Bible Credentialing Platform — Current Product Guide

**Status:** Current source of truth for product direction  
**Last updated:** 2026-09-24  
**Product owner for East implementation:** George Williams

This document exists so a developer, AI coding assistant, or future maintainer can understand not only how the application is built, but why it is built this way.

If an older architecture proposal conflicts with this document, this document reflects the later product decision. Database migrations and regression tests remain the implementation source of truth.

## Product purpose

The product is one Open Bible Credentialing Platform, not five copied regional apps and not an extension of CMC Pathway.

Open Bible East is the first implementation and proving ground. The platform must support National plus Open Bible East, Central, Pacific, Mountain Plains, and Southeast.

The hierarchy is:

**Open Bible Churches → Region → District → Person → Credentialing lifecycle**

The person is the center of the system. Forms, uploads, references, assessments, waivers, interviews, votes, packets, credentials, renewals, and notes attach to that person and their credentialing application.

## Product philosophy

### 1. Make a complicated process feel calm

The process itself is complex. The interface should not reproduce that complexity as a maze of dashboards and management tabs.

Preferred UX:

- Applicants list stays simple.
- Each applicant card shows simple identity, current status, a labeled five-stage pathway, action ownership, and one clear **Do next** action.
- Opening a card opens that person's dedicated credentialing file.
- The dedicated file shows the entire journey in order.
- Detail and controls expand inside the relevant task.
- Settings are consolidated under one Settings destination.
- Do not create a new top-level management tab for every workflow.

### 2. Show the entire credentialing journey, not only staff work

The staff applicant file should include tasks owned by the Applicant, Regional credentialing staff, District Director, Regional Executive Director, Doctrine reviewer, Interview leader / committee, Regional Board, National Credentialing Committee Admin, National Credentialing Committee, and system / credential administration.

Applicant-owned tasks must remain visible even when staff does not need to act on them. Conditional tasks such as D&R and SIT remain visible and may show **Not required**.

### 3. Separate workflow state from requirement completion

The top-level application state answers: Where is this person in the lifecycle and who owns the next action?

Individual requirements answer: What work has or has not been completed?

Do not collapse these concepts into one status field.

### 4. One clear next action, full context behind it

A user should not have to scan dozens of alerts. Applicant cards and applicant files may show one prominent **Do next** indicator. The complete ordered task list remains available underneath it.

### 5. Preserve human judgment

Credentialing includes doctrine, interviews, exception review, D&R review, and Board/National action. Software can organize, calculate, surface, and document. It must not silently replace the human decision-maker.

Doctrine scoring priorities established for the East workflow:

1. doctrinal alignment
2. clear articulation
3. completion

### 6. Privacy is structural, not cosmetic

Sensitive material must not merely be hidden in the UI. Examples include raw background reports, D&R sensitive payloads, immigration/legal-status documents, tax/identity numbers, and confidential references.

Use private schemas, restricted storage, scoped RPCs/server functions, short-lived links, and least-privilege access.

### 7. National and regional authority are different

Regional staff administer applicants inside their Region.

Master Administrator is a system-wide administration role.

**National Credentialing Committee Admin** is a distinct operational National role. It is not a Master Administrator. It receives files only after Regional Board action, works the National credentialing stage, and does not receive regional settings or user-administration authority.

## Current staff navigation

Keep the primary staff navigation small:

- Start
- Applicants
- Settings
- Sign out

Settings contains My profile, Regional information, Background checks, User access, and Master-Administrator-only Organization / Pathway Builder sections.

Master Administrator user access is organized as National, East, Central, Pacific, Mountain Plains, and Southeast.

Do not return to a flat global people table unless there is a compelling operational reason.

## Applicant list and file

### Applicant card

Each applicant card should keep identity intentionally simple: applicant name, Region, and District once assigned. Do not surface internal display IDs, email addresses, or credential type in the list-level identity line; those details belong inside the dedicated applicant file.

The card should also show current workflow status, the labeled five-stage pathway, who currently owns the next move, and one **Do next** indicator. When the next action belongs to Open Bible staff, show an explicit **Waiting on us** indicator that does not rely on color alone.

Opening the card navigates to the dedicated applicant file.

On the applicant file, **Do next** is an expandable action panel rather than a passive jump link. The first interaction reveals short context and a clear action button; that button opens the exact task that needs attention. When staff owns the next move, the file and the exact task should both carry a restrained but unmistakable **Waiting on us / action required** treatment.

Submitted forms displayed inside a task should look like submitted form responses, not ordinary webpage prose. Use a distinct form-response container and clear field/value treatment without adding unnecessary explanatory copy.

Completed phases and completed tasks should read unmistakably as finished through the existing green completion language. Do not use the gold attention treatment for neutral states such as **Not requested** or **Not started**.

### Five staff-facing phases

The current applicant file is intentionally organized into five subtle phases:

1. **Entry & approval**
2. **Applicant requirements**
3. **Interview readiness**
4. **Regional decision**
5. **National & completion**

These are staff-facing organizational phases. In list and file views, show them as a labeled five-stage pathway with completed, current, and upcoming states rather than an unlabeled completion bar. They do not replace individual requirement statuses or Pathwright-style applicant content sections.

### Applicant-side Pathwright reference

The legacy Pathwright pathway is a valuable migration reference. Screenshots supplied by the product owner establish this current applicant-side order after approval:

#### Pathway to Credentials
- Introduction to Pathway to Credentials
- Levels of Credentials

#### Our Statements
- Open Bible Manual
- Our Statements
- Statement of Faith
- Official Statements
- Ministerial Standards

#### Credential Application
- Before you begin
- Credential Application
- Application Fee
- Upload Documents

#### References
- Submit your three references
- Confirm References

#### New Ministers Orientation — Who We Are
- New Minister Orientation
- Mission, Vision & Values Orientation
- Heritage & Horizons Orientation
- We Believe Orientation

#### New Ministers Orientation — How We Function
- Governance Orientation
- Partnership 1 Orientation
- Partnership 2 Orientation

#### New Ministers Orientation — How We Minister
- Mission Venture Plan Orientation
- Global Missions Orientation
- Connections Orientation

#### Doctrine
- Prepare for the Assessment
- Take the Doctrinal Exam

#### Open Bible East
- Pioneering New Churches

#### Information & Forms
- Take your "Uniquely You Profiler"
- Complete Background Screening
- Life Beneficiary Form
- Secular Income Tithe Waiver Explained

#### What's Next?
- Interview
- Approval Process

Not all legacy content has been migrated yet. Preserve the order first; migrate content one section at a time.

## Current credentialing file sequence

The dedicated staff applicant file models the full path from Getting Acquainted through credential issuance. Keep that sequence explicit and ordered.

Some requirements have native platform status today. Others are still external/manual. Do not mark an external requirement complete unless a real source of truth supports it.

Examples still transitioning from external/manual tracking include some Pathwright learning content, education verification, application fee, Uniquely You, and portions of New Ministers Orientation.


## Admin Pathway Builder

The credentialing pathway is becoming administrator-configurable rather than permanently hard-coded.

The builder lives inside **Settings**, not as a new top-level navigation destination. Master Administrators can manage the national pathway structure.

Core rules:

- the five staff-facing lifecycle phases remain stable administrative structure
- pathway versions contain editable sections and steps inside that lifecycle
- only a **Master Administrator** can create, edit, correct, publish, archive, or delete anything that changes a pathway version
- published versions are frozen by default
- normal requirement/content changes happen in a new draft version copied from an existing published/retired version
- publishing a new version affects new applicants only
- a genuine correction to a published version uses a **revision** under the same version label (for example, Pathway 2026.1 revision 2)
- correction revisions require an internal correction note, preserve the prior published revision in history, and when published update applicants assigned to that same version label to the corrected revision
- corrections are for mistakes such as wrong wording, broken links, or incorrect documents; substantive requirement changes use a new pathway version
- the applicant does not need to see pathway version or revision numbers
- staff applicant cards and files show the assigned pathway version subtly for internal reference; revision detail is primarily an administrator/history concern
- each selected pathway revision has a Master-Administrator-only activity history showing important version events and common builder edits, including who made the change when an authenticated administrator is available
- applicant migration between different version labels is intentionally deferred while the platform has only development/test applicants
- **Disable** leaves an item in the working builder but inactive
- **Archive** removes an item from the working builder and moves it into an archive area
- **Delete** is only available from the archive and only for editable draft material; historical published revisions remain preserved
- future content/rules/form-building should extend the versioned model rather than bypass it

Initial builder step metadata includes owner, step type, requirement mode, staff lifecycle phase, ordering, enabled state, and room for completion/visibility/configuration rules.

Editable drafts support drag/reorder for sections and for steps within a section. Move up/down controls remain available as an explicit fallback so reordering is not dependent on drag-and-drop alone.

Conditional steps use declarative visibility rules stored with the pathway step. The first rule-builder release intentionally supports one human-readable condition at a time: choose **Getting Acquainted** or **Ministerial application**, select a supported applicant answer, and compare it with a value or whether an answer exists. Applicants only receive a conditional step when its rule matches their own credentialing-file answers. The completion endpoint enforces the same rule so a hidden step cannot be completed by navigating directly to its URL. The runtime supports all/any rule groups internally for later expansion, but the first administrator UI does not expose complex nested logic.

The builder also keeps a Master-Administrator-only **Activity history** for each pathway revision. It records version creation/publication events and ongoing builder changes such as section or step edits, enable/disable actions, reordering, conditional-rule updates, content-block edits, archive/restore/delete actions, and system-assisted content migrations. History entries show the timestamp and responsible administrator when available. The history is informational and auditable; it does not create a second source of truth for the pathway itself.

Before a draft can be published, the builder runs a **Publish readiness** check. Publishing is blocked when an enabled section has no enabled steps, a conditional step has no rule, applicant/shared learning content is empty, a video or external-link lesson has no usable resource, an actionable applicant workflow step has no destination, or an image/video/file/link content block is missing its URL. Blank headings/paragraphs and empty checklists are surfaced as warnings. The publish action is disabled while blockers remain, and the database publish function enforces the same validation so UI bypasses cannot publish an incomplete pathway.

Applicant/shared workflow steps can connect to a controlled built-in applicant destination or an HTTPS external URL. The first built-in destination registry includes Ministerial application, Document uploads, References, Doctrine assessment, and the Secular Income Tithe Waiver. Administrators choose these destinations through normal form controls rather than editing raw route/config JSON. A step may have one action destination, not both a native route and an external URL.

Credential application payment is a region-aware special action. Open Bible uses region-specific public payment pages following the credential-application-payment-{region} pattern. The applicant pathway resolves the URL from the region already assigned to the credentialing file (for example, East resolves to https://www.openbible.org/connect/credentials/credential-application-payment-east). Published Pathway **2026.1 revision 2** uses the current $100 credential application fee and does not mark the requirement complete merely because the payment page was opened.

The Secular Income Tithe Waiver is a special case: every applicant who reaches that workflow completes the native three-question eligibility screening. The pathway step itself is therefore required, not hidden behind a generic pathway condition. The native SIT workflow determines whether the waiver is applicable and can complete the step as **Not applicable** when the applicant does not meet all three eligibility conditions. This keeps the eligibility logic in one source of truth instead of duplicating it in the Pathway Builder.

The first native content-builder block types are: heading, paragraph, image, video, file/download, link/button, callout, checklist, and applicant acknowledgement. Applicant acknowledgements default to a **Mark complete & continue** action; the platform does not need to police whether every second of a video was watched.

For image, video, and file/download blocks, Master Administrators can upload non-sensitive learning assets directly into the dedicated public **pathway-assets** bucket or paste an existing public URL. Write access is restricted to Master Administrators. The bucket is intentionally public-read because its contents are applicant learning resources, never confidential credentialing records. Individual assets are limited to 100 MB and the bucket restricts uploads to approved image, video, audio, PDF, text, Word, and PowerPoint formats.

Video blocks render uploaded MP4/WebM media natively. Recognized YouTube and Vimeo links render as responsive inline embeds in both the Master Administrator preview and applicant experience. Unrecognized video URLs fall back to a normal external link rather than attempting to embed arbitrary third-party pages.

Applicant-side native content uses the pathway version already assigned to the applicant. Populated learning/content steps can appear on the applicant pathway home and open as native pathway pages. Empty placeholder content steps remain hidden until content is actually migrated.

Native content completion is recorded by stable section/step keys rather than a revision-specific step UUID. This preserves completion when a same-label correction revision is published. Manual **Mark complete & continue** is allowed only for learning/content-style steps; forms, uploads, assessments, background checks, interviews, approvals, and other dedicated workflows keep their existing source-of-truth completion rules.

Verified external/manual requirements can still use native pathway pages for instructions and a secure destination without pretending that opening the link completes the requirement. Published Pathway **2026.1 revision 2** routes **Uniquely You** to the verified current Uniquely You online profile and routes the **Life Benefit Plan Beneficiary Form** to the current credentialing Jotform. These assessment/form steps do not show **Mark complete & continue**; the credentialing workflow confirms receipt separately. Sensitive beneficiary identifiers remain in the secure National form and must not be copied into the regional credentialing file.

Pathway version and revision metadata remain internal and are not shown on applicant content pages.

### Pathwright content migration

Legacy Pathwright content is migrated into native pathway blocks in reviewable waves rather than copied blindly into production.

The first migration wave targets:

- Introduction to Pathway to Credentials
- Levels of Credentials
- Open Bible Manual
- Our Statements
- Statement of Faith

The second migration wave adds:

- Official Statements
- Ministerial Covenant of Ethics / ministerial standards
- Before you begin the ministerial application
- Prepare for the Doctrine Assessment

The third migration wave adds:

- Open Bible East — Pioneering New Churches
- What's Next? — Approval Process

### Orientation quiz completion and rollout (November 3, 2026)
The nine enabled New Ministers Orientation lessons in the published Pathway 2026.1 revision 2 are organized as three parts of three videos each. Part 1 (Who We Are) has five questions, including two short ungraded-for-doctrinal-correctness written responses that require a meaningful answer. Part 2 (How We Function) has four automatically graded questions: Governance and Partnership 2 closely match the original Pathwright checks, while Partnership 1 has improved distractors rather than an all-correct checklist. Part 3 (How We Minister) has seven automatically graded questions across MVP (2), Global Missions (3), and Connections (2), preserving original learning objectives and adding useful transcript-based comprehension checks. These are intentionally improved assessments rather than a literal reproduction of Pathwright. All objective answer keys remain in app_private and are checked by the authenticated server-side quiz function. Incorrect answers can be retried without manual reviewer grading. Lesson navigation uses the all-nine-step quiz catalog, but preserves previously completed lessons and allows optional review without progress reset.

Release order: do not apply migrations 0093 and 0094 to production while the deployed applicant frontend still lacks the Part 2 and Part 3 quiz flow. Publish a tested compatible frontend first at a coordinated checkpoint, then apply 0093 and 0094 together promptly and verify with both new and already-completed Test applicant lessons. Netlify production publishing is intentionally manual. Never reset applicant records or reassign pathway versions to roll out these quiz checks.

The full 31-step Pathwright editorial review is recorded in `docs/pathwright-31-step-content-review-2026-11-03.md`; migration `0095_pathwright_content_polish_and_regional_scope.sql` clones an unpublished revision 3 and improves eight core content lessons, adds brief context to four video lessons, carries forward all nine private quiz banks, and scopes Uniquely You plus Open Bible East multiplication to applications assigned to the East region. It must be applied only after quizzes 0093/0094 are active and the compatible frontend is deployed. The published revision 2 and existing applicant progress remain unchanged until a deliberate separate revision 3 publication. For the **Ministerial License**, the `WE BELIEVE` book is **optional**—no purchase or reading requirement. The official Statement of Faith and orientation lesson remain relevant. This was confirmed by Open Bible East leadership on November 3, 2026; do not infer requirements for other credential levels. The credentialing application fee is **$100** (also confirmed on November 3, 2026); a lower amount on the Open Bible East public website is outdated and does not supersede the platform's correct fee.\n\nThe New Ministers Orientation migration uses the verified "New Minister Video Links" document supplied on September 24, 2026. Eight Vimeo lessons are embedded directly: Heritage & Horizons, We Believe, Governance, Partnership 1, Partnership 2, Mission Venture Plan, Global Missions, and Connection. The generic orientation landing step and Mission/Vision/Values step are native content lessons rather than placeholder video steps. Unlisted Vimeo hashes are preserved when building the inline player URL so private/unlisted orientation videos remain playable.

The multiplication lesson should reflect current Open Bible East multiplication language and link to the current East church-planting resource rather than preserve stale Pathwright copy. The approval lesson explains the applicant-visible sequence from interview through Regional decision, National review, and credential issuance while preserving human judgment at each controlled decision stage.

Where the live credentialing platform already has a native workflow, migrated Pathwright content should prepare the applicant for that workflow rather than duplicate it. For example, the ministerial application lesson explains the native autosave/sealed-submission behavior, while the doctrine-preparation lesson mirrors the current assessment rules and points applicants into the existing doctrine assessment.

Content imports go into a **correction draft** of the current version and remain unpublished until the imported material and external links are reviewed. Obsolete Pathwright-specific instructions such as the Pathwright discussion box should be adapted to the current credentialing platform rather than reproduced.

Master Administrators can open an **Applicant view preview** for any selected pathway revision. The preview reuses the same native content renderer as the applicant experience, but completion actions are disabled and the preview is clearly marked as administrator-only. Internal migration/review notes belong in version metadata or the audit history, never in applicant-facing content.

The current Open Bible Manual page is the authoritative external link for the manual and statement material. Formal subscriptions to the Statements of Faith, Ministerial Covenant of Ethics, and Official Statements remain in the ministerial application as the source of truth rather than being duplicated as a second legal/credentialing affirmation in learning content.

Legacy education/course links shown in old Pathwright content must be verified before the correction revision is published. The credential-level lesson should follow current Open Bible East information rather than preserve stale Pathwright requirements. As of the September 23, 2026 migration review, the draft reflects four credential levels: Ministerial License, Certified Ministerial License, Ordination, and Specialized License, with the current East education guidance summarized in the lesson.

The initial seeded version is **2026.1**, based on the documented current credentialing / Pathwright sequence.

**2026.1 revision 2 was published on September 24, 2026** after the Pathwright content migration, verified New Ministers Orientation video links, region-aware credential application payment, and publish-readiness validation reached zero blockers. The original revision 1 is retained in history as retired. Existing development/test applicants assigned to the same 2026.1 version label were moved to revision 2 as part of the correction publish.

### Organization setup is separate from pathway versions

District names and District Director assignments are organizational configuration, not credentialing-pathway content. Changing a district name or staff assignment must not create a new pathway version.

Master Administrators can view district names, see whether an active District Director account/email is assigned, edit the district name, and jump into the existing **User access** section to add or change the associated staff user.

## Interview philosophy

The credential interview is the final regional interview step.

Current committee standard reflected in the system:

- at least two Regional Board members
- at least one Open Bible credentialed minister from the applicant's church/local area
- at least three distinct active committee members
- exactly one interview leader

The committee should review the confidential packet and resource material before the interview, meet approximately 20–30 minutes beforehand, align on concerns, and assign questions.

One designated committee member submits the official interview report.

## Board and National philosophy

Credential action and D&R action are separate official Board actions.

Regional Board action is not the final National decision.

Expected handoff:

**Regional Board action → final regional packet → National handoff → National Credentialing Committee review/vote → National result recorded → applicant sees result → credential issued**

The National Credentialing Committee Admin owns the operational National file after Regional Board approval.

## Authentication and accounts

Credentialing uses dedicated Supabase Auth accounts.

Staff users can manage their own name, sign-in email, and password.

Staff access is role-based and scoped.

Do not create or expose passwords for users. Invitations and recovery should use secure authentication flows.

Applicant credentialing invitations are possession-based secure links tied to one active invitation token and one invited email. After that token, email, expiration, and invited workflow state are validated server-side, the applicant may set their password and enter the pathway immediately. Do not add a second email-confirmation loop after the applicant has already followed the secure credentialing invitation.

Transactional auth email must use custom SMTP / Resend rather than Supabase's development mailer.

## Roles

Current role model includes:

- Master Administrator (national_administrator)
- National Credentialing Committee Admin (national_credentialing_committee_admin)
- Regional Executive Director (red)
- Regional Credentialing Leader (credentialing_manager)
- Regional Administrator
- District Director
- Doctrine Reviewer
- Interview Coordinator
- Advocate

Roles are dated and scoped. Never introduce a generic unscoped admin role.

## Notes

Staff notes are part of the applicant file.

Notes can be general file notes, tied to a credentialing step, or workflow-generated notes preserved from audited decisions.

Do not remove notes from the applicant file when redesigning navigation.

## Packets

Packet types are versioned and immutable once frozen.

The packet framework supports pre-interview, post-interview, and national final packets.

A later build creates a new version rather than mutating a previously frozen packet.

Sensitive material must be excluded unless specifically required and authorized.

## Getting Acquainted intake and invitation usability (October 22, 2026)

- Applicant and pastor phone inputs use the format `(###) ###-####`; the browser formats during entry and the server requires a complete 10-digit US number for mandatory fields. Apply the same shared input to the native ministerial application and regional contact settings.
- In addition to ministry preparation, the Getting Acquainted form asks explicitly about Bible college, INSTE, degrees, certificates, courses, and other ministry education or training (including in-progress studies). Lack of formal education is not itself an error.
- The applicant-facing thank-you page should be warm and plain-language. It confirms receipt, explains the expected district and regional review followed by an emailed invitation, and links to Open Bible's verified `We Believe` book page. Do not expose application IDs, internal RED exception flags, or account-navigation buttons there.
- Staff see the Getting Acquainted responses expanded by default, with contact information first and links for email/phone. They also see ministry education and pastor phone.
- Never preselect the first district as a silent fallback. Split states like Ohio require an explicit district decision until validated geographical routing data is available. Regional credentialing staff make the final assignment.
- RED approval starts applicant invitation delivery. Sending is authenticated: the server verifies staff's active role and region, validates the current unconsumed token, derives the recipient from the database, and sends with a `Reply-To` corresponding to the region's credentialing contact. The button to send another invitation checks email availability before invalidating a prior link and must tell staff explicitly when delivery fails.
- Email delivery depends on Netlify `RESEND_API_KEY` and `RESEND_FROM`, configured server-side with a verified Resend sender domain; without them, approval records may be created but the applicant must not be told an email was sent. Never install keys into Vite/client variables.
- The connected Resend account has verified **credentials.openbibleeast.org** for sending. A recommended East sender is `Open Bible East Credentialing <pathway@credentials.openbibleeast.org>` in `RESEND_FROM`; the applicant-facing `Reply-To` comes from the regional contact record (East: `credentials@openbibleeast.org`). The sender and reply address may be different domains; sender must be verified for sending. Do not add the Resend API key to the existing production deployment until the protected invitation endpoint has been published, because the old endpoint lacked authorization.
- Changes in this section are prepared for review, not a declaration that the deployment has been promoted to production. Keep production publishing manual.

## Regional welcome-email configuration (October 2026)

- Credentialing applicant invitations use **Resend** and are sent when the RED approves an applicant or regional staff sends a new invitation. The HTML email includes a branded header, warm welcome message, server-generated secure account-creation button and 14-day expiration. The text alternative always includes the secure link.
- Regional credentialing staff with authorized scopes can edit subject and body in **Settings → Welcome emails**. The editor previews personalized copy and offers a default reset. Supported placeholders are `{firstName}`, `{regionName}`, `{replyEmail}`. Arbitrary HTML is not accepted; the server escapes editable text. National staff can manage the permitted Regions, but region staff cannot edit another Region.
- The underlying settings live in the `region_email_templates` table, protected by RLS and role-checked SQL functions. Apply migration `0068_region_editable_invitation_emails.sql` **before deploying the new Netlify function**, since it reads that table for every invitation. Existing five Regions use the shared default until staff save a custom message.
- Staff magic-link messages (“Your sign-in link”), password resets and other authentication emails are **Supabase Auth templates**, not Resend applicant invitation templates. They are currently shared across all Regions. Editing a regional welcome template does **not** change these auth messages. To vary Auth emails per Region, use a separately designed and verified Supabase Send Email Auth Hook; do not claim regional customization of the Auth email based on this feature alone.
- Configure/verify a globally recognizable Auth sign-in template in the Supabase dashboard independently. Do not use the applicant welcome email as a replacement for one-time security messages.
- Follow the project's production-deploy safety policy; run the CI build, apply the schema, deploy, and test with test applicants before real mail.

## Deployment rule

Netlify production publishing is intentionally manual.

GitHub merges do **not** imply production publication.

Normal workflow:

1. Build coherent feature chunks.
2. Merge them into main.
3. Apply and verify required Supabase migrations.
4. Let CI validate tests and production build.
5. Accumulate meaningful changes.
6. Publish Netlify deliberately at a checkpoint.

Do not turn automatic production publishing back on without an explicit product-owner decision.

## Source-of-truth hierarchy

When returning to this repository after a context reset, read in this order:

1. README.md
2. docs/current-product-guide.md — current product philosophy and later decisions
3. docs/ui-design-system.md — interface rules
4. docs/architecture.md — original architecture reasoning and background
5. newest files in supabase/migrations/
6. regression tests in tests/
7. current implementation

If documentation and code disagree, investigate before changing behavior. Do not assume the oldest document wins.

## Change discipline

When a meaningful product decision changes:

- update this guide in the same PR when practical
- add/update a regression test when the decision can be expressed in code
- use migrations for database changes
- avoid undocumented permission expansion
- do not invent credentialing policy to fill an information gap

The goal is that the repository itself can recover the product context even when the person or AI working on it has limited conversational memory.
