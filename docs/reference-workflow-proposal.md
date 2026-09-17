# Reference Workflow Proposal

Status: build-ready proposal

Source workflow reviewed:

- Jotform 3.0 Request Reference Form (`240047815765157`)
- Jotform 3.1 Reference Form - Lead Pastor (`240047922053045`)
- Jotform 3.2 Reference Form - Employer (`240047901138046`)
- Jotform 3.3 Reference Form - Individual 1 (`240047739466059`)
- Jotform 3.4 Reference Form - Individual 2 (`240047114167044`)
- Jotform 3.5 Reference Form - Denomination (`240047155881052`)

## Goal

Replace the current multi-form Jotform automation with one credentialing-native References stage that:

1. requires three core references;
2. requires one of the three to be the applicant's current pastor when the applicant has a current pastor;
3. requires an explanation and a substitute reference when the applicant does not have a current pastor;
4. sends each reference a secure, no-account-needed link;
5. tracks sent, opened, submitted, expired, replaced, and reminder states;
6. tells the applicant when each reference has completed the request without exposing the reference's answers;
7. routes submitted reference content to the correct region automatically;
8. supports conditional supplemental references such as a prior denomination/credentialing body;
9. removes the need for separate Individual 1 and Individual 2 form definitions.

## Recommended applicant experience

References become the next pathway stage after Application and Uploads.

The applicant sees a single page with three core reference slots.

### Slot 1 - Pastor

The page asks:

- Do you currently have a pastor?

If Yes:

- Pastor name
- Pastor email
- Pastor phone (optional unless staff wants to retain the current requirement)
- Church

The first slot is locked to reference type `pastor`.

If No:

- Require an explanation: `Please explain why you do not currently have a pastor.`
- Replace the pastor slot with `Pastor substitute`.
- Require name, email, relationship/capacity, and phone if desired.
- Flag the file for staff visibility as `pastor_substitute_used`.
- The substitute still counts toward the three core references.

No separate RED approval should be required merely to send the request unless Open Bible later decides to add that policy. Staff should simply be able to see the explanation and substitute.

### Slots 2 and 3 - Other references

For each slot the applicant provides:

- Name
- Email
- Phone (optional)
- Reference type: Individual / Employer
- Relationship or capacity

If `Employer` is selected, the referee receives the employer-oriented questions based on current Form 3.2.

If `Individual` is selected, the referee receives the common individual questionnaire based on current Forms 3.3 and 3.4. Forms 3.3 and 3.4 should become one reusable questionnaire template.

### Supplemental denomination reference

The ministerial application already captures whether the applicant currently holds or formerly held credentials with another denomination or credentialing body.

If either is Yes, create a separate conditional reference requirement:

- `Denominational / Credentialing Body Reference`

This should use the substance of current Form 3.5 and should be supplemental to the three core references, not consume one of the three core slots. This preserves the current purpose of Form 3.5 without making every applicant deal with it.

## Sending workflow

The applicant should be able to enter all three core references before sending. On `Send reference requests`:

1. validate three unique core reference email addresses;
2. validate pastor requirement or pastor-no-longer-available explanation;
3. create one immutable reference request record per recipient;
4. generate a cryptographically random token for each request;
5. store only a hash of the token in the database;
6. email a unique link such as `/reference/<token>`;
7. record `sent_at`, provider message ID, and delivery state;
8. display status to the applicant.

Reference links should not require a credentialing account. The token is the authorization for that one reference request.

## Reference recipient experience

The reference landing page should clearly show:

- Open Bible Churches branding;
- applicant name;
- why the person is receiving the request;
- confidentiality statement;
- approximate time required;
- Save/continue automatically if practical;
- Submit button.

The recipient should not be asked to re-enter data already known by the system such as applicant name or region.

Question sets should be template-driven by `reference_type`:

