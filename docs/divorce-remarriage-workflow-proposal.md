# Divorce & Remarriage Workflow Proposal

Status: Proposed implementation design

Source process: Jotform `1.1 Divorce and Remarriage` (`221356332722045`)

## 1. Purpose

The current Divorce & Remarriage form combines several different jobs into one long document: applicant identification, interview preparation, interview notes, multiple marriage history reports, interviewer certification, RED oversight, board action, and later vote recording.

The new credentialing system should separate those jobs while preserving the underlying ministry and governance process.

The core design principle is:

> Divorce & Remarriage is a parallel case and dependency attached to a credential application, not merely another applicant form.

The case begins early in credentialing when a prior divorce is detected. The interview and RED review should happen early. The case may then remain in a board-ready state while the applicant completes the rest of credentialing. At the regional board meeting, the Divorce & Remarriage action is recorded separately and immediately before the credential action.

This design intentionally leaves the exact national policy categories for scriptural grounds configurable. The workflow should not need to be rebuilt when those labels or rules are clarified later.

---

## 2. Trigger Conditions

A Divorce & Remarriage case is created automatically when any of the following becomes true:

1. The applicant reports a previous marriage/divorce on Getting Acquainted.
2. The applicant reports a previous marriage/divorce on the Ministerial Credentials Application.
3. The applicant reports that the current spouse has a previous marriage/divorce.
4. Credentialing staff or the RED manually identifies that a D&R case is required.

The existing Getting Acquainted backend already creates a `previous_marriage` exception case when prior marriage is reported. That existing exception should become the starting point for the new D&R workflow rather than creating a parallel detection system.

### Subject model

A D&R case belongs to one subject:

- applicant, or
- spouse.

If both applicant and spouse require review, create two separate D&R cases tied to the same credential application.

A single case may contain multiple prior marriages/divorces for the same subject. Do not create one case per divorce.

---

## 3. Relationship to Main Credentialing Workflow

The D&R workflow runs in parallel with the main credential pathway.

A D&R case should **not** prevent the applicant from completing:

- Ministerial Credentials Application
- Uploads
- References
- Doctrinal Assessment
- Background Check
- Orientation/training requirements
- Staff review
- Credential interview preparation

However, an unresolved D&R dependency **does** prevent the credential application from being finalized by the regional board.

Recommended behavior:

- Main pathway continues normally.
- Applicant record displays a visible dependency badge: `Divorce & Remarriage Review Required`.
- Once the interview and RED review are complete, status changes to `D&R Board Ready`.
- The credential application can advance toward the regional board while the D&R case waits.
- At the regional board meeting, D&R action is recorded before credential action.
- Credential action cannot be finalized until the required D&R action has passed or the dependency has otherwise been resolved according to policy.

---

## 4. D&R Case Status Model

Create a dedicated status model rather than overloading the primary credential application state.

Recommended statuses:

1. `required`
   - D&R trigger detected.
   - Case created.
   - No interviewer assigned yet.

2. `awaiting_assignment`
   - RED owns the case but has not confirmed whether the RED or a delegate will conduct the interview.

3. `interview_assigned`
   - Interviewer selected.
   - Interview has not yet started.

4. `interview_in_progress`
   - Interview record has been opened and autosaved.

5. `awaiting_red_review`
   - Interviewer marked the interview complete.
   - RED must review the case.

6. `clarification_requested`
   - RED returned the case to the interviewer for more information.

7. `board_ready`
   - Interview complete.
   - RED review complete.
   - RED recommendation/determination recorded.
   - Case is ready for regional board action.

8. `board_scheduled`
   - Case has been placed on a regional board meeting agenda.

9. `regional_action_complete`
   - Regional board D&R action recorded.

10. `additional_action_required`
    - Placeholder for future National/Admin Committee requirements once policy rules are finalized.

11. `resolved_approved`
    - Required D&R approvals complete.

12. `resolved_not_approved`
    - Required D&R approval was not obtained.

13. `cancelled`
    - Case was created in error or later determined not to be required.

The system should preserve status history in audit events.

---

## 5. Ownership and Delegation

### Default owner

The RED of the applicant's assigned region owns the D&R case.

The system should automatically surface new cases in the RED's D&R queue.

### RED conducts interview

The RED may choose `I will conduct this interview`.

The RED then becomes both:

- case owner, and
- assigned interviewer.

### RED delegates interview

The RED may choose `Assign interviewer` and select another authorized person.

Recommended eligible assignees:

- another regional leader,
- district director,
- credentialing staff member,
- another specifically authorized minister/person in the region.

Do not assume every authenticated user may conduct D&R interviews.

### Delegation rule

Delegating the interview does **not** transfer RED oversight responsibility.

The delegated interviewer may:

- view the D&R case information necessary for the interview,
- enter/edit interview notes,
- add marriage circumstance reports,
- upload interview-specific supporting documents if authorized,
- mark the interview complete.

The delegated interviewer may **not**:

- finalize the RED recommendation,
- mark the case board-ready,
- record the board's action unless separately authorized,
- change the applicant's regional assignment.

When the interviewer completes the interview, the case automatically returns to the RED as `awaiting_red_review`.

---

## 6. Interview Design

Replace Jotform 1.1 with a purpose-built interview workspace.

### A. Case header — automatically populated

Do not ask the interviewer to re-enter information already known by the system.

Display:

- applicant name
- application ID
- region
- district
- credential type
- subject being reviewed: applicant or spouse
- current spouse name, if applicable
- assigned RED
- assigned interviewer
- interview status
- interview date/time

### B. Current marriage context

Capture only if applicable:

- current spouse name
- date of current marriage
- currently living with spouse: yes/no
- relevant notes

### C. Previous marriage records

Use a repeatable `Previous Marriage` object instead of six prebuilt sections.

For each prior marriage capture:

- former spouse name
- date married
- date marriage ended
- how marriage ended
- who initiated the legal termination, if needed by policy
- whether counseling/reconciliation help was sought
- circumstances narrative
- supporting facts/documents
- policy/scriptural basis selection
- interviewer explanation of why the selected basis applies

Buttons:

- `Add previous marriage`
- `Remove previous marriage` (with confirmation and audit event)

No artificial six-marriage limit should be required unless policy later establishes one.

### D. Policy/scriptural basis

For v1, preserve a configurable selection field without hard-coding permanent policy categories.

Recommended data structure:

- `basis_code`
- `basis_label`
- `policy_version`
- `interviewer_explanation`

The selectable list should come from configuration rather than application code.

Until National policy is clarified, seed the categories currently used operationally or provide a temporary `Other / requires RED review` option.

### E. Interview summary

Capture:

- interviewer summary
- unresolved questions
- documents still needed
- recommendation to RED
- interview completed date

### F. Autosave

Like the Ministerial Credentials Application, the D&R interview must autosave continuously.

No manual Save button should be required.

Show a small status indicator:

- `Saving...`
- `Saved just now`
- `Unable to save — retrying`

### G. Interview completion

Button: `Complete interview and send to RED`

Before completion, validate only genuinely required interview fields.

Once completed:

- interviewer editing becomes locked by default,
- status becomes `awaiting_red_review`,
- RED is notified,
- RED may reopen/request clarification.

---

## 7. RED Review

The RED review should be its own screen/section, separate from the interviewer record.

The RED sees:

- complete interview record
- all prior marriage records
- sensitive supporting documents
- interviewer recommendation
- unresolved issues

RED actions:

1. `Request clarification`
   - requires a note
   - returns case to assigned interviewer
   - status: `clarification_requested`

2. `Change interviewer`
   - preserves prior work and assignment history

3. `Record RED review`
   - RED determination/recommendation
   - policy basis confirmation/adjustment
   - RED notes
   - date reviewed

4. `Mark board ready`
   - available only after RED review is complete

The RED review must distinguish clearly between:

- `Interview conducted by`
- `Reviewed by RED`

This avoids the ambiguity in Jotform 1.1 where RED certification and interviewer identity are mixed together.

---

## 8. Applicant Visibility

D&R information is sensitive.

Applicants should not see internal interviewer notes, RED analysis, or board deliberation details.

Recommended applicant-facing visibility:

- `Divorce & Remarriage Review required`
- `Interview needs to be scheduled`
- `Interview scheduled`
- `Interview completed`
- `Regional review in progress`
- `Regional board action pending`
- final outcome only when staff policy allows disclosure

If the applicant must provide documents or clarification, surface a specific applicant task without exposing internal notes.

---

## 9. Board Action Design

The current Jotform Action Page should become a separate `Board Action` record.

### Board meeting relationship

A future regional board meeting object should support multiple agenda actions for the same applicant.

For an applicant with a D&R dependency, the expected sequence is:

1. Divorce & Remarriage Action
2. Credential Action

These should appear adjacent/back-to-back in the meeting interface, but they must remain independent records.

### Divorce & Remarriage board action fields

Capture:

- application
- D&R case
- region
- board meeting date
- board/body name
- number of eligible voting members
- number present
- yes votes
- no votes
- abstentions, if policy requires tracking
- required threshold rule
- calculated result
- manually confirmed result
- person recording the action
- timestamp
- optional board note/minute reference

### Credential action gate

If the D&R action is required and has not passed/resolved, the credential action should not be finalizable.

The system may still allow staff to prepare the credential action card, but the `Finalize credential vote` action must be disabled until the D&R dependency is satisfied.

Suggested message:

> Divorce & Remarriage action must be resolved before this credential action can be finalized.

### Back-to-back board UX