- `pastor`: current Form 3.1 content;
- `employer`: current Form 3.2 content;
- `individual`: unified current 3.3/3.4 content;
- `denomination`: current Form 3.5 content.

The question content should be stored/versioned separately from the request record so future wording changes do not rewrite historical submissions.

## Applicant visibility

The applicant sees status only, for example:

- Pastor - Sent
- Jane Smith - Opened
- John Doe - Completed

After submission, show `Completed on <date>`.

The applicant must never see:

- rating values;
- narrative comments;
- restriction concerns;
- recommendation;
- staff notes;
- the raw submitted reference form.

This preserves candid references.

When a reference completes the form, send the applicant a short notification such as:

`Your reference request to Jane Smith has been completed. 2 of 3 required references are now complete.`

Do not include any of the reference answers in the notification.

## Staff visibility

Authorized regional credentialing staff should see:

- all requested references;
- type;
- recipient name/email;
- sent/opened/completed timestamps;
- reminder history;
- replacement history;
- full submitted answers;
- any flagged concern answers;
- denomination supplemental-reference status;
- pastor substitute explanation when applicable.

District/region access follows the normal application scope. Reference answers should not be globally visible merely because a person has a staff account.

## Status model

Recommended request statuses:

- `draft`
- `queued`
- `sent`
- `delivered`
- `opened`
- `submitted`
- `expired`
- `replaced`
- `cancelled`
- `delivery_failed`

The application-level references requirement is complete when:

- all three active core requests are `submitted`; and
- any conditional denomination request is `submitted` when required.

## Replacing a reference

Applicants currently can re-submit Form 3.0 if a reference will not respond. The new system should make this explicit.

For an unsubmitted request, applicant or authorized staff can choose `Replace reference`.

The system should:

1. mark the old request `replaced`;
2. revoke its token immediately;
3. preserve the old request for audit history;
4. create a new request in that slot;
5. send a new link;
6. preserve requirement count correctly.

A submitted reference cannot be silently replaced. Staff may add another reference if necessary, but the original submission remains in the credential file.

## Reminders

Recommended automated reminders while a request is incomplete:

- first reminder after 4 days;
- second reminder after 8 days;
- applicant sees a `Send reminder` button subject to a reasonable cooldown;
- staff may resend manually;
- reminders stop immediately after submission/replacement/cancellation.

Exact reminder cadence should be configurable, not hard-coded into business logic.

## Data model

### `reference_sets`

One per application.

Suggested fields:

- id
- application_id
- pastor_available boolean
- pastor_unavailable_explanation
- required_core_count default 3
- status
- opened_at / completed_at
- created_at / updated_at

### `reference_requests`

One row per recipient/request.

Suggested fields:

- id
- reference_set_id
- application_id
- person_id
- slot_number nullable for supplemental references
- reference_type (`pastor`, `pastor_substitute`, `employer`, `individual`, `denomination`)
- recipient_name
- recipient_email
- recipient_phone
- relationship_capacity
- organization_name
- token_hash
- status
- sent_at
- delivered_at
- opened_at
- submitted_at
- expires_at
- replaced_by_request_id
- provider_message_id
- created_at / updated_at

### `reference_submissions`

Separate submitted content from addressing/status data.

Suggested fields:

- id
- reference_request_id unique
- template_key
- template_version
- answers jsonb
- submitted_at
- submitter_ip_hash if retained for abuse/audit purposes
- created_at

### `reference_delivery_events`

Tracks email lifecycle without mutating the reference response.

Suggested fields:

- id
- reference_request_id
- event_type
- provider_event_id
- occurred_at
- payload_summary jsonb

Do not retain unnecessary raw provider webhook payload indefinitely.

## Security model

- Public reference pages read/write only through server-side token-validated RPC/functions.
- Store a cryptographic hash of the reference token, not the plaintext token.
- Tokens expire and are immediately invalidated when a request is replaced/cancelled/submitted.
- A token grants access to exactly one reference request.
- Reference answers are never exposed through applicant RLS policies.
- Staff reference-answer access is region-scoped through the same authorization model as the credential application.
- Every staff read/update that changes workflow state should be auditable.