At a board meeting, once D&R voting is recorded:

- display result immediately,
- if approved, button: `Continue to credential action`,
- if not approved, credential action is held/disabled according to policy.

Do not merge the two votes into one result.

---

## 10. Future National / Administrative Committee Rules

Do not block implementation on final national-policy clarification.

Instead, model approval requirements as configurable rules.

Recommended future rule structure:

- credential type
- D&R case type
- regional approval threshold
- administrative committee approval required: yes/no/conditional
- national approval required: yes/no/conditional
- national threshold
- effective date
- policy version

The workflow can initially support only the regional action while keeping the schema ready for later downstream approvals.

---

## 11. Proposed Data Model

The existing generic `exception_cases` row should remain the trigger/reference, but D&R needs dedicated normalized records for operational workflow.

### `divorce_remarriage_cases`

Suggested fields:

- `id`
- `application_id`
- `person_id`
- `exception_case_id`
- `subject_type` (`applicant`, `spouse`)
- `subject_name`
- `region_id`
- `status`
- `owner_red_user_id`
- `assigned_interviewer_user_id`
- `interview_scheduled_at`
- `interview_started_at`
- `interview_completed_at`
- `red_reviewed_at`
- `board_ready_at`
- `resolved_at`
- `created_at`
- `updated_at`

### `divorce_remarriage_marriages`

One row per prior marriage:

- `id`
- `case_id`
- `sequence_number`
- `former_spouse_name`
- `married_at`
- `ended_at`
- `ended_by`
- `counseling_sought`
- `circumstances`
- `basis_code`
- `basis_label_snapshot`
- `policy_version`
- `basis_explanation`
- `created_at`
- `updated_at`

### `divorce_remarriage_reviews`

RED oversight record:

- `id`
- `case_id`
- `red_user_id`
- `recommendation`
- `determination_code`
- `determination_label_snapshot`
- `policy_version`
- `notes`
- `reviewed_at`
- `created_at`

Keep review history rather than overwriting prior RED review records.

### `board_meetings`

Suggested future common object:

- `id`
- `region_id`
- `meeting_date`
- `meeting_type`
- `status`
- `created_by`
- `created_at`

### `board_actions`

Generic enough to support D&R and credential actions:

- `id`
- `board_meeting_id`
- `application_id`
- `action_type` (`divorce_remarriage`, `credential`, future types)
- `related_case_id`
- `sequence_number`
- `eligible_voters`
- `members_present`
- `yes_votes`
- `no_votes`
- `abstentions`
- `threshold_rule`
- `result`
- `recorded_by`
- `recorded_at`
- `notes`

### `review_assignments`

Extend existing assignment kinds with:

- `divorce_remarriage_interview`
- `divorce_remarriage_red_review`
- `divorce_remarriage_board_action`

Use assignments for work queues, due dates, delegation, and notifications.

---

## 12. Security / Access Model

D&R data should be treated as restricted credentialing information.

### Applicant

May see status and applicant-facing tasks only.

No access to:

- internal case narratives
- interviewer notes
- RED review notes
- board vote details unless intentionally released
- restricted supporting documents

### Assigned interviewer

May read/write the assigned D&R interview record and required supporting material.

Access ends or becomes read-only when assignment is completed/cancelled, subject to audit/history needs.

### RED

Full D&R access within the RED's region.

May:

- assign/reassign interviewer
- review case
- request clarification
- mark board ready
- view regional board action

### Credentialing Manager / Regional Administrator

Full operational access in their region, except any policy-specific restriction later imposed.

### National Administrator

Cross-region access where organizational policy permits.

### Doctrinal Reviewer

No access merely because the user is a doctrinal reviewer.

### District Director

No automatic access to the full D&R file unless explicitly required by policy/assignment.

### Storage

D&R supporting documents should use the restricted/private storage path rather than the normal applicant-upload area when they contain sensitive divorce/interview information.

Never expose restricted files through permanent public URLs.

---

## 13. Audit Requirements

Audit events should be written for at least:

- D&R case auto-created
- case manually created
- interviewer assigned
- interviewer reassigned
- interview started
- interview completed
- RED clarification requested
- interview reopened
- RED review recorded
- case marked board ready
- board meeting assigned
- D&R board action recorded
- vote corrected/amended
- case approved/resolved
- case not approved
- case cancelled
- restricted document uploaded/deleted

Vote corrections should never silently overwrite history.

If a vote is corrected, retain the prior action/version and record who changed it and why.

---

## 14. Notifications

### RED

Notify when:

- new D&R case is created
- delegated interviewer completes interview
- clarification response is completed
- case is approaching due date
- case remains incomplete near planned board date

### Assigned interviewer

Notify when:

- assignment is made
- due date approaches
- RED requests clarification
- assignment is cancelled/reassigned

### Credentialing staff

Notify when:

- case becomes board-ready
- D&R dependency is blocking a credential board action
- board action is completed

### Applicant

Notify only for applicant-facing actions such as:

- interview scheduling/request
- requested documents
- requested clarification
- permitted final outcome communications

Do not email sensitive internal interview content.

---

## 15. Dashboard / UX

### Applicant file dependency card

Example:

**Divorce & Remarriage**  
Required  
Interview assigned to: Jane Smith  
Status: Awaiting interview  
Owner: Regional Executive Director

Later:

**Divorce & Remarriage**  
Board Ready  
Interview completed: Sept. 28  
RED review completed: Sept. 30

### RED queue

Dedicated filter/queue:

- Needs assignment
- Interview scheduled
- Interview in progress
- Needs RED review
- Clarification outstanding
- Board ready
- Awaiting board action

### Credentialing manager view

Show D&R dependency in pipeline without exposing full sensitive details in list views.

Example column:

`D&R: Board Ready`

Clicking opens restricted case if user has permission.

### Board meeting view

For an applicant requiring D&R:

1. D&R action card
2. Credential action card

The second card becomes actionable only after the first is resolved appropriately.

---

## 16. Edge Cases

### Both applicant and spouse have divorce history

Create two independent cases.

Both required cases must satisfy dependency rules before credential finalization.

### Multiple divorces for one subject

One case, multiple marriage records.

### Divorce discovered after pathway begins

Create the case immediately and attach the dependency to the existing credential application.

Do not restart credentialing.

### Divorce information changes after board-ready

RED may reopen the case.

Reopening removes board-ready status and records an audit event.

If a board action already occurred, staff must create an amended/reconsidered action rather than silently modifying the original vote.

### Interviewer leaves role or becomes unavailable

RED can reassign the case without losing prior draft/interview data.

### RED unavailable

A regional/national administrator with appropriate permission may assign an acting owner or authorized reviewer.

### D&R case created in error

Authorized user may cancel with required reason.

The trigger exception remains historically visible in audit data.

### Applicant withdraws

Close or suspend active D&R case with the credential application while retaining historical record.

### Applicant returns later

Do not automatically assume old D&R review is still valid.

Present prior resolved case to authorized staff and require explicit reuse/revalidation according to future policy.

---

## 17. Implementation Phases

### Phase 1 — Case foundation

- add D&R case tables
- connect existing `previous_marriage` exception trigger
- applicant vs spouse subject support
- D&R status machine
- RED ownership
- review assignment types
- restricted RLS policies
- audit events

### Phase 2 — Interview workspace

- RED assignment/delegation UI
- interview workspace
- repeatable prior-marriage records
- autosave
- completion/lock behavior
- clarification/reopen flow
- restricted document support

### Phase 3 — RED review

- RED review screen
- configurable determination options
- board-ready transition
- RED queue/dashboard
- notifications

### Phase 4 — Regional board actions

- board meeting object
- generic board actions
- D&R action card
- separate credential action card
- ordering/back-to-back UX
- dependency gate
- vote calculations
- vote amendment/audit workflow

### Phase 5 — Policy rules / National workflow

After National clarifies policy details:

- configure final basis categories
- configure approval thresholds
- Administrative Committee rules
- National Board action requirements
- ordination-specific sequencing
- policy effective-date/version handling

This should be primarily configuration/rules work, not a redesign of the D&R case model.

---

## 18. Acceptance Criteria

The feature is complete for regional use when all of the following are true:

1. A prior divorce automatically creates the correct D&R dependency.
2. Applicant and spouse cases are separate when both require review.
3. RED automatically owns the case.
4. RED can assign another authorized interviewer.
5. Interviewer can complete the interview without gaining RED authority.
6. Interview autosaves with no Save button.
7. Multiple prior marriages can be added dynamically.
8. RED can review, request clarification, and mark board-ready.
9. Main credentialing may continue while D&R is pending.
10. Credential finalization is blocked until required D&R action is resolved.
11. Regional board records D&R and credential votes as two distinct actions.
12. The two actions can be presented back-to-back in the board meeting UI.
13. Sensitive D&R information is inaccessible to unauthorized roles.
14. Every assignment, review, status transition, and vote is auditable.
15. Policy basis categories and approval rules can be updated later without redesigning the workflow.

---

## 19. Recommendation

Build Divorce & Remarriage as a first-class credentialing case type rather than recreating Jotform 1.1 inside the new application.

The current form's interview content remains valuable, but its combined document/action-page structure should not be copied. The new platform should separate:

1. trigger/dependency,
2. interview,
3. RED oversight,
4. board readiness,
5. regional D&R action,
6. credential action,
7. future National/Admin approval requirements.

This produces a simpler experience for the RED and interviewer, clearer governance records, stronger privacy controls, better delegation, and a workflow that can evolve when national policy details are clarified.