## Workflow integration

Recommended pathway order:

Application -> Uploads -> References -> Orientation / Education / Doctrine / remaining pathway

References can run in parallel with later learning steps after the requests have been sent. The applicant does not need to be blocked from productive work while waiting for other people to respond.

Recommended behavior:

- Opening References requires submitted ministerial application.
- Applicant submits reference contacts and sends requests.
- Once requests are sent, the next applicant-owned pathway work can open.
- The credentialing packet cannot become staff-review complete until required references have been submitted.

This avoids making outside people's response speed unnecessarily stop the applicant's own work.

## Notifications

Events that should generate email/notification activity:

- reference request sent;
- reference request delivery failure;
- reference reminder;
- reference submitted -> applicant notification;
- all core references complete -> applicant notification and staff activity item;
- supplemental denomination reference complete;
- replacement request sent.

## Email architecture recommendation

Set up the transactional email layer now, before implementing References.

References make email a core workflow dependency rather than a convenience. The platform will need reliable external delivery, provider message IDs, bounce/failure handling, resend/reminder support, and later webhook/event tracking.

The repository already contains a Resend-oriented `send-invite` function, but email should be centralized behind one server-side mail service rather than allowing each feature to call a provider independently.

Recommended interface:

- `sendCredentialingEmail({templateKey, to, data, applicationId, correlationId})`
- templates stored/versioned in code or database;
- provider adapter behind that interface;
- all sends written to an email delivery log;
- provider webhook maps delivered/bounced/complained events back to the corresponding request/application;
- no provider API key in browser code.

Before launch, configure and verify the sending domain (SPF/DKIM and provider-required DNS) and a real sender such as `credentials@openbibleeast.org` or another approved address.

Provider choice can be changed later if the adapter is clean. The important decision now is to establish the email architecture and sending domain before References is built around ad-hoc messaging.

## Proposed implementation phases

### Phase 1 - Email foundation

- choose/configure transactional provider;
- verify sending domain;
- create provider-neutral mail service;
- create email delivery log;
- add delivery webhook endpoint;
- create development/test recipient override so test workflows cannot accidentally email real people.

### Phase 2 - Reference schema and tokens

- create reference tables and RLS;
- implement token issue/hash/expiry;
- create reference template registry;
- seed templates corresponding to 3.1, 3.2, unified 3.3/3.4, and 3.5.

### Phase 3 - Applicant References screen

- three core slots;
- current-pastor branch and explanation/substitute branch;
- conditional denomination supplemental request;
- send, reminder, replace controls;
- completion status only.

### Phase 4 - Public reference form

- token validation;
- reference-specific questionnaire;
- autosave if desired;
- submit and lock;
- applicant completion notification.

### Phase 5 - Staff workflow

- reference status in applicant file;
- full submitted reference review;
- concern/flag visibility;
- reminder/replacement audit;
- requirement completion gate.

### Phase 6 - End-to-end verification

Test at least:

1. pastor + two individuals;
2. pastor + employer + individual;
3. no current pastor + explanation + substitute;
4. prior denomination credential -> supplemental 3.5-style request;
5. reference replaces an unresponsive recipient;
6. expired/revoked link cannot submit;
7. applicant cannot read reference answers;
8. wrong-region staff cannot read answers;
9. applicant receives completion notification but not answers;
10. delivery failure is visible and resendable.

## Policy/configuration items that can remain adjustable

- reminder cadence;
- reference token expiration period;
- whether phone number is required;
- whether employer may count as one of the three core references;
- whether a pastor substitute requires staff/RED acknowledgement;
- exact wording of each questionnaire;
- whether denomination reference is mandatory for both current and former credentials or only selected circumstances.

The architecture does not need to change when those settings are clarified.