> **Historical baseline:** This document captures the original 2026-09-15 architecture package. The product has evolved since then. For current product philosophy, role boundaries, applicant workflow order, UX decisions, and deployment rules, read [Current Product Guide](./current-product-guide.md) first. Where the two conflict, the Current Product Guide reflects the later product decision; migrations and tests remain implementation truth.

# Open Bible Credentialing Pathway — Architecture Design

| Field | Value |
| --- | --- |
| **Title** | Open Bible Credentialing Pathway — Architecture Package |
| **Author** | Grok (architecture draft for Open Bible Churches; East as first region) |
| **Date** | 2026-09-15 |
| **Status** | Draft (revised: one national platform, regional administration) |
| **Audience** | Senior engineers and credentialing process owners |
| **Product owner (process)** | George Williams — primary decision-maker for translating East process into software. National requirements remain national. |
| **Codebase** | New dedicated private GitHub repository. CMC Pathway is a **pattern source only**, not a parent repo. |
| **This document** | Pre-code architecture. No production application code. No invented form questions. No invented credentialing policy. |

---

## Overview

Open Bible East currently administers ministerial credentialing across Jotform, Pathwright, Google Drive folders, a Credentialing Pipeline spreadsheet, ad-hoc email, Trak-1, and (for National) Box. That stack cannot answer the question the software must eventually answer: **who is this minister, where are they in their credentialing lifecycle, what have they completed, what credential history do they have, what is required next, and who currently owns the next action?**

This design treats the **person moving through a credentialing lifecycle** as the central object. Getting Acquainted, applications, modules, uploads, references, doctrine, waivers, interviews, board and national decisions, credentials, renewals, mentoring, and upgrades all attach to that person. Forms are schema-driven evidence, not the product.

The product is **one Open Bible Credentialing Platform**: National → Region → District → Person. Open Bible has five Regions. Each Region administers its own applicants. National has cross-region functions. Open Bible East is the **first implementation and proving ground**, not a technical boundary and not a database that later gets copied four times. v1 UI may be East-branded; the schema, authorization, and requirements engine are multi-region from day one. Authentication is a separate credentialing account (no cross-product SSO in v1) sitting beside, not inside, CMC Pathway.

---

## Background & Motivation

### Purpose of credentialing (encode, do not restate as software policy)

East administers credentialing to assess compatibility with Open Bible Churches and to integrate the applicant into the ministry family. The process serves the applicant.

National credential types and competency requirements remain national requirements. East’s current administration (Credentialing Manual process, pipeline vocabulary, existing email templates) is the source of truth for **how East runs the process today**. Where national text and East administration differ in packaging (for example East’s “Level 1 / Level 2” pipeline labels vs national “Ministerial / Certified”), the system stores the national credential type as the canonical type and keeps East pipeline labels as display aliases.

### Current state

| Tool | Role today | Fate |
| --- | --- | --- |
| Phone inquiry | Education, Spirit-filled background, *We Believe* orientation | Outside v1 unless later decided (Open Question) |
| Jotform | Getting Acquainted, application, references, doctrine, waivers, interview report | Replace |
| Pathwright | Pathway modules, Uniquely You | Replace; until cutover, track external completion |
| Google Drive applicant folders | Photo, transcripts, résumé, INS/Green Card, Trak-1 report, packet | Replace with private Storage |
| Credentialing Pipeline Google Sheet | Operational source of truth (~15 active rows plus Level 1 Ministers, Archived, Paused, Upgrades) | Replace; do not reproduce its defects (shifted columns, mixed types) |
| Google Contacts / Constant Contact | Adjacent CRM | Out of v1; not the credentialing system of record |
| Trak-1 | Background check | Remains external; system tracks status and stores the approved report |
| Box + email to Sheila | National Credentialing Committee packet | May remain until National adopts; architecture tracks the handoff |
| Email from `credentials@openbibleeast.org` | Pastoral notification, pathway invitation, interview notice, chasing | Replace with templated, audited Resend sends; keep the support address |

### Pain points

1. The person is fragmented across tools. A new Jotform submission is not obviously the same minister who inquired last year, holds a Ministerial License, or is upgrading.
2. The spreadsheet is the workflow engine. State, requirements, and notes live in cells that cannot enforce transitions, permissions, or audit.
3. Confidential material (references, marital/exception detail, doctrine scores, background reports, board deliberation) is access-controlled by folder sharing and memory.
4. District routing is informal. Wrong-DD assignment has no cancel/reassign path other than conversation.
5. CMC Pathway solved related problems (individual accounts, RLS, confidential pastoral references, versioned task plans, server-side writes) in a **different product**. Copying CMC into credentialing, or wedging credentialing into CMC, would inherit CMC’s run-once SQL files, `application jsonb` blobs, and region-as-string-on-profile model.

### Pattern source (verified)

CMC Pathway at `https://github.com/exitramp505/CMC-Pathway` was reviewed as a pattern source. Verified files:

- `README.md`, `README-SUPABASE.md`, `README-CMC-PATHWAY.md`, `TYPOGRAPHY-GUIDE.md`
- `supabase_schema.sql`, `supabase_cmc_pathway_schema.sql`, `supabase_security_hardening.sql`, `supabase_pastoral_reference_schema.sql`, `supabase_task_plans_schema.sql`
- `netlify/functions/_auth.js`, `_regions.js`, `_rate-limit.js`, `_pastoral-reference.js`, `application-submit.js`
- `auth.js`, `dashboard.js`

Reuse conceptually: individual Supabase accounts; privileged fields only writable via `service_role`/`postgres` (`protect_cmc_profile_privileges`); `requireLeader` / `requireUser` server gates; submitted applications lock until leader reopens (`application-submit.js` returns 409 when `status = 'submitted'`); `candidate_application_events` for submitted/reopened; private uploads with first-folder = owner and server-verified size/MIME; pastoral reference `token_hash` + expiry + `revoke all ... from anon, authenticated`; `cmc_rate_limit_events` with no browser policies; versioned task-plan templates whose assigned copies do not silently rewrite; Montserrat type roles and spacing tokens.

Do **not** copy: CMC participant database; credentialing as a folder inside CMC-Pathway; shared-password leftovers; `account_role` as a single field on the profile (credentialing needs scoped, dated, multi-role assignments); `region` as unstructured text as the only org model; run-once SQL files as the migration strategy; `application jsonb` as the workflow store.

Local `/Users/georgewilliams/credentialing_app` is only a Django venv and is ignored.

---

## Goals & Non-Goals

### Goals

1. Model a **person-centric credentialing lifecycle** from Getting Acquainted through credential issuance, with architecture-ready hooks for first-year onboarding, annual renewal, upgrades, and mentoring.
2. Encode East’s current workflow as an explicit, server-side state machine with idempotent transitions, including CM district confirmation, DD 3-business-day review, RED approval, divorce/remarriage exception review, district correction without restarting Getting Acquainted, and hold / withdrawn / declined / archived.
3. Keep **top-level workflow state** separate from **granular requirement completion**.
4. Enforce authorization in Postgres RLS **and** server functions. UI hiding is not authorization.
5. Drive required work from versioned requirement sets keyed by credential type. Prior completed work survives upgrades by stable `requirement_key`. Specialized Ministerial License requirements are RED-directed; do not invent a default set.
6. Ship **one credentialing platform** with organizational scope: Organization → Region → District → Church → Person. East-first UI; five Regions in the data model from day one. Use migrations from day one.
7. Scope every staff permission through **role + where** (`Credentialing Manager — East`, not `role = admin`). Enforce regional and district isolation in Postgres RLS, not by hiding rows in the UI.
8. Distinguish **national requirements**, **regional workflow/requirements**, and **applicant-specific requirements/exceptions** in the schema. Do not ship a policy editor in v1.
9. Keep a single person/minister identity across Region moves. Affiliation history is data; the human being is not duplicated.
10. Replace Jotform / Pathwright / the pipeline sheet / most Drive folders / most tracking email through a flagged parallel-run, then cutover.

### Non-goals (v1)

- Production application code in this package (architecture only).
- Inventing Getting Acquainted, application, reference, doctrine, waiver, or interview questions. Field sets still being packaged are schema-driven placeholders.
- Creating or changing credentialing policy.
- Cross-product SSO with CMC Pathway or other Open Bible systems.
- Building five Regions’ admin UIs, a region picker throughout the v1 UI, or **five regional databases**. One platform; East is the first onboarded Region.
- Constant Contact / Google Contacts integrations.
- Trak-1 API automation (status tracking only unless a later decision says otherwise).
- Interview calendar sync.
- Auto-scoring or auto-approving doctrine (future AI may *suggest*; human owns the official score).
- Screen-by-screen UI inventory (explicitly deferred).
- National in-app committee workspace (current process is Box + email; v1 tracks the handoff).
- Payment-provider selection (fee exists; provider is an Open Question).

---

## Key Decisions

| # | Decision | Rationale |
| --- | --- | --- |
| KD-1 | The aggregate root is `people`, not a form submission. | A minister inquires, credentials, upgrades, renews, and remains in Open Bible for decades. Forms are evidence on that lifecycle. |
| KD-2 | `auth.users` / `user_accounts` are separate from `people`. | v1 uses a dedicated credentialing login. Federation later must not require splitting a fused “user = minister” row. Staff may have accounts without being applicants; applicants may exist as people before they have logins. |
| KD-3 | Dedicated private GitHub repo and dedicated Supabase project. Not a CMC-Pathway folder. | Credentialing data, roles, and retention differ from CMC. Separate blast radius. SSO later is an identity bridge, not a schema merge. |
| KD-4 | Primary keys are UUIDs. `OBE-2026-0147` is a display identifier only. Never embed `OBE` in a PK. | Stable joins; human-readable numbers can be reissued in format without rewriting FKs. |
| KD-5 | Join only by UUID FKs. Never by email or name. Public GA **always inserts** a new `people` row. Duplicate suggestions may *use* email/phone; `merge_people` is an explicit CM service-role action that rewrites FKs by UUID and is audited. Never auto-attach. | CMC and the spreadsheet both treat email as identity; that breaks on typos, remarriage name changes, and shared church offices. |
| KD-6 | One platform, one database, five Region rows. Organization → Region → District → Church → Person. v1 UI is Open Bible East branded with no multi-tenant region switcher. | Open Bible East is the first tenant, not a schema. Do not create an East database and later copy it. A Pacific administrator must not see East applicants because the UI omitted a filter. |
| KD-7 | Applicant does not make the authoritative district assignment. CM confirms routing in `awaiting_routing` before the DD queue. | Matches settled product decision. Getting Acquainted collects routing *hints* only. |
| KD-8 | District correction cancels the pending wrong-DD assignment, writes audit, and creates the correct DD assignment. Applicant does not restart Getting Acquainted. | Encodes the settled correction flow. |
| KD-9 | Workflow state is an explicit column on `credential_applications`, mutated only by `transition_application`. Requirement rows are a separate completion graph. Exception **status** is a third axis. | Prevents “the spreadsheet cell that means three things.” Staff can see “Additional RED Review Required” without receiving the reason. |
| KD-10 | Roles live in dated, scoped `role_assignments`, not a single `account_role` on the profile. | A DD is often also a credentialed minister. CMC’s single `account_role` cannot represent that. |
| KD-11 | Sensitive exception data is three-layered: (a) existence/status on `exception_cases` (no payload column), (b) applicant-submitted sensitive payload on `exception_case_payloads` (revoked from `authenticated`), (c) RED/CM notes (`internal_notes.visibility = sensitive_exception`). Staff-visible form DTOs **strip** configured sensitive keys; the interview packet is an allow-list assembler. Postgres RLS cannot hide columns — never put payload on a row DD can SELECT. | Later participation in the chain must not grant marital/exception detail. Interview committee and Advocates are excluded by default. |
| KD-12 | Advocate is a real, limited role assigned after a configured approval point. Mentoring access, not credentialing authority. | Settled product decision. Not merely an email tag. |
| KD-13 | Requirement sets are versioned templates; each application receives an immutable snapshot. Staff may migrate an application to a new version with audit. | Maps CMC `cmc_task_plan_templates` + `cmc_participant_task_plans` (master changes never silently rewrite assigned copies) onto credentialing policy. |
| KD-14 | Doctrine pass thresholds (Ministerial 70%, Certified 80%) are **East scoring configuration** (`authority = regional`, `source = east_process`), not national-page text. They live on the **East regional overlay set**, not the national set. After publish, **the snapshot wins**. Applicant never sees numeric scores. | Encode current East practice; do not scatter `if (type === 'certified')` in UI. Other Regions must not inherit East percentages by accident. 1–7 → percent formula is still unknown. |
| KD-15 | Specialized Ministerial License has no default requirement set. RED attaches directed requirements to that application. | Policy: special circumstances only; requirements directed by RED. Inventing a default set would be a policy change. |
| KD-16 | Five reference types are always *collectable*. Required vs optional is configuration per credential type. Pastoral affirming reference is required by policy for Ministerial and Certified. | Do not drop employer / individual / denominational because policy only *requires* pastoral. |
| KD-17 | Browser clients cannot write workflow, roles, scores, reference responses, or exception notes. Server functions + service role perform those writes. RLS is defense in depth. | Direct copy of the CMC lesson in `supabase_security_hardening.sql` (dropped browser insert/update on applications) and `revoke all` on pastoral references. |
| KD-18 | Submitted form submissions are immutable until an authorized, audited reopen. | Same lock as `application-submit.js` (HTTP 409 when submitted). |
| KD-19 | Use Supabase Auth, Postgres, private Storage, Resend, **Netlify Functions** (prod + staging), and SQL migrations from day one. Layout is `netlify/functions/` plus `netlify.toml`. Product owner may switch to Vercel at repo init; that is an env/config change, not a schema change. | CMC is Netlify; staying there unblocks PR-01 scheduled functions (`process_sla_timers`) without a second hosting decision. |
| KD-20 | v1 tracks Trak-1, National Box handoff, and application-fee *status*. It does not select a payment provider, calendar vendor, or National in-app workspace. | Encode what exists; leave vendor/policy choices as Open Questions. |
| KD-21 | Future AI doctrine suggestions store in `suggested_score` / `suggested_rationale`, never in `official_score`. Never auto-submit or auto-approve. | Human owns the official score. |
| KD-22 | Interview coordinator is an assignable scoped role, not a hardcoded person. | Whether “Pastor Josh” is a named person, RED, or coordinator is an Open Question; the schema must not freeze a name. |
| KD-23 | Ordination is a credential type that can be opened by regional recommendation, not by a public applicant form, matching national “No application.” East may still track an ordination case in the pipeline. | Encode national process; do not invent an applicant-facing ordination application. |
| KD-24 | Seed staging with synthetic applicants only. No real PII in staging. | Engineering handoff constraint. |
| KD-25 | Display IDs (`OBE-YYYY-NNNN`) allocate the year in `America/New_York`, not `extract(year from now())` at UTC. | East office timezone; UTC would mint the wrong year near 31 Dec 19:00 ET. |
| KD-26 | Applicant uploads live in private bucket `credentialing-uploads` at `{auth.uid()}/{person_id}/{application_id}/...`. Background reports live in a **second** private bucket `credentialing-restricted` with **no** `authenticated` policies; staff signed URLs only. Storage RLS joins `people.user_id = auth.uid()` — do not copy CMC `first folder = auth.uid()` as if `person_id` were the user id. | KD-2 (`people.id ≠ user_accounts.id`) makes CMC’s owner-folder rule unsafe if copied verbatim. |
| KD-27 | Idempotency lives in `transition_idempotency (key primary key, result jsonb)`, written in the same transaction as the state update — not inferred from `audit_events`. | `audit_events` has no unique key; concurrent requests would both pass a “look for the key” check. |
| KD-28 | Role assignments always carry scope: `role_key` + `organization_id` / `region_id` / `district_id`. There is no unscoped `admin`. | The question is not only what a person can do, but **where**. `Regional Administrator — East` and `National Administrator — Open Bible Churches` are different rows. |
| KD-29 | Requirements have an **authority** of `national`, `regional`, or `applicant`. A Region cannot update, delete, or un-require a national requirement. A Region may add regional requirements. Applicant-specific rows (RED-directed, waivers) attach to one application. | National policy vs regional administration vs a particular pathway. No v1 policy editor; the columns must exist so a later editor is not a rewrite. |
| KD-30 | A person belongs to Open Bible before they belong to a Region, District, Church, or application. Current affiliation is denormalized on `people`; history lives in `person_affiliations`. Moving Regions does not create a second human. | Lifetime minister record. Credential history stays on the person. Closed applications keep the Region that administered them. |
| KD-31 | Application `display_id` uses the **administering Region’s** prefix and per-region yearly sequence (East v1: `OBE-2026-0147`). Prefix is data on `regions`, not a hardcoded platform identity. | Other Regions must not inherit `OBE` as if the product were East-only. UUIDs remain the join key. |
| KD-32 | National functions are cross-region **where source material establishes them** (receive the national-stage packet, record the national decision, later reporting). Do not invent extra National authority in v1. | East process today is Box + Sheila. Exact National permission set is worked through with the national process, not guessed. |

---

## Canonical Workflow / State-Transition Map

### Two layers (do not collapse)

```
┌─────────────────────────────────────────────────────────────────┐
│  Layer A — credential_applications.workflow_state               │
│  Where is this person in the lifecycle? Who owns the next act?  │
└─────────────────────────────────────────────────────────────────┘
         orthogonal to
┌─────────────────────────────────────────────────────────────────┐
│  Layer B — application_requirements[].status                    │
│  Which work items are not_started / in_progress / submitted /   │
│  complete / waived / not_applicable?                            │
└─────────────────────────────────────────────────────────────────┘
         orthogonal to
┌─────────────────────────────────────────────────────────────────┐
│  Layer C — exception_cases.status (nullable)                    │
│  none | additional_red_review_required | cleared | declined     │
│  Visible as a badge without revealing the reason.               │
└─────────────────────────────────────────────────────────────────┘
```

Layer B never *is* the workflow state. Completing modules does not silently move the person to `ready_for_interview`. Guards on transitions *read* Layer B and Layer C.

### Top-level workflow states

Terminal-ish states (`on_hold` is resumable; `archived` retains the person) are first-class, not spreadsheet filters.

| State | UI label (East) | Owner of next action | How entered |
| --- | --- | --- | --- |
| `draft_intake` | Getting Acquainted in progress | Applicant (or public submitter) | Human |
| `awaiting_routing` | Waiting on district confirmation | **Credentialing Manager** | Human (GA submit) |
| `awaiting_district_review` | Waiting on District | Assigned District Director | Human (CM confirm) |
| `awaiting_red_review` | Waiting on RED | RED | Human (DD approve) |
| `red_exception_review` | Additional RED Review Required | RED | Human or automatic (exception flag) |
| `invited` | Invited to pathway | Applicant (claim account) | Human (RED approve) |
| `active_pathway` | On pathway | Applicant (requirements); Advocate may encourage | Automatic on account claim, or human reopen |
| `awaiting_staff_review` | Waiting on staff review | Credentialing Manager / doctrinal reviewer as assigned | Automatic when configured pathway package is submitted, or human |
| `background_check` | Background check | CM (Trak-1 invite) + applicant (provider) | Human |
| `ready_for_interview` | Ready for interview | Interview coordinator | Human |
| `interview_scheduled` | Interview scheduled | Interview committee / coordinator | Human |
| `awaiting_regional_board` | Waiting on regional board | Board recorder / RED | Human |
| `awaiting_national` | Waiting on National | National process (or CM recording the outcome) | Human |
| `approved` | Approved — issuance pending | Credentialing Manager | Human |
| `credentialed` | Credentialed | Person + CM (onboarding / renewal) | Human (credential record created) |
| `on_hold` | Paused | Credentialing Manager | Human |
| `withdrawn` | Withdrawn | Credentialing Manager (reopen only) | Human |
| `declined` | Declined | Credentialing Manager (reopen only) | Human |
| `archived` | Archived | Credentialing Manager | Human |

**`awaiting_routing` is mandatory.** It does not exist in the spreadsheet (“Waiting on District” is the first approval). It exists in software because the applicant must not authoritatively assign district, and because a suggestion from state/church rules is not final.

Phone inquiry is **not** a workflow state in v1 (Open Question 14). The person aggregate still has a hook: CM may `record_inquiry` onto `people` (creating a person if needed) with **no** Layer A state. That preserves “who inquired last year” without a `draft_inquiry` machine state.

### Pipeline spreadsheet vocabulary → Layer A / B / C

Preserve these as **display labels and filters**, not as schema enums copied from dirty columns.

| Spreadsheet | Software |
| --- | --- |
| Record action Active / Pause / Archive | `workflow_state` in {active set} / `on_hold` / `archived` |
| Waiting on District / RED / On-Boarding / On-Boarded | `awaiting_district_review` / `awaiting_red_review` / `invited`+`active_pathway` / `credentialed` |
| License type Specialized / Level 1 / Level 2 / Ordination | `credential_types.code` + `display_aliases` (`level_1` → Ministerial License) |
| Uploads / Education / References / Doctrine / Background / Board / National | Layer B requirement statuses and child-entity statuses |
| Application fee checkbox | `payments` row, status, not a boolean on the application |
| Level 1 Ministers sheet | Same **person** + `credentials` + first-year `requirement_set` while `workflow_state = credentialed` |

### State-transition diagram

Solid arrows are happy-path. Dashed arrows are exception, correction, or terminal branches. `H` = human. `A` = automatic.

```mermaid
stateDiagram-v2
    [*] --> draft_intake: Applicant starts Getting Acquainted (H)

    draft_intake --> awaiting_routing: Submit Getting Acquainted (H Applicant)
    draft_intake --> withdrawn: Applicant or CM withdraws (H)

    awaiting_routing --> awaiting_district_review: CM confirms region/district (H)
    awaiting_routing --> red_exception_review: Exception flag blocks invite (A or H CM)
    awaiting_routing --> declined: CM declines (H)
    awaiting_routing --> withdrawn: Withdraw (H)
    awaiting_routing --> on_hold: CM hold (H)

    awaiting_district_review --> awaiting_district_review: District correction: cancel wrong DD, assign correct DD (H CM)
    awaiting_district_review --> awaiting_red_review: DD approves (H DD)
    awaiting_district_review --> red_exception_review: Exception requires RED before formal pathway (A or H)
    awaiting_district_review --> declined: DD or CM declines (H)
    awaiting_district_review --> on_hold: CM hold (H)
    awaiting_district_review --> withdrawn: Withdraw (H)

    red_exception_review --> awaiting_district_review: RED clears exception; notify DD if needed (H RED)
    red_exception_review --> awaiting_red_review: Exception cleared and DD already complete (H RED)
    red_exception_review --> invited: Exception cleared and GA approvals complete (H RED)
    red_exception_review --> declined: RED declines exception (H RED)
    red_exception_review --> on_hold: CM hold (H)

    awaiting_red_review --> invited: RED approves Getting Acquainted (H RED)
    awaiting_red_review --> red_exception_review: RED finds exception still open (H RED)
    awaiting_red_review --> awaiting_district_review: RED returns for district work (H RED)
    awaiting_red_review --> declined: RED declines (H RED)
    awaiting_red_review --> on_hold: CM hold (H)

    invited --> active_pathway: Applicant claims account (A)
    invited --> invited: 3-day follow-up if unclaimed (A email)
    invited --> withdrawn: Withdraw (H)
    invited --> on_hold: CM hold (H)

    active_pathway --> awaiting_staff_review: Configured package submitted (A) or CM sends to review (H)
    active_pathway --> red_exception_review: Waiver/exception discovered on application (A or H)
    active_pathway --> on_hold: CM hold (H)
    active_pathway --> withdrawn: Withdraw (H)

    awaiting_staff_review --> active_pathway: Reopen / more work (H CM)
    awaiting_staff_review --> background_check: Staff review complete (H CM)
    awaiting_staff_review --> red_exception_review: Major concern on SoF / Official Statements / Standards (H staff or RED)
    awaiting_staff_review --> on_hold: CM hold (H)

    background_check --> ready_for_interview: Check complete and packet ready (H CM)
    background_check --> red_exception_review: Flagged, needs RED (H CM)
    background_check --> on_hold: CM hold (H)

    ready_for_interview --> interview_scheduled: Coordinator schedules panel (H)
    ready_for_interview --> on_hold: CM hold (H)

    interview_scheduled --> awaiting_regional_board: Interview report submitted (H coordinator)
    interview_scheduled --> ready_for_interview: Reschedule (H)
    interview_scheduled --> on_hold: CM hold (H)

    awaiting_regional_board --> awaiting_national: Board approved (H RED / board recorder)
    awaiting_regional_board --> declined: Board unapproved (H)
    awaiting_regional_board --> awaiting_staff_review: More info requested (H)
    awaiting_regional_board --> on_hold: CM hold (H)

    awaiting_national --> approved: National approved recorded (H CM or National Admin)
    awaiting_national --> awaiting_staff_review: National requested more info (H)
    awaiting_national --> declined: National unapproved (H)
    awaiting_national --> on_hold: CM hold (H)

    approved --> credentialed: Credential record issued; letter sent (H CM)
    approved --> on_hold: CM hold (H)

    credentialed --> [*]: Person remains; renewals/upgrades are new cycles

    on_hold --> draft_intake: Resume to stored prior_state (H CM)
    on_hold --> awaiting_routing: Resume (H CM)
    on_hold --> awaiting_district_review: Resume (H CM)
    on_hold --> awaiting_red_review: Resume (H CM)
    on_hold --> red_exception_review: Resume (H CM)
    on_hold --> invited: Resume (H CM)
    on_hold --> active_pathway: Resume (H CM)
    on_hold --> awaiting_staff_review: Resume (H CM)
    on_hold --> background_check: Resume (H CM)
    on_hold --> ready_for_interview: Resume (H CM)
    on_hold --> interview_scheduled: Resume (H CM)
    on_hold --> awaiting_regional_board: Resume (H CM)
    on_hold --> awaiting_national: Resume (H CM)
    on_hold --> approved: Resume (H CM)
    on_hold --> withdrawn: Withdraw from hold (H)
    on_hold --> archived: Archive from hold (H CM)

    withdrawn --> archived: Archive (H CM)
    withdrawn --> awaiting_routing: CM reopen (H) — does not restart GA if GA already submitted
    declined --> archived: Archive (H CM)
    declined --> awaiting_staff_review: CM reopen with reason (H) — rare, audited

    note right of credentialed
      First-year mentoring, ceremony,
      welcome package, Zoom, mid-year
      follow-up live as Layer B on the
      credential — not a new person.
    end note
```

`on_hold` resume targets are not a fully connected hairball in the product: the transition stores `prior_workflow_state` and resumes **only** to that state (or to a CM-chosen legal target in the same family). The diagram lists them so engineers do not treat hold as terminal.

### Transition catalog (implement this table)

Every transition is a **unique** `(action, from, to)` with a unique action name. The browser never PATCHes `workflow_state`. The TypeScript `TransitionAction` union is generated from this table (no ellipsis).

**Actors map only to `roles.key` or ownership.** There is no “board recorder” role: `workflow_settings.board_recorder_role` is `red` or `credentialing_manager` (default `red`). Doctrinal reviewer acts through `review_assignments.kind = 'doctrinal_review'`, not a workflow-state owner.

PR-03 lands the lock + `transition_idempotency` framework and **two** sample transitions (`start_getting_acquainted`, `submit_getting_acquainted`). Each later PR adds its named cases and illegal-transition tests. The full catalog is the spec, not a single mega-PR.

#### Intake and routing

| Action | From | To | Actor (`roles.key` or owner) | Auto? | Guards |
| --- | --- | --- | --- | --- | --- |
| `start_getting_acquainted` | — | `draft_intake` | Public / applicant owner | Human | Rate limit by IP (`rate_limit_events.actor_key`). **Always insert** a new `people` row. Never attach by email/phone. |
| `submit_getting_acquainted` | `draft_intake` | `awaiting_routing` | Applicant owner (or public token for that draft) | Human | Form valid per published GA schema version; lock submission; snapshot answers into `form_submission_versions`; run exception triggers (create Layer C case if matched, **do not** change state here — routing still required). |
| `confirm_routing_to_district` | `awaiting_routing` | `awaiting_district_review` | `credentialing_manager` | Human | `region_id` + `district_id` set by CM on the **application**; copy those values onto `people` as last-confirmed home; no open blocking exception **or** `exception_before_district_review = false`; create DD `review_assignments` due in 3 business days. |
| `confirm_routing_with_exception` | `awaiting_routing` | `red_exception_review` | `credentialing_manager` (or system when trigger fires **and** CM has already set district in the same command) | Human or auto | District persisted; `exception_cases.status = additional_red_review_required`; payload in `exception_case_payloads` only; GA DTO redacted. |
| `reassign_district` | `awaiting_district_review` | `awaiting_district_review` | `credentialing_manager` | Human | Cancel pending DD assignment; audit; new DD assignment; **do not** touch GA; **do not** return to `draft_intake`. |
| `reassign_district_pre_invite` | any of `awaiting_routing`, `red_exception_review`, `awaiting_red_review` | same state | `credentialing_manager` | Human | Same cancel/audit/create if a DD assignment exists. Does not void a completed DD approval. |
| `void_dd_approval_and_reassign` | `awaiting_red_review` | `awaiting_district_review` | `credentialing_manager` | Human | **Explicit** only. Default is no silent void (Open Question 16). |
| `dd_approve` | `awaiting_district_review` | `awaiting_red_review` | `district_director` (assigned district, `district_id IS NOT NULL`) | Human | Pending assignment belongs to this DD. |
| `dd_decline` | `awaiting_district_review` | `declined` | `district_director` (assigned) | Human | Reason required. |
| `cm_override_dd_approve` | `awaiting_district_review` | `awaiting_red_review` | `credentialing_manager` | Human | Reason required; audit `override`. Matrix “CM override.” |
| `cm_override_dd_decline` | `awaiting_district_review` | `declined` | `credentialing_manager` | Human | Reason required; audit `override`. |
| `red_approve_intake` | `awaiting_red_review` | `invited` | `red` (application region) | Human | No open blocking exception; GA still locked; insert `application_invites` (token_hash, expiry). |
| `red_decline_intake` | `awaiting_red_review` | `declined` | `red` | Human | Reason required. |
| `red_return_to_district` | `awaiting_red_review` | `awaiting_district_review` | `red` | Human | Reason required; may create a new DD task. |

#### Exception, invite, pathway

| Action | From | To | Actor | Auto? | Guards |
| --- | --- | --- | --- | --- | --- |
| `open_exception_review` | `awaiting_routing`, `awaiting_district_review`, `awaiting_red_review`, `invited`, `active_pathway`, `awaiting_staff_review`, `background_check` | `red_exception_review` | system, `credentialing_manager`, or `red` | Auto or human | Store `prior_workflow_state`. Copy configured sensitive keys into `exception_case_payloads` and strip them from staff DTOs. |
| `red_clear_exception_to_district` | `red_exception_review` | `awaiting_district_review` | `red` | Human | District assigned; create `make_contact_if_needed` task. Does not restart GA. |
| `red_clear_exception_to_routing` | `red_exception_review` | `awaiting_routing` | `red` | Human | District not yet assigned. |
| `red_clear_exception_to_red_review` | `red_exception_review` | `awaiting_red_review` | `red` | Human | DD already complete (`prior_workflow_state` was `awaiting_red_review` or later intake). |
| `red_clear_exception_to_invited` | `red_exception_review` | `invited` | `red` | Human | GA approvals complete; insert `application_invites`. |
| `red_clear_exception_resume` | `red_exception_review` | `prior_workflow_state` if that state is post-invite | `red` | Human | For exceptions opened during pathway/background. |
| `red_decline_exception` | `red_exception_review` | `declined` | `red` | Human | Reason is Layer C (c), not shown to committee/Advocate/DD. |
| `claim_invite` | `invited` | `active_pathway` | Applicant (invite token) | Human (then auto state change) | `application_invites.token_hash` valid, unexpired, unconsumed; `people.user_id` still null then set; snapshot published `requirement_set` if not already snapped. |
| `nudge_unclaimed_invite` | `invited` | `invited` | System (`process_sla_timers`) | **Automatic** | 3 calendar days after invite if unconsumed; idempotency key `nudge:{invite_id}:{day}`. |
| `assign_advocate` | `invited` or later non-terminal | same | `credentialing_manager` or `red` | Human | Config `advocate_assignable_after_state` (default `invited`). Sets `advocate_user_id`. |
| `submit_pathway_package` | `active_pathway` | `awaiting_staff_review` | Applicant or system | Auto when `evaluateGate(..., 'pathway').canAdvance` | See evaluator: `submitted` counts only for `form_submission` and `assessment`; `reference` / `background_check` require `complete`. Idempotent. |
| `return_to_pathway` | `awaiting_staff_review` | `active_pathway` | `credentialing_manager` | Human | May reopen specific submissions. |
| `complete_staff_review` | `awaiting_staff_review` | `background_check` | `credentialing_manager` | Human | Pathway + staff-review gates complete. Doctrine `did_not_pass` must have been handled (notify RED; Open Question 24). Major SoF/Official Statements/Standards concerns → `open_exception_review` instead. |
| `send_to_staff_review` | `active_pathway` | `awaiting_staff_review` | `credentialing_manager` | Human | Manual send without waiting for auto-advance. |

#### Background through credential

| Action | From | To | Actor | Auto? | Guards |
| --- | --- | --- | --- | --- | --- |
| `record_background_status` | `background_check` | `background_check` | `credentialing_manager` | Human | Status in {requested, email_sent, completed, flagged, waived, not_required}. Not a Layer A change unless the next two actions. |
| `complete_background_to_interview` | `background_check` | `ready_for_interview` | `credentialing_manager` | Human | Status `completed` \| `waived` \| `not_required`; pre_interview gate otherwise complete; packet compiled. |
| `flag_background_to_exception` | `background_check` | `red_exception_review` | `credentialing_manager` | Human | Status `flagged`. Does not auto-decline. |
| `schedule_interview` | `ready_for_interview` | `interview_scheduled` | `interview_coordinator` | Human | `advocate_user_id` set **or** an `interview_participants` row with `panel_role = 'advocate'`. Panel composition from `workflow_settings.interview_panel` (East Manual values when M0 files them; **not** a table CHECK). Calendar out of v1. |
| `reschedule_interview` | `interview_scheduled` | `ready_for_interview` | `interview_coordinator` | Human | |
| `submit_interview_report` | `interview_scheduled` | `awaiting_regional_board` | `interview_coordinator` (config may also allow a committee participant) | Human | Form 7.0 schema (wording forthcoming). |
| `board_approve` | `awaiting_regional_board` | `awaiting_national` | `workflow_settings.board_recorder_role` (`red` or `credentialing_manager`) | Human | Vote recorded. |
| `board_deny` | `awaiting_regional_board` | `declined` | same as `board_approve` | Human | |
| `board_request_info` | `awaiting_regional_board` | `awaiting_staff_review` | same | Human | Does not restart GA. |
| `national_approve` | `awaiting_national` | `approved` | `national_administrator` or `credentialing_manager` recording National’s decision (Open Question 22) | Human | v1 may be outcome + Box link. `approvals.kind = 'national_board_of_credentials'`. |
| `national_deny` | `awaiting_national` | `declined` | same | Human | |
| `national_request_info` | `awaiting_national` | `awaiting_staff_review` | `credentialing_manager` | Human | Does not restart GA. |
| `issue_credential` | `approved` | `credentialed` | `credentialing_manager` | Human | Insert `credentials`; letter; spawn first-year requirements. |

#### Holds, archive, identity, config (some are not Layer A changes)

| Action | From | To | Actor | Auto? | Guards |
| --- | --- | --- | --- | --- | --- |
| `place_on_hold` | any non-terminal except `on_hold` | `on_hold` | `credentialing_manager` | Human | Store `prior_workflow_state`; cancel pending timers; keep history. |
| `resume_from_hold` | `on_hold` | `prior_workflow_state` | `credentialing_manager` | Human | Recreate open assignments if cancelled. Only resumes to the stored prior state. |
| `withdraw` | any pre-`credentialed` except `archived` | `withdrawn` | Applicant owner or `credentialing_manager` | Human | |
| `archive` | `withdrawn`, `declined`, `on_hold` | `archived` | `credentialing_manager` | Human | Person retained. **No “stale” pseudo-state.** Hold → archive is an explicit CM choice, not a timer. |
| `reopen_withdrawn` | `withdrawn` | last pre-terminal state, default `awaiting_routing` | `credentialing_manager` | Human | Does not create a second GA if one exists. |
| `reopen_declined` | `declined` | `awaiting_staff_review` | `credentialing_manager` | Human | Rare; reason required. |
| `open_upgrade` | (person has active `credentials`) | new application `awaiting_routing` or `active_pathway` per type | `credentialing_manager` or person | Human | `opened_reason = 'upgrade'`; at most one non-terminal application; credit `person_completions`. |
| `open_specialized` | — | `awaiting_routing` | `red` or `credentialing_manager` | Human | `opened_reason = 'specialized'`; empty requirement set. |
| `open_ordination` | — | `awaiting_red_review` or `awaiting_regional_board` per config | `red` or `regional_administrator` | Human | `opened_reason = 'ordination_recommendation'`; **no public form**. |
| `add_directed_requirement` | specialized application, any non-terminal | same | `red` | Human | Inserts `fulfillment_kind = 'red_directed'`. |
| `migrate_requirement_set` | any non-terminal | same | `credentialing_manager` | Human | Copies missing keys from a published set; does not un-complete credited work. |
| `merge_people` | n/a | n/a | `credentialing_manager` | Human | Service-role; rewrite all FKs from loser `people.id` to winner; audit; never email-join. |
| `grant_role` / `revoke_role` | n/a | n/a | `credentialing_manager` (region, cannot self-promote to National), `regional_administrator` (region), `national_administrator` (all) | Human | Inserts/ends `role_assignments`. CHECKs on scope enforced. |
| `record_inquiry` | n/a | n/a | `credentialing_manager` | Human | Inserts `inquiries` on `people` (create person if needed). **No Layer A state.** |

No actor may set an arbitrary state from a dropdown. That is a CMC anti-pattern we are not copying (`current_stage` was protected from the browser for the same reason).

### Exception branch (divorce/remarriage and other configured exceptions)

Current East process: divorce/remarriage requires an initial interview with RED **before** formal application/pathway. After RED approval, notify DD to make contact if needed.

Software encoding:

1. Exception **triggers** are workflow configuration bound to form field keys / requirement keys (not `if (page === 'ga')` in the UI). When the packaged GA schema includes a marital/exception field set, those keys are registered. Until the field set arrives, the trigger table exists empty except for a staff action `open_exception_review`.
2. Layer C status `additional_red_review_required` is visible to DD, Advocate, Interview Committee, Interview Coordinator, and Applicant as a **status badge only**. `exception_kind` is **not** in those APIs.
3. Layer C payload (b) lives only on `exception_case_payloads`. Layer C notes (c) are `internal_notes.visibility = 'sensitive_exception'`. Visible to applicant (own submitted answers), CM, RED, National — never DD / Advocate / committee / coordinator / doctrinal reviewer.
4. **Redaction contract (M1, before GA field set exists):** `form_templates.sensitive_json_paths text[]` lists JSON paths that are Layer C (b). On submit:
   1. Evaluate `exception_triggers`.
   2. Copy matching path values into `exception_case_payloads.sensitive_payload`.
   3. Replace those keys in any **staff-visible** form DTO with `{"redacted": true}`. The stored `form_submissions.answers` may retain the applicant’s answers for the owner and for CM/RED via a privileged reader — DD/Advocate/committee **never** SELECT raw `answers`. They receive `form_submissions_redacted` (view or server projection) that applies the template’s `sensitive_json_paths`.
   4. Until M0 packages the field set, `sensitive_json_paths` is empty and triggers are inactive — the contract and tests (DD cannot read a planted `$.marital` key) still ship in M1 so an unredacted SELECT cannot be added later by accident.
5. **Interview packet assembler** is a server function `assemble_interview_packet(application_id)` with an **allow-list** (not a denylist): display names, workflow state, Layer C **status badge only**, required-reference *existence*, interview report form, ordinary notes. It does not include `form_submissions.answers` wholesale, `exception_case_payloads`, `assessment_reviews`, `reference_responses`, `background_checks` reports, or `board_deliberation` notes.
6. Default workflow config `exception_before_district_review = true` matches today’s “RED interview before formal pathway.” After a `red_clear_exception_*` action:
   - writes `exception_cases.status = cleared`
   - creates a DD task `make_contact_if_needed` if a district is assigned
   - resumes per the named action (`…_to_district` / `…_to_routing` / `…_to_red_review` / `…_to_invited` / `…_resume`)
7. An exception discovered later (application, waiver, Sit Waiver if applicable, staff review of Statement of Faith / Official Statements / Ministerial Standards “major concerns → RED”) uses `open_exception_review` and the same Layer C permissions. It does not restart Getting Acquainted.

### District-correction flow (not a new lifecycle)

```
awaiting_district_review
    │
    ├─ CM selects a different district
    ├─ pending review_assignment for wrong DD → status=cancelled, cancelled_reason='district_correction'
    ├─ audit_events action=reassign_district
    ├─ new review_assignment for correct DD, due_at = now + 3 business days
    └─ workflow_state remains awaiting_district_review
```

Applicant, GA answers, and application number are unchanged.

### SLA automations (automatic, idempotent, not state changes unless noted)

Hosted as **Netlify Scheduled Functions** under `netlify/functions/jobs/` (KD-19). Single entry `process_sla_timers` runs every hour, uses `transition_idempotency` keys, skips Saturday/Sunday for business-day math. Holiday calendar is Open Question 17.

| Timer | Behavior | Producer |
| --- | --- | --- |
| DD review 3 **business** days | If assignment still `pending`, notify RED (and CM). Do not auto-approve. | `process_sla_timers` → email + `tasks` row; idempotency key `dd_sla:{assignment_id}` |
| Invite unclaimed 3 **calendar** days | Re-send pathway invitation. Stay in `invited`. | `process_sla_timers` → `nudge_unclaimed_invite` |
| Doctrine unsatisfactory | Notify RED; may `open_exception_review` only if staff so acts — do not auto-decline. | Scoring API, not the cron |

### Post-credential lifecycle (architecture-ready; Phase 1 may only issue the record)

While `workflow_state = credentialed`, Layer B continues on a `first_year_onboarding` requirement set (mentor, mentor email, added to database, ceremony, welcome package, Zoom welcome, mid-year follow-up, mentor form, regional use form) and, later, annual `renewal` cycles (tithe compliance, MVP participation, renewal fees). These do **not** move the person back to `draft_intake`.

Upgrades: a **new** `credential_applications` row on the **same** `people` id, targeting Certified or Ordination. The person remains `credentialed` on the existing `credentials` row. Constraint: at most one non-terminal application per person at a time.

### Sequence: Getting Acquainted → routing → DD → RED → invite (with exception)

```mermaid
sequenceDiagram
    autonumber
    actor Applicant
    participant API as Server functions
    participant DB as Postgres
    actor CM as Credentialing Manager
    actor DD as District Director
    actor RED as RED

    Applicant->>API: submit_getting_acquainted (schema version N)
    API->>DB: ALWAYS insert new people (never attach by email)
    API->>DB: application display_id, form_submissions locked + version row
    API->>DB: copy sensitive_json_paths into exception_case_payloads; redact staff DTO
    API->>DB: workflow_state = awaiting_routing
    API->>DB: suggest region/district from rules (nullable)
    API-->>CM: task: confirm routing; duplicate-match suggestions (not auto-merge)

    alt CM confirms with blocking exception
        CM->>API: confirm_routing_with_exception
        API->>DB: application.district_id set (authoritative for this case)
        API->>DB: people.district_id = last-confirmed home
        API->>DB: exception_cases.status only; payload on exception_case_payloads
        API->>DB: workflow_state = red_exception_review
        Note over DD,Applicant: Badge visible: Additional RED Review Required<br/>Reason NOT sent to DD / Advocate / committee
        RED->>API: red_clear_exception_to_district (after interview)
        API->>DB: exception cleared; task DD make_contact_if_needed
        API->>DB: workflow_state = awaiting_district_review
        API->>DB: review_assignment for DD, due 3 business days
    else No blocking exception
        CM->>API: confirm_routing_to_district(region, district)
        API->>DB: applicant-supplied church/state remain hints only
        API->>DB: workflow_state = awaiting_district_review
        API->>DB: review_assignment for DD, due 3 business days
    end

    alt Wrong DD
        CM->>API: reassign_district
        API->>DB: cancel pending assignment; audit; new DD assignment
        Note over Applicant: Getting Acquainted is NOT reopened
    end

    DD->>API: dd_approve (within or after SLA)
    API->>DB: workflow_state = awaiting_red_review
    RED->>API: red_approve_intake
    API->>DB: workflow_state = invited
    API->>Applicant: Pathway Invitation email (Resend)
    API->>Applicant: Pastoral Notification to senior pastor (Resend)
    Note over CM: Advocate assignable after configured state (default: invited)
    Applicant->>API: claim_invite (application_invites token_hash)
    API->>DB: consume invite; people.user_id set iff still null
    API->>DB: snapshot published requirement_set; workflow_state = active_pathway
```

---

## Core ERD / Data Model

### Principles

- UUID primary keys everywhere. `display_id` (`OBE-2026-0147`) is unique and not a FK target.
- One canonical `people` row. Applications, documents, credentials, notes, and communications attach to it.
- Auth identity is a separate table keyed to `auth.users`.
- Explicit columns for workflow, routing, and statuses. JSONB is allowed for **schema-driven form answers** and form template definitions — not for workflow, roles, or scores.
- Migrations from day one (`supabase/migrations/`), not run-once SQL files.

### ERD (logical)

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ REGIONS : "has five"
    ORGANIZATIONS ||--o{ ROLE_ASSIGNMENTS : "national scope"
    REGIONS ||--o{ DISTRICTS : contains
    DISTRICTS ||--o{ CHURCHES : contains
    REGIONS ||--o{ CHURCHES : "also region-level"
    REGIONS ||--o{ ROLE_ASSIGNMENTS : "regional scope"
    DISTRICTS ||--o{ ROLE_ASSIGNMENTS : "district scope"

    USER_ACCOUNTS ||--o| PEOPLE : "may claim"
    USER_ACCOUNTS ||--o{ USER_IDENTITIES : "v1 unused"
    USER_ACCOUNTS ||--o{ ROLE_ASSIGNMENTS : has
    ROLES ||--o{ ROLE_ASSIGNMENTS : "granted as"

    PEOPLE ||--o{ PERSON_AFFILIATIONS : "current + history"
    CHURCHES ||--o{ PERSON_AFFILIATIONS : "church home"
    REGIONS ||--o{ PERSON_AFFILIATIONS : "regional home"
    DISTRICTS ||--o{ PERSON_AFFILIATIONS : "district home"

    PEOPLE ||--o{ CREDENTIAL_APPLICATIONS : files
    PEOPLE ||--o{ CREDENTIALS : holds
    PEOPLE ||--o{ DOCUMENTS : owns
    PEOPLE ||--o{ PERSON_COMPLETIONS : "lifetime work"
    PEOPLE ||--o{ INQUIRIES : "pre-GA notes"

    CREDENTIAL_TYPES ||--o{ CREDENTIAL_APPLICATIONS : "applied for"
    CREDENTIAL_TYPES ||--o{ CREDENTIALS : "issued as"
    CREDENTIAL_TYPES ||--o{ REQUIREMENT_SETS : "has versions"

    REQUIREMENT_SETS ||--o{ REQUIREMENTS : contains
    CREDENTIAL_APPLICATIONS ||--|| APPLICATION_REQUIREMENT_SETS : "snapshot"
    APPLICATION_REQUIREMENT_SETS ||--o{ APPLICATION_REQUIREMENTS : copies
    REQUIREMENTS ||--o{ APPLICATION_REQUIREMENTS : "source"

    CREDENTIAL_APPLICATIONS ||--o{ FORM_SUBMISSIONS : "answers"
    FORM_TEMPLATES ||--o{ FORM_SUBMISSIONS : "versioned by"
    FORM_SUBMISSIONS ||--o{ FORM_SUBMISSION_VERSIONS : "immutable snapshots"
    CREDENTIAL_APPLICATIONS ||--o{ REVIEW_ASSIGNMENTS : "queued"
    CREDENTIAL_APPLICATIONS ||--o{ EXCEPTION_CASES : "may have"
    EXCEPTION_CASES ||--o| EXCEPTION_CASE_PAYLOADS : "Layer C b"
    CREDENTIAL_APPLICATIONS ||--o{ APPLICATION_INVITES : "claim tokens"
    CREDENTIAL_APPLICATIONS ||--o{ TRANSITION_IDEMPOTENCY : "replay store"
    CREDENTIAL_APPLICATIONS ||--o{ REFERENCE_REQUESTS : "collects"
    CREDENTIAL_APPLICATIONS ||--o{ ASSESSMENTS : "includes"
    CREDENTIAL_APPLICATIONS ||--o{ INTERVIEWS : "may have"
    CREDENTIAL_APPLICATIONS ||--o{ APPROVALS : "records"
    CREDENTIAL_APPLICATIONS ||--o{ BACKGROUND_CHECKS : "tracks"
    CREDENTIAL_APPLICATIONS ||--o{ TASKS : "work"
    CREDENTIAL_APPLICATIONS ||--o{ INTERNAL_NOTES : "annotates"
    CREDENTIAL_APPLICATIONS ||--o{ PAYMENTS : "fees"

    PEOPLE ||--o{ MESSAGE_THREADS : "participates"
    CREDENTIALS ||--o{ RENEWALS : "annual"
    PEOPLE ||--o{ AUDIT_EVENTS : "subject of"
    USER_ACCOUNTS ||--o{ AUDIT_EVENTS : "actor"

    REFERENCE_REQUESTS ||--o| REFERENCE_RESPONSES : "confidential"
    ASSESSMENTS ||--o{ ASSESSMENT_RESPONSES : "essays"
    ASSESSMENTS ||--o{ ASSESSMENT_REVIEWS : "human + optional AI"
    INTERVIEWS ||--o{ INTERVIEW_PARTICIPANTS : "panel"
    INTERVIEWS ||--o| INTERVIEW_REPORTS : "form 7.0"
```

### Identity and org

Hierarchy (conceptual and physical):

```
Open Bible Churches (organization)
  └── Region  (five rows: East, Pacific, Central, Mountain Plains, Southeast)
        └── District
              └── Church
                    └── Person / Minister
```

A person is **not** a child of a Region. A person has current and historical affiliations. An application is administered by one Region. A credential belongs to the person.

```sql
create table organizations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,     -- 'open_bible_churches'
  name text not null,            -- 'Open Bible Churches'
  kind text not null default 'denomination'
    check (kind in ('denomination'))
);

-- Five Open Bible Regions. Seed all five in PR-02. Only East is onboarded in v1.
create table regions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  code text not null unique,          -- 'east' | 'pacific' | 'central' | 'mountain_plains' | 'southeast'
  name text not null,                 -- 'Open Bible East', ...
  application_display_prefix text not null,  -- East: 'OBE'. Do not invent other prefixes until those Regions onboard.
  is_active boolean not null default true,
  is_onboarded boolean not null default false, -- East true in v1; others exist but are not operating in-app yet
  created_at timestamptz not null default now()
);

create table districts (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references regions (id),
  code text not null,
  name text not null,
  is_active boolean not null default true,
  unique (region_id, code)
);

-- First-class church. Intake may still capture a free-text name until a directory row exists.
create table churches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  region_id uuid references regions (id),
  district_id uuid references districts (id),
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Auth profile. PK = auth.users.id. Not the minister record.
create table user_accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  status text not null default 'active'
    check (status in ('active', 'disabled')),
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Unused in v1. Present so federation is not a dead end (no email join).
create table user_identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references user_accounts (id) on delete cascade,
  provider text not null,          -- 'supabase' | future 'cmc' | 'sso'
  provider_subject text not null,
  unique (provider, provider_subject)
);

create table people (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references user_accounts (id) on delete set null,
  organization_id uuid not null references organizations (id), -- Open Bible Churches; not a Region
  legal_name text not null default '',
  preferred_name text not null default '',
  email text,                  -- contact, NOT a join key
  phone text,
  mailing_address jsonb,       -- schema-driven; exact GA fields forthcoming
  home_church_name text,       -- intake hint until churches.id exists
  church_id uuid references churches (id), -- current church, nullable
  pastor_name text,            -- intake hint
  pastor_email text,           -- intake hint
  ministry_affiliation text,   -- intake hint
  -- CURRENT home only (denormalized). History is person_affiliations.
  -- Null until CM confirm_routing / later affiliation change. Not identity.
  region_id uuid references regions (id),
  district_id uuid references districts (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Current + historical Region / District / Church. Moving Regions closes the
-- current row and inserts a new one. Never insert a second people row.
create table person_affiliations (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people (id),
  organization_id uuid not null references organizations (id),
  region_id uuid references regions (id),
  district_id uuid references districts (id),
  church_id uuid references churches (id),
  starts_at date not null default current_date,
  ends_at date,
  is_current boolean not null default true,
  change_reason text not null default 'confirm_routing'
    check (change_reason in (
      'confirm_routing', 'reassign_district', 'region_transfer',
      'church_change', 'staff_correction', 'other'
    )),
  changed_by uuid references user_accounts (id),
  created_at timestamptz not null default now()
);

create unique index one_current_affiliation_per_person
  on person_affiliations (person_id) where is_current;

-- Pre-GA phone inquiry hook. No Layer A state. Open Question 14 remains: v1 may skip the UI.
create table inquiries (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people (id),
  recorded_by uuid references user_accounts (id),
  notes text not null default '',
  occurred_at timestamptz not null default now()
);

-- Suggestion only. CM still confirms. Do not copy CMC region-as-profile-string.
create table routing_rules (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references regions (id),
  district_id uuid references districts (id),
  match_kind text not null check (match_kind in ('state', 'zip_prefix', 'church_id')),
  match_value text not null,
  unique (match_kind, match_value)
);

create table roles (
  key text primary key,
  -- applicant, advocate, district_director, red, credentialing_manager,
  -- doctrinal_reviewer, interview_committee, interview_coordinator,
  -- regional_administrator, national_administrator
  name text not null
);

-- Examples (scope is required):
--   credentialing_manager + region=East
--   district_director + region=East + district=Ohio
--   red + region=East
--   regional_administrator + region=East
--   national_administrator + organization=Open Bible Churches, region null
create table role_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references user_accounts (id) on delete cascade,
  role_key text not null references roles (key),
  organization_id uuid not null references organizations (id),
  region_id uuid references regions (id),
  district_id uuid references districts (id),
  starts_at date not null default current_date,
  ends_at date,                   -- null = current
  granted_by uuid references user_accounts (id),
  created_at timestamptz not null default now(),
  constraint role_scope_check check (
    case role_key
      when 'national_administrator' then region_id is null and district_id is null
      when 'district_director' then region_id is not null and district_id is not null
      when 'red' then region_id is not null and district_id is null
      when 'credentialing_manager' then region_id is not null and district_id is null
      when 'regional_administrator' then region_id is not null and district_id is null
      when 'interview_coordinator' then region_id is not null and district_id is null
      when 'doctrinal_reviewer' then region_id is not null
      when 'advocate' then region_id is not null
      when 'interview_committee' then false  -- never granted as a regional wildcard; assignment is interview_participants only
      else false
    end
  )
);
```

v1 seeds **one** `organizations` row (Open Bible Churches) and **all five** `regions` rows. East has `is_onboarded = true` and `application_display_prefix = 'OBE'`. Pacific, Central, Mountain Plains, and Southeast exist as real tenants (`is_onboarded = false`) so a second Region is an onboarding flag, not a migration. District rows for East are **seeded from the East office list when provided** — this document does not invent district names. Official Region display names, if they differ from CMC’s East / Pacific / Central / Mountain Plains / Southeast, are an Open Question — codes above match the CMC `_regions.js` map already used as a *suggestion helper*. `routing_rules` for state→district remain an Open Question; state→**region** can be seeded from CMC’s `cmc_region_for_state` / `_regions.js` as suggestion only.

Privilege protection (CMC `protect_cmc_profile_privileges` analogue): browser inserts on `user_accounts` cannot set roles; `role_assignments` are service-role only.

### Applications, types, display IDs

```sql
create table credential_types (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  -- specialized_ministerial_license
  -- ministerial_license          -- East pipeline alias: Level 1
  -- certified_ministerial_license -- East pipeline alias: Level 2
  -- ordination
  name text not null,
  pipeline_alias text,            -- 'Level 1', 'Level 2', ...
  doctrine_pass_percent numeric(5,2),  -- East config 70.00 / 80.00; null if N/A; source=east_process
  applicant_may_self_start boolean not null default true,
  -- ordination: false (regional recommendation, not a public application)
  -- specialized: false (staff/RED opens the case)
  is_active boolean not null default true
);

create table application_number_sequences (
  region_id uuid not null references regions (id),
  year int not null,
  last_value int not null default 0,
  primary key (region_id, year)
);

create table credential_applications (
  id uuid primary key default gen_random_uuid(),
  display_id text not null unique,         -- East v1: OBE-2026-0147 from regions.application_display_prefix
  person_id uuid not null references people (id),
  credential_type_id uuid not null references credential_types (id),
  region_id uuid references regions (id),  -- AUTHORITATIVE for this case (CM)
  district_id uuid references districts (id),
  suggested_region_id uuid references regions (id),
  suggested_district_id uuid references districts (id),
  workflow_state text not null
    check (workflow_state in (
      'draft_intake', 'awaiting_routing', 'awaiting_district_review',
      'awaiting_red_review', 'red_exception_review', 'invited',
      'active_pathway', 'awaiting_staff_review', 'background_check',
      'ready_for_interview', 'interview_scheduled', 'awaiting_regional_board',
      'awaiting_national', 'approved', 'credentialed',
      'on_hold', 'withdrawn', 'declined', 'archived'
    )),
  prior_workflow_state text,
  requirement_set_id uuid,                 -- snapshot FK
  opened_reason text not null default 'initial'
    check (opened_reason in ('initial', 'upgrade', 'ordination_recommendation', 'specialized', 'reopen')),
  advocate_user_id uuid references user_accounts (id),
  interview_coordinator_user_id uuid references user_accounts (id),
  submitted_getting_acquainted_at timestamptz,
  invited_at timestamptz,
  credentialed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index one_open_application_per_person
  on credential_applications (person_id)
  where workflow_state not in ('credentialed', 'withdrawn', 'declined', 'archived');

-- Staff “where is this minister?” without a screen inventory.
create view person_summaries as
select
  p.id as person_id,
  p.legal_name,
  p.user_id,
  p.region_id as home_region_id,
  p.district_id as home_district_id,
  a.id as active_application_id,
  a.display_id as active_display_id,
  a.workflow_state,
  a.credential_type_id,
  c.id as active_credential_id,
  c.status as credential_status,
  exists (
    select 1 from exception_cases e
    where e.application_id = a.id
      and e.status = 'additional_red_review_required'
  ) as additional_red_review_required
from people p
left join lateral (
  select * from credential_applications ca
  where ca.person_id = p.id
    and ca.workflow_state not in ('withdrawn', 'declined', 'archived')
  order by case when ca.workflow_state = 'credentialed' then 1 else 0 end,
           ca.updated_at desc
  limit 1
) a on true
left join lateral (
  select * from credentials cr
  where cr.person_id = p.id and cr.status = 'active'
  order by cr.issued_on desc
  limit 1
) c on true;

create table application_invites (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references credential_applications (id),
  email text not null,                 -- delivery address, NOT a join key
  token_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table transition_idempotency (
  key text primary key,
  application_id uuid references credential_applications (id),
  action text not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);
```

**Routing authority:** `credential_applications.region_id` / `district_id` are authoritative **for that credentialing case** (which Region is administering it). `people.region_id` / `district_id` / `church_id` are current **home** affiliation, written only by `confirm_routing_*`, `reassign_district*`, and `change_affiliation` (which also inserts `person_affiliations`). Pipeline lists filter on the **application** Region, never “all applicants.” Pre-routing, application `district_id` is NULL — DD predicates must reject NULL (see RLS).

A Region transfer after credentialing updates affiliation history. It does **not** rewrite closed applications or issued credentials. Open applications do not silently follow a move (Open Question 27).

Display ID allocation (server-side, transactional, **America/New_York**), per administering Region:

```sql
select last_value + 1 from application_number_sequences
  where region_id = :application_region_id
    and year = extract(year from (now() at time zone 'America/New_York'))
  for update;
-- format regions.application_display_prefix || '-' || year || '-' || lpad(n::text, 4, '0')
-- East: OBE-2026-0147. Do not hardcode 'OBE' in application code.
```

Do not put `OBE` (or any Region prefix) in `id`.

Auth trigger (PR-02): on `auth.users` insert, insert `user_accounts` and a `user_identities` row `(provider = 'supabase', provider_subject = new.id)`. Magic link is the v1 default (password optional). `claim_invite` validates `token_hash`, consumes the invite, and sets `people.user_id` only if still null.

### Requirements (see also the engine section)

```sql
create table requirement_sets (
  id uuid primary key default gen_random_uuid(),
  credential_type_id uuid not null references credential_types (id),
  scope text not null check (scope in ('national', 'regional')),
  region_id uuid references regions (id),  -- null iff national
  version int not null,
  status text not null check (status in ('draft', 'published', 'archived')),
  doctrine_pass_percent numeric(5,2),  -- snapshot of type default at publish; SET WINS after publish
  notes text,
  constraint requirement_set_scope_check check (
    (scope = 'national' and region_id is null)
    or (scope = 'regional' and region_id is not null)
  ),
  unique (credential_type_id, scope, region_id, version)
);

create table requirements (
  id uuid primary key default gen_random_uuid(),
  requirement_set_id uuid not null references requirement_sets (id) on delete cascade,
  requirement_key text not null,  -- stable across versions: 'discipleship_1', 'pastoral_reference', ...
  fulfillment_kind text not null check (fulfillment_kind in (
    'form_submission', 'document_upload', 'reference', 'assessment',
    'module', 'staff_review', 'background_check', 'interview',
    'approval', 'waiver', 'payment', 'external_status', 'red_directed', 'task'
  )),
  gate text not null,             -- 'intake' | 'pathway' | 'pre_interview' | 'issuance' | 'first_year' | 'renewal'
  is_required boolean not null default true,
  blocks_progress boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,  -- e.g. { "reference_type": "pastoral" }
  -- Who may change this row (KD-29). Distinct from documentation provenance.
  authority text not null check (authority in ('national', 'regional', 'applicant')),
  -- Where we learned it. A Region must not silently alter authority='national'.
  source text not null default 'east_process'
    check (source in ('national_manual', 'east_process', 'open_question')),
  position int not null default 0,
  unique (requirement_set_id, requirement_key)
);

create table application_requirement_sets (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references credential_applications (id),
  source_set_id uuid references requirement_sets (id),
  source_scope text not null check (source_scope in ('national', 'regional')),
  source_version int not null,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references user_accounts (id),
  unique (application_id, source_scope)
);

create table application_requirements (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references credential_applications (id) on delete cascade,
  requirement_key text not null,
  fulfillment_kind text not null,
  gate text not null,
  is_required boolean not null,
  blocks_progress boolean not null,
  authority text not null check (authority in ('national', 'regional', 'applicant')),
  status text not null default 'not_started'
    check (status in (
      'not_started', 'in_progress', 'waiting_on_third_party',
      'submitted', 'complete', 'waived', 'not_applicable', 'failed'
    )),
  credited_from_completion_id uuid,  -- upgrade credit
  metadata jsonb not null default '{}'::jsonb,
  unique (application_id, requirement_key)
);

-- Person-level completions so upgrades do not duplicate Discipleship 1, etc.
create table person_completions (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people (id),
  requirement_key text not null,
  completed_at timestamptz not null,
  source_application_id uuid references credential_applications (id),
  evidence jsonb not null default '{}'::jsonb,
  unique (person_id, requirement_key)
);
```

Specialized Ministerial License: publish a **national** requirement set that contains **zero** default `requirements`. RED adds `red_directed` rows to `application_requirements` with `authority = 'applicant'` for that application only. Regional overlays may add Region-specific directed keys; they still cannot invent a national default set.

### Forms, documents, references, assessments

Form **wording is not in this document**. Templates are versioned JSON Schema (+ UI schema) loaded from `forms/`.

```sql
create table form_templates (
  id uuid primary key default gen_random_uuid(),
  form_key text not null,
  -- getting_acquainted, application, waiver_exception, sit_waiver,
  -- interview_report, uniquely_you, ...
  version int not null,
  status text not null check (status in ('draft', 'published', 'archived')),
  json_schema jsonb not null,     -- placeholder {} until packaged
  ui_schema jsonb not null default '{}'::jsonb,
  sensitive_json_paths text[] not null default '{}',  -- Layer C (b) paths; empty until M0
  unique (form_key, version)
);

create table form_submissions (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people (id),
  application_id uuid references credential_applications (id),
  form_template_id uuid not null references form_templates (id),
  status text not null check (status in ('draft', 'submitted', 'reopened')),
  answers jsonb not null default '{}'::jsonb,  -- keys from schema; no invented questions
  submitted_at timestamptz,
  reopened_at timestamptz,
  reopened_by uuid references user_accounts (id),
  reopen_reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table form_submission_events (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references form_submissions (id) on delete cascade,
  actor_user_id uuid references user_accounts (id),
  action text not null check (action in ('submitted', 'reopened')),
  reason text not null default '',
  created_at timestamptz not null default now()
);

-- Immutable answers snapshot. Live form_submissions.answers is current only.
-- Do not copy doctrine scores or reference responses into this table.
create table form_submission_versions (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references form_submissions (id) on delete cascade,
  answers jsonb not null,
  status text not null,
  recorded_at timestamptz not null default now(),
  actor_user_id uuid references user_accounts (id)
);

create table documents (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people (id),
  application_id uuid references credential_applications (id),
  kind text not null,  -- photo, transcripts, ministerial_resume, ins_green_card, trak1_report, packet, letter, other
  storage_bucket text not null default 'credentialing-uploads',
    -- applicant docs: credentialing-uploads / {auth.uid()}/{person_id}/{application_id}/{document_id}/{filename}
    -- background reports: credentialing-restricted / {person_id}/{application_id}/{document_id}/{filename}
    --   (no authenticated Storage policies on credentialing-restricted)
  storage_path text not null,
  mime_type text not null,
  byte_size int not null,
  original_filename text not null,
  uploaded_by uuid references user_accounts (id),
  created_at timestamptz not null default now()
);

create table reference_requests (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references credential_applications (id),
  person_id uuid not null references people (id),
  reference_type text not null check (reference_type in (
    'pastoral', 'employer', 'individual_1', 'individual_2', 'denominational'
  )),
  referee_name text not null,
  referee_email text not null,
  token_hash text unique,
  token_expires_at timestamptz,
  status text not null default 'requested'
    check (status in ('requested', 'email_sent', 'received', 'expired', 'revoked')),
  requested_at timestamptz not null default now(),
  email_sent_at timestamptz,
  email_error text
);

create table reference_responses (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references reference_requests (id),
  submitted_at timestamptz not null default now(),
  is_affirming boolean,          -- pastoral policy requirement
  recommendation text,
  response jsonb not null        -- schema-driven; staff-only
);

-- CMC: revoke all on pastoral references from anon, authenticated.
-- Same here for reference_responses.

create table assessments (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references credential_applications (id),
  assessment_key text not null default 'doctrinal',
  template_version int not null,
  status text not null default 'ungraded'
    check (status in ('ungraded', 'submitted', 'in_review', 'did_not_pass', 'passed'))
);

create table assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_key text not null,
  template_version int not null,
  position int not null,
  prompt text not null,          -- forthcoming; do not invent
  scoring_key jsonb not null default '{}'::jsonb
);

create table assessment_responses (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments (id) on delete cascade,
  question_id uuid not null references assessment_questions (id),
  essay_text text not null
);

create table assessment_reviews (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments (id) on delete cascade,
  question_id uuid references assessment_questions (id),
  reviewer_id uuid references user_accounts (id),
  official_score numeric(6,3),     -- 1–7 per essay, or rolled-up percent on the summary row
  suggested_score numeric(6,3),    -- AI later; never copied automatically
  suggested_rationale text,
  comments text,                   -- staff-only
  created_at timestamptz not null default now()
);
```

Known form keys from current East process (schemas placeholder until packaged):

| Key | Current # | Notes |
| --- | --- | --- |
| `getting_acquainted` | 1 | Field set forthcoming |
| `application` | 2 | Field set forthcoming |
| `uploads` | 2.1 | photo, transcripts, ministerial résumé, INS/Green Card if applicable |
| `pastoral_reference` | 3.1 | Required affirming for Ministerial and Certified |
| `employer_reference` | 3.2 | Collected; required flag via config |
| `individual_reference_1` | 3.3 | Collected |
| `individual_reference_2` | 3.4 | Collected |
| `denominational_reference` | 3.5 | Collected |
| `doctrinal_assessment` | 4.0 | 8 essays, 1–7 keys; formula unknown |
| `waiver_exception` | — | Sensitive; Layer C |
| `sit_waiver` | 6.0 | **Nature unknown** — placeholder template |
| `interview_report` | 7.0 | Field set forthcoming |
| `uniquely_you` | Pathwright | **Nature unknown** — `external_status` or placeholder form |

Upload limits (reuse CMC verified rules unless East later tightens): photo JPEG/PNG/WebP/HEIC/HEIF ≤ 25 MB; résumé/transcripts PDF/DOC/DOCX ≤ 15 MB. Server verifies stored object size and MIME before attaching (`application-submit.js` `validateStoredUpload`).

### Reviews, interviews, background, decisions, credentials

```sql
create table review_assignments (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references credential_applications (id),
  kind text not null check (kind in (
    'district_review', 'red_review', 'red_exception_review',
    'doctrinal_review', 'staff_review', 'board_vote', 'national'
  )),
  assignee_user_id uuid references user_accounts (id),
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'cancelled')),
  due_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancelled_reason text,
  created_at timestamptz not null default now()
);

create table exception_cases (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references credential_applications (id),
  person_id uuid not null references people (id),
  exception_kind text not null,  -- staff/CM/RED/National only; never in DD/Advocate/committee DTOs
  status text not null check (status in (
    'additional_red_review_required', 'cleared', 'declined'
  )),
  trigger_source text not null,  -- 'form_key.field', 'staff', 'system'
  -- NO sensitive_payload column. Layer C (b) is exception_case_payloads only.
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references user_accounts (id)
);

create table exception_case_payloads (
  exception_case_id uuid primary key references exception_cases (id) on delete cascade,
  sensitive_payload jsonb not null
);
revoke all on exception_case_payloads from anon, authenticated;

create table interviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references credential_applications (id),
  scheduled_at timestamptz,
  location text,
  status text not null default 'scheduled'
);

create table interview_participants (
  id uuid primary key default gen_random_uuid(),
  interview_id uuid not null references interviews (id) on delete cascade,
  user_id uuid references user_accounts (id),
  panel_role text not null check (panel_role in (
    'advocate', 'regional_board_member', 'credentialed_minister', 'coordinator', 'other'
  ))
);

create table interview_reports (
  id uuid primary key default gen_random_uuid(),
  interview_id uuid not null unique references interviews (id),
  form_submission_id uuid references form_submissions (id),
  submitted_at timestamptz
);

create table background_checks (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references credential_applications (id),
  person_id uuid not null references people (id),
  provider text not null default 'trak1',
  status text not null check (status in (
    'requested', 'email_sent', 'completed', 'flagged', 'waived', 'not_required'
  )),
  provider_reference text,       -- not raw report JSON
  report_document_id uuid references documents (id),
  invited_at timestamptz,
  completed_at timestamptz
  -- Do not store raw vendor payload. Prefer status + approved report file.
);

create table approvals (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references credential_applications (id),
  kind text not null check (kind in (
    'district', 'red_intake', 'red_exception', 'doctrine',
    'regional_board', 'national_board_of_credentials', 'issuance'
  )),
  decision text not null check (decision in ('approved', 'denied', 'returned', 'more_info')),
  decided_by uuid references user_accounts (id),
  decided_at timestamptz not null default now(),
  summary text,                  -- non-sensitive
  deliberation_note_id uuid      -- optional FK to internal_notes (board_deliberation)
);

create table credentials (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people (id),  -- lifetime; not cloned on Region move
  credential_type_id uuid not null references credential_types (id),
  application_id uuid references credential_applications (id),
  -- Region that issued / administered the case. Not "the only Region that may see this person."
  region_id uuid references regions (id),
  district_id uuid references districts (id),
  credential_number text,        -- only if East/National already issue numbers; do not invent
  status text not null check (status in (
    'active', 'filed', 'inactive', 'terminated', 'superseded'
  )),
  issued_on date not null,
  superseded_by uuid references credentials (id),
  created_at timestamptz not null default now()
);

create table renewals (
  id uuid primary key default gen_random_uuid(),
  credential_id uuid not null references credentials (id),
  year int not null,             -- East cycle: March
  tithe_compliant boolean,
  mvp_participating boolean,
  fee_payment_id uuid,
  status text not null default 'not_started'
    check (status in ('not_started', 'in_progress', 'complete', 'lapsed')),
  unique (credential_id, year)
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people (id),
  application_id uuid references credential_applications (id),
  kind text not null check (kind in ('application_fee', 'renewal_fee', 'other')),
  provider text,                 -- unknown in v1
  provider_reference text,
  amount_cents int,
  status text not null check (status in ('unpaid', 'paid', 'waived', 'refunded')),
  recorded_by uuid references user_accounts (id),
  occurred_at timestamptz
);
```

`filed` / `inactive` / `terminated` are mentioned in the Open Bible Manual bylaws index (Divorce and Remarriage sits beside them). Exact transition rules into those credential statuses are **policy** — do not invent them in software. Store the statuses so a later policy encoding has a column to use.

### Tasks, communications, notes, audit

```sql
create table tasks (
  id uuid primary key default gen_random_uuid(),
  application_id uuid references credential_applications (id),
  person_id uuid references people (id),
  assignee_user_id uuid references user_accounts (id),
  kind text not null,  -- dd_review, red_sla_notice, invite_nudge, make_contact_if_needed, trak1_invite, ...
  title text not null,
  due_at timestamptz,
  status text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  created_at timestamptz not null default now()
);

create table message_threads (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people (id),
  application_id uuid references credential_applications (id),
  subject text not null,
  visibility text not null default 'ordinary'
    check (visibility in ('ordinary', 'advocate_visible'))
  -- Sensitive exception, doctrine, background, and board topics are internal_notes, not messages.
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references message_threads (id) on delete cascade,
  sender_user_id uuid references user_accounts (id),
  body text not null,
  created_at timestamptz not null default now()
);

create table email_outbox (
  id uuid primary key default gen_random_uuid(),
  template_key text not null,
  to_email text not null,
  person_id uuid references people (id),
  application_id uuid references credential_applications (id),
  provider_message_id text,
  status text not null,
  created_at timestamptz not null default now()
);

create table rate_limit_events (
  id bigint generated always as identity primary key,
  actor_key text not null,       -- user id or IP
  action text not null,
  created_at timestamptz not null default now()
);
-- No browser policies (CMC cmc_rate_limit_events).

create table internal_notes (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people (id),
  application_id uuid references credential_applications (id),
  visibility text not null check (visibility in (
    'ordinary',                  -- staff operational notes
    'advocate_visible',          -- mentoring
    'sensitive_exception',       -- Layer C (c)
    'doctrinal_review',
    'background_check',
    'board_deliberation'
  )),
  body text not null,
  author_id uuid references user_accounts (id),
  created_at timestamptz not null default now()
);

create table audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references user_accounts (id),
  person_id uuid references people (id),
  application_id uuid references credential_applications (id),
  entity_type text not null,
  entity_id uuid,
  action text not null,
  from_state text,
  to_state text,
  payload jsonb not null default '{}'::jsonb,  -- no secrets, no raw background data
  created_at timestamptz not null default now()
);
```

Notes are append-only from the browser. Edits, if ever allowed, are service-role and audited. `audit_events` are insert-only.

### Seed credential-type configuration (policy already stated)

| `code` | Doctrine threshold | Self-start | Default requirement set |
| --- | --- | --- | --- |
| `specialized_ministerial_license` | not invented | no | **empty published set (zero rows)**; RED-directed rows only. Specialized is **not** on the national “Types of Ministerial Credentials” list at `/connect/credentials`; East pipeline still tracks it (`source = east_process`). |
| `ministerial_license` | 70% (`source = east_process`) | yes (after invite) | Keys in the catalog below |
| `certified_ministerial_license` | 80% (`source = east_process`) | no (upgrade) | Keys in the catalog below |
| `ordination` | n/a | no | Regional recommendation + Board of Credentials / National committee (East: Box + Sheila). **No public application form** (`source = national_manual`). |

**Winner rule for doctrine percent:** national sets may leave `doctrine_pass_percent` null. East overlay sets store 70 / 80. Snapshot copies the **regional** percent when present, else the national percent, else the type default. After snapshot, **the application’s copied value wins**. Other onboarded Regions set their own overlay; they do not inherit East’s numbers.

Pathwright lesson mapping waits on M0. Keys below are taken only from the Credentialing Manual / national competency lists already cited, plus East collection practice (five references, uploads). National Certified rows East has not packaged are `source = open_question` and `is_required = false` until George Williams confirms East packaging — they are **not** dropped, and they are **not** silently required.

Map into `authority` when seeding: `source = national_manual` → `authority = national` (national set). `source = east_process` → `authority = regional` (East overlay). `source = open_question` stays inactive until classified. Do not put East-only packaging into the national set just because East is first.

#### Seed `requirement_key` catalog

Specialized: published set with **zero rows**.

**Ministerial License (Level 1)**

| requirement_key | fulfillment_kind | gate | is_required | blocks_progress | source |
| --- | --- | --- | --- | --- | --- |
| `getting_acquainted` | form_submission | intake | true | true | east_process |
| `application_form` | form_submission | pathway | true | true | east_process |
| `photo` | document_upload | pathway | true | false | east_process |
| `transcripts` | document_upload | pathway | true | true | east_process |
| `ministerial_resume` | document_upload | pathway | true | true | east_process |
| `ins_green_card` | document_upload | pathway | false | false | east_process |
| `application_fee` | payment | pathway | true | true | east_process |
| `discipleship_1` | module | pathway | true | true | national_manual |
| `discipleship_2` | module | pathway | true | true | national_manual |
| `open_bible_orientation` | module | pathway | true | true | national_manual |
| `doctrinal_assessment` | assessment | pathway | true | true | east_process |
| `pastoral_reference` | reference | pathway | true | true | national_manual |
| `employer_reference` | reference | pathway | false | false | east_process |
| `individual_reference_1` | reference | pathway | false | false | east_process |
| `individual_reference_2` | reference | pathway | false | false | east_process |
| `denominational_reference` | reference | pathway | false | false | east_process |
| `waiver_exception` | waiver | pathway | false | true | east_process |
| `sit_waiver` | form_submission | pathway | false | false | open_question |
| `uniquely_you` | external_status | pathway | false | false | open_question |
| `staff_review_manual_items` | staff_review | pathway | true | true | east_process |
| `background_check` | background_check | pre_interview | true | true | east_process |
| `interview` | interview | pre_interview | true | true | east_process |
| `regional_board_approval` | approval | issuance | true | true | east_process |
| `national_approval` | approval | issuance | true | true | national_manual |

Doctrine `doctrinal_assessment` uses `requirement_sets.doctrine_pass_percent = 70`. `submitted` is enough to leave the pathway gate (staff grades in `awaiting_staff_review`); `complete` (passed) is required before `complete_staff_review` may fire.

**Certified Ministerial License (Level 2)** — same intake/refs/uploads/background/interview/approvals as ministerial, plus:

| requirement_key | fulfillment_kind | gate | is_required | blocks_progress | source |
| --- | --- | --- | --- | --- | --- |
| `discipleship_1` | module | pathway | true | true | national_manual |
| `discipleship_2` | module | pathway | true | true | national_manual |
| `ot_studies` | module | pathway | true | true | national_manual |
| `nt_studies` | module | pathway | true | true | national_manual |
| `hermeneutics` | module | pathway | true | true | national_manual |
| `homiletics` | module | pathway | true | true | national_manual |
| `church_administration` | module | pathway | true | true | east_process |
| `church_finance` | module | pathway | true | true | east_process |
| `leadership` | module | pathway | true | true | east_process |
| `open_bible_orientation` | module | pathway | true | true | national_manual |
| `doctrinal_assessment` | assessment | pathway | true | true | east_process (80%) |
| `coaching` | module | pathway | false | false | open_question |
| `proven_leadership_experience` | staff_review | pathway | false | false | open_question |
| `custom_prescribed` | red_directed | pathway | false | false | open_question |
| `homiletics_custom_prescribed` | red_directed | pathway | false | false | open_question |

National Certified page lists Coaching, Proven Leadership Experience, “custom-prescribed,” and “Homiletics plus custom-prescribed.” Those four are seeded as **open_question / not required** until East packaging is confirmed. Do not invent them as required.

**Ordination**

| requirement_key | fulfillment_kind | gate | is_required | blocks_progress | source |
| --- | --- | --- | --- | --- | --- |
| `three_years_fruitful_ministry` | staff_review | issuance | true | true | national_manual |
| `relational_attitudinal_leadership_integrity` | staff_review | issuance | true | true | national_manual |
| `regional_recommendation` | approval | issuance | true | true | national_manual |
| `national_board_of_credentials_approval` | approval | issuance | true | true | national_manual |

**First-year onboarding** (on the credential, not a new application; `source = east_process` from the Level 1 Ministers sheet): `mentor`, `mentor_email`, `added_to_database`, `ceremony`, `welcome_package`, `zoom_welcome`, `mid_year_follow_up`, `mentor_form`, `regional_use_form`. All `gate = first_year`. Required flags wait on M0 if the sheet’s “required” vs “tracked” distinction is unclear.

**Renewals** (`gate = renewal`, East March cycle, `source = east_process`): `tithe_compliance`, `mvp_participation`, `renewal_fee`.

---

## Role / RLS Permission Matrix

Authorization is **server-side + Postgres RLS**. The UI may hide buttons; hiding is not the control.

### Roles

| Role key | Scope | Typical East holder |
| --- | --- | --- |
| *(applicant)* | Own `people` row via `user_id` | Not a `role_assignments` row; access is ownership |
| `advocate` | Assigned applications only | New Credentialed Ministers Advocate |
| `district_director` | One district | DD |
| `red` | One region | Regional Executive Director |
| `credentialing_manager` | One region (East v1) | East CM |
| `doctrinal_reviewer` | Region or specified assignments | Staff who score essays |
| `interview_committee` | Assigned interview only | Panel members |
| `interview_coordinator` | Region | Assignable; not hardcoded “Pastor Josh” |
| `regional_administrator` | One region | Regional admin (may overlap RED) |
| `national_administrator` | Organization (Open Bible Churches); `region_id` null | National — one account, all five Regions |

A user may hold multiple dated assignments (DD + credentialed minister; CM + doctrinal reviewer).

### Helper (Postgres)

NULL is **not** a wildcard. National is a separate function. DD requires a non-null application district that equals the assignment district. Unscoped RED/CM/coordinator rows cannot exist (`role_scope_check`).

```sql
create or replace function public.role_is_current(ra role_assignments)
returns boolean
language sql
immutable
as $$
  select ra.starts_at <= current_date
     and (ra.ends_at is null or ra.ends_at >= current_date);
$$;

create or replace function public.user_is_national_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from role_assignments ra
    where ra.user_id = auth.uid()
      and ra.role_key = 'national_administrator'
      and public.role_is_current(ra)
      and ra.region_id is null and ra.district_id is null
  );
$$;

-- p_region_id / p_district_id are the RESOURCE's scope, never omitted to mean "all".
create or replace function public.user_has_role(
  p_role text,
  p_region_id uuid,
  p_district_id uuid default null
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_role = 'national_administrator' then public.user_is_national_admin()
    when p_role = 'district_director' then exists (
      select 1 from role_assignments ra
      where ra.user_id = auth.uid()
        and ra.role_key = 'district_director'
        and public.role_is_current(ra)
        and p_district_id is not null
        and ra.district_id is not distinct from p_district_id
        and ra.region_id is not distinct from p_region_id
    )
    when p_role in (
      'red', 'credentialing_manager', 'regional_administrator',
      'interview_coordinator', 'doctrinal_reviewer', 'advocate'
    ) then exists (
      select 1 from role_assignments ra
      where ra.user_id = auth.uid()
        and ra.role_key = p_role
        and public.role_is_current(ra)
        and p_region_id is not null
        and ra.region_id is not distinct from p_region_id
    )
    else false
  end;
$$;

create or replace function public.is_application_owner(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from credential_applications a
    join people p on p.id = a.person_id
    where a.id = p_application_id
      and p.user_id = auth.uid()
  );
$$;

grant execute on function public.user_has_role(text, uuid, uuid) to authenticated;
grant execute on function public.user_is_national_admin() to authenticated;
grant execute on function public.is_application_owner(uuid) to authenticated;
-- transition_application remains revoked from anon, authenticated (service role only).
```

Regression tests (pgTAP, **PR-02**, not deferred to PR-11):

- DD A must not see district B.
- Application with `district_id IS NULL` (pre-routing) is **CM-only**; no DD `user_has_role('district_director', region, NULL)` returns true.
- Unscoped RED/CM insert fails `role_scope_check`.
- National admin with a non-null `region_id` fails the check.
- East `credentialing_manager` SELECT of a Pacific `credential_applications` row **fails**. UI hiding is not a passing test.
- East DD SELECT of another East district **fails**.
- National admin SELECT of East and Pacific rows **succeeds** (cross-region is a National function, not a regional admin with a missing filter).
- `role = credentialing_manager` with `region_id` null cannot be inserted.

Server functions (CMC `requireUser` / `requireLeader` analogue) still check JWT + `role_assignments` before privileged writes. RLS is not the only gate.

**Interview committee / coordinator application access** is **only** via `interview_participants` or a `review_assignments` row of kind `doctrinal_review` / `staff_review`. Never `user_has_role('interview_committee', region)` — that role is not grantable as a wildcard (`role_scope_check` rejects it).

### Visibility matrix

Legend: **Y** = yes; **S** = status / existence only; **O** = own data; **A** = assigned records only; **R** = redacted DTO (sensitive keys stripped); **P** = interview packet allow-list; **—** = no.

Coordinator column is first-class (KD-22). Committee and coordinator share Layer C (b)(c) / scores / Trak-1 / board denials.

| Resource | Applicant | Advocate | DD | RED | CM | Doctrinal reviewer | Interview committee | Interview coordinator | Regional admin | National admin |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Own profile / GA / application **redacted** answers | O (full own) | — | R district | Y region | Y region | R assigned | P | P + schedule queue | R region | Y |
| Pipeline list | own | assigned | district (`district_id` NOT NULL) | region | region | assigned queue | assigned interview | region schedule queue | region | all |
| Workflow state | Y | Y | Y | Y | Y | Y | Y | Y | Y | Y |
| Exception **status** (Layer C a) via `exception_case_status` view | S | S | S | Y | Y | S | S | S | S | Y |
| Exception **payload** (Layer C b) `exception_case_payloads` | O via service fn | — | — | Y | Y | — | — | — | — | Y |
| Exception **notes** (Layer C c) | — | — | — | Y | Y | — | — | — | — | Y |
| Confidential reference **status** | S | — | S | Y | Y | — | — | S | S | Y |
| Confidential reference **response** | — | — | — | Y | Y | — | — | — | — | Y |
| Doctrine numeric scores / reviewer comments | — | — | — | Y | Y | Y | — | — | — | Y |
| Doctrine applicant-facing outcome | accepted / staff message | — | — | Y | Y | Y | — | — | — | Y |
| Background **status** | S | — | S | Y | Y | — | — | S | S | Y |
| Background **report** (`credentialing-restricted`) | — | — | — | Y as needed | Y | — | — | — | — | Y |
| Board deliberation notes | — | — | — | Y | Y | — | — | — | Open Q 25 | Y |
| Ordinary operational notes | — | — | district | region | region | assigned | — | region | region | all |
| Advocate-visible notes / threads | Y own | Y | — | Y | Y | — | — | — | Y | Y |
| Invite / claim / upload own docs | Y | — | — | — | Y (support) | — | — | — | — | Y |
| Confirm routing / reassign district | — | — | — | — | Y | — | — | — | Y | Y |
| DD approve/decline | — | — | Y own district | — | `cm_override_dd_*` | — | — | — | — | Y |
| RED approve / exception review | — | — | — | Y | — | — | — | — | — | Y |
| `schedule_interview` / `submit_interview_report` | — | — | — | — | — | — | report if config | Y | — | Y |
| Assign Advocate | — | — | — | Y | Y | — | — | — | Y | Y |
| Issue credential / record National outcome | — | — | — | — | Y | — | — | — | Y | Y |
| Publish **national** requirement sets | — | — | — | — | — | — | — | — | — | Y (v1: seeded, no editor) |
| Publish **regional** overlay sets | — | — | — | — | Y own Region | — | — | — | Y own Region | Y |
| Weaken / delete a national requirement | — | — | — | — | — | — | — | — | — | Y only; v1 has no editor |
| Grant roles | — | — | — | — | region, no self-National | — | — | — | region | all |

Advocate **does not** get confidential references, sensitive exception notes, background-check details, doctrinal reviewer notes/scores, or leadership-only decisions unless a later explicit grant. Default is deny.

Regional admin vs board deliberation notes is **Open Question 25**. Until answered, Regional admin does **not** SELECT `internal_notes` where `visibility = 'board_deliberation'`.

### Table-by-table RLS

Postgres RLS is row-level. **There is no column-level RLS.** Confidential fields live on **split tables** revoked from `anon`/`authenticated`. Writes to workflow, scores, roles, references, exceptions, and notes go through service-role functions (no INSERT/UPDATE/DELETE policies for `authenticated` on those tables).

`exception_cases` has **no** `sensitive_payload` column. Advocate/DD/committee/coordinator/applicant SELECT the view `exception_case_status` (`id, application_id, person_id, status, created_at, resolved_at`) — not `exception_kind`.

| Table | `authenticated` SELECT | INSERT/UPDATE/DELETE | Notes |
| --- | --- | --- | --- |
| `user_accounts` | own row | none (trigger on `auth.users`) | |
| `user_identities` | none | none | service role |
| `people` | owner, or staff who can see at least one of the person’s applications under the application policy | none | no raw marital fields on this table |
| `inquiries` | CM/RED/National of home region | none | |
| `organizations`, `regions`, `districts`, `roles`, `credential_types` | all authenticated | none | churches: authenticated may read active rows |
| `churches` | all authenticated (active) | none | |
| `person_affiliations` | same as `people` | none | history visible to CM/RED/RA/National of **current or historical** region via service-role reads; RLS: current home region staff + National + owner |
| `role_assignments` | own rows; National all; CM/RA own region | none | never an unscoped admin |
| `credential_applications` | owner; National; CM/RED/RA of `region_id`; DD **only if** `district_id is not null` and matches; Advocate if `advocate_user_id`; coordinator if region + role; committee **only** via `interview_participants` | none | pre-routing (`district_id` null) is CM/RED/RA/National only |
| `person_summaries` | same as `people` | n/a view | Layer C badge boolean only |
| `review_assignments` | assignee, or staff who can see the application | none | |
| `application_invites` | none | none | hash only; claim via function |
| `transition_idempotency` | none | none | |
| `requirement_sets` / `requirements` | published rows to authenticated; drafts to CM/National | none | |
| `application_requirement_sets` / `application_requirements` | same as parent application | none | |
| `person_completions` | owner + CM/RED/National of home region | none | |
| `form_templates` | published | none | includes `sensitive_json_paths` |
| `form_submissions` | **owner only** among `authenticated`. Staff do **not** SELECT this table. | none | |
| `form_submissions_redacted` (view) | DD/Advocate/committee/coordinator/doctrinal per application access | n/a | `answers` with `sensitive_json_paths` replaced by `{"redacted": true}` |
| `form_submission_events` / `_versions` | owner; CM/RED/National via function (versions may contain sensitive keys — **revoke authenticated**, service-role reader for CM/RED only) | none | revoke `form_submission_versions` from `authenticated` |
| `documents` | owner for `credentialing-uploads`; staff metadata if they can see the application. Rows with bucket `credentialing-restricted` **revoked** from `authenticated` | none | |
| `reference_requests` | owner sees type/status/referee_name, not token_hash (hide via view `reference_request_status`); staff status as matrix | none | |
| `reference_responses` | **revoke all** from anon, authenticated | none | |
| `assessments` | owner sees `status` mapped to applicant-facing outcome only (view); staff as matrix | none | |
| `assessment_questions` | authenticated (prompts, not keys if keys are staff-only — keep `scoring_key` revoked via split `assessment_scoring_keys` if needed) | none | |
| `assessment_responses` | owner (own essays); doctrinal/CM/RED/National | none | |
| `assessment_reviews` | **revoke all** from anon, authenticated | none | |
| `exception_cases` | CM/RED/National (includes `exception_kind`). Others: **no table SELECT** | none | |
| `exception_case_status` (view) | owner, Advocate, DD, committee, coordinator, doctrinal, RA | n/a | status only |
| `exception_case_payloads` | **revoke all** from anon, authenticated | none | |
| `interviews` / `interview_participants` / `interview_reports` | participants, coordinator (region), CM/RED/National | none | |
| `background_checks` | owner + DD + Advocate + committee + coordinator: **status view without** `provider_reference` / `report_document_id`. Full table: CM/RED/National | none | split `background_check_status` view |
| `approvals` | same as application, `summary` only | none | |
| `credentials` / `renewals` / `payments` | owner + CM/RED/RA/National of region | none | |
| `tasks` | assignee + CM/RED | none | |
| `message_threads` / `messages` | participants; Advocate only if `visibility = 'advocate_visible'` | none | no sensitive visibilities |
| `email_outbox` | none | none | |
| `rate_limit_events` | **revoke all** | none | actor_key is user UUID **or IP** (public GA cannot copy CMC `_rate-limit.js` as-is) |
| `internal_notes` | split by `visibility`: `ordinary` as matrix; `advocate_visible` as matrix; `sensitive_exception` / `doctrinal_review` / `background_check` / `board_deliberation` **revoke authenticated** | none | |
| `audit_events` | staff who can see the application; owner sees non-sensitive actions | none | payload never includes secrets |
| `workflow_settings` / `exception_triggers` / `routing_rules` | CM/RA/National | none | |

```sql
revoke all on exception_case_payloads from anon, authenticated;
revoke all on reference_responses from anon, authenticated;
revoke all on assessment_reviews from anon, authenticated;
revoke all on form_submission_versions from anon, authenticated;
revoke all on rate_limit_events from anon, authenticated;
revoke all on application_invites from anon, authenticated;
revoke all on transition_idempotency from anon, authenticated;

create view exception_case_status as
  select id, application_id, person_id, status, created_at, resolved_at
  from exception_cases;
-- Grant SELECT on the view to authenticated; policy: owner or application-visible staff.
-- Never expose exception_kind on this view.

create policy applications_select on credential_applications
for select using (
  public.is_application_owner(id)
  or public.user_is_national_admin()
  or public.user_has_role('credentialing_manager', region_id)
  or public.user_has_role('red', region_id)
  or public.user_has_role('regional_administrator', region_id)
  or public.user_has_role('interview_coordinator', region_id)
  or (
    district_id is not null
    and public.user_has_role('district_director', region_id, district_id)
  )
  or (advocate_user_id = auth.uid())
  or exists (
    select 1 from interview_participants ip
    join interviews i on i.id = ip.interview_id
    where i.application_id = credential_applications.id
      and ip.user_id = auth.uid()
  )
  or exists (
    select 1 from review_assignments ra
    where ra.application_id = credential_applications.id
      and ra.assignee_user_id = auth.uid()
      and ra.status <> 'cancelled'
      and ra.kind in ('doctrinal_review', 'staff_review')
  )
);
```

pgTAP for Layer C (PR-05, with exception tables): plant `$.marital` on a GA submit; assert DD SELECT on `form_submissions` fails; assert DD SELECT on `form_submissions_redacted` has `{"redacted": true}`; assert DD cannot SELECT `exception_case_payloads`; assert Advocate can SELECT `exception_case_status` and cannot SELECT `exception_cases.exception_kind`.

### Storage

Two private buckets:

| Bucket | Path | `authenticated` policies |
| --- | --- | --- |
| `credentialing-uploads` | `{auth.uid()}/{person_id}/{application_id}/{document_id}/{filename}` | INSERT/SELECT/UPDATE/DELETE only when `(storage.foldername(name))[1] = auth.uid()::text` **and** folder `[2]` equals a `people.id` whose `user_id = auth.uid()` |
| `credentialing-restricted` | `{person_id}/{application_id}/{document_id}/{filename}` | **None.** Staff signed URLs from service-role functions after CM/RED/National check. |

Server verifies stored object size and MIME before attaching (`application-submit.js` `validateStoredUpload`). Applicant upload paths must `startsWith(`${userId}/`)`. Do not treat `person_id` as `auth.uid()`.

---

## Requirements / Rules-Engine Design

### Four configuration planes (do not mix)

| Plane | Examples | Who changes | Versioned? |
| --- | --- | --- | --- |
| **National policy** | Credential types; competencies Open Bible requires nationally; pastoral reference required for Ministerial/Certified; ordination has no public application; specialized has no default set | National only. v1: seeded from source material; **no policy editor**. A Region cannot UPDATE/DELETE these rows. | Yes — `requirement_sets` where `scope = 'national'` |
| **Regional requirement / workflow** | East Getting Acquainted packaging; extra collected references; DD 3-business-day SLA; East doctrine 70/80 scoring config; invite nudge | CM / Regional admin **of that Region**, with audit. Applies only inside the Region. | Yes — `requirement_sets` where `scope = 'regional'` and `workflow_settings.region_id` |
| **Applicant-specific** | RED-directed Specialized keys; waivers; extra work on one pathway | RED / CM on that application | Rows on `application_requirements` with `authority = 'applicant'` |
| **Applicant data** | Answers, uploads, scores, decisions, exception payload | Applicants and staff through explicit actions | Immutable submissions + audit |

```sql
create table workflow_settings (
  id uuid primary key default gen_random_uuid(),
  region_id uuid references regions (id), -- null = national default; Region row overrides
  key text not null,
  value jsonb not null
);
-- NULL≠NULL in a UNIQUE pair, so use partial indexes instead of UNIQUE (region_id, key).
create unique index workflow_settings_national_key on workflow_settings (key) where region_id is null;
create unique index workflow_settings_region_key on workflow_settings (region_id, key) where region_id is not null;
```

Lookup: Region setting if present, else national default (`region_id` null). East v1 stores East keys on the East row. Other Regions do not inherit East SLAs just because East went first.

National requirement rows (`authority = 'national'`) are **not** writable by regional roles, including East CM. Snapshot merge (below) is the only way a regional application receives them.

Documented keys (East v1 **regional** defaults; do not copy onto other Regions at onboard):

| key | default | Notes |
| --- | --- | --- |
| `exception_before_district_review` | `true` | East process |
| `dd_sla_business_days` | `3` | Skip Sat/Sun; holidays OQ 17 |
| `invite_nudge_calendar_days` | `3` | |
| `advocate_assignable_after_state` | `invited` | OQ 21 |
| `void_dd_on_reassign` | `false` | OQ 16; requires `void_dd_approval_and_reassign` |
| `board_recorder_role` | `red` | Not a separate role |
| `interview_panel` | `{ "advocate": 1, "regional_board_member": 2, "credentialed_minister": 1 }` | **Unverified** East Manual claim; M0 must cite the section. Not a table CHECK. |
| `national_handoff` | `box_and_email_sheila` | OQ 8 |

Software must not invent policy keys. If a guard is needed and policy is silent, it is an Open Question, not a default.

### Credential type → required work

On `claim_invite`, `open_upgrade`, `open_specialized`, or `open_ordination`, the server **merges** into the application snapshot:

1. The current published **national** set for that credential type (`scope = 'national'`).
2. The current published **regional** overlay for the administering Region (`scope = 'regional'`, that `region_id`), if any.
3. Any applicant-specific rows already attached (`authority = 'applicant'`).

Copy into `application_requirement_sets` (one row per source_scope) + `application_requirements`. Same `requirement_key` in both national and regional: **national wins** on `is_required` / `blocks_progress`. A regional overlay may **add** keys or collect additional optional work; it may not un-require a national key. Thin published sets — including Specialized with zero national rows — exist from M1 PR-05 so claim does not depend on the M2 evaluator UI. Master edits after snapshot do not mutate the copy.

v1 East overlay may contain East packaging (`getting_acquainted`, extra reference types, uploads, 70/80 as East scoring). Those overlay rows are `authority = 'regional'` even when East is the only onboarded Region — they must not be stored as if they were the national set.

Gate machine (Layer B) vs workflow (Layer A):

```
intake gate complete  ──guards──► confirm_routing / dd_approve / red_approve_intake
pathway gate complete ──guards──► submit_pathway_package
pre_interview gate    ──guards──► schedule_interview
issuance gate         ──guards──► issue_credential
first_year / renewal  ── no Layer A change; tasks on the credential
```

A page must not hard-code “if Certified, show Homiletics.” It renders `application_requirements` for the current person.

### Evaluation interface

```ts
type RequirementStatus =
  | 'not_started' | 'in_progress' | 'waiting_on_third_party'
  | 'submitted' | 'complete' | 'waived' | 'not_applicable' | 'failed';

interface RequirementSnapshot {
  requirementKey: string;
  fulfillmentKind: string;
  gate: 'intake' | 'pathway' | 'pre_interview' | 'issuance' | 'first_year' | 'renewal';
  isRequired: boolean;
  blocksProgress: boolean;
  status: RequirementStatus;
}

interface Evaluation {
  gate: RequirementSnapshot['gate'];
  blockingIncomplete: RequirementSnapshot[];
  canAdvance: boolean;
}

function isSatisfiedForGate(r: RequirementSnapshot): boolean {
  if (['complete', 'waived', 'not_applicable'].includes(r.status)) return true;
  // Staff-reviewable kinds may leave the pathway gate once the applicant has submitted.
  // Third-party kinds stay blocking until complete (or waived / n/a).
  if (r.status === 'submitted' && (r.fulfillmentKind === 'form_submission' || r.fulfillmentKind === 'assessment')) {
    return true;
  }
  return false;
}

function evaluateGate(reqs: RequirementSnapshot[], gate: Evaluation['gate']): Evaluation {
  const inGate = reqs.filter(r => r.gate === gate && r.isRequired && r.blocksProgress);
  const blockingIncomplete = inGate.filter(r => !isSatisfiedForGate(r));
  return { gate, blockingIncomplete, canAdvance: blockingIncomplete.length === 0 };
}
```

Doctrine:

```ts
interface DoctrineConfig {
  passPercent: number;          // 70 or 80 from requirement set
  essayScaleMin: 1;
  essayScaleMax: 7;
  percentFormulaKey: string;    // versioned; formula TBD — do not hardcode
}

function officialOutcome(percent: number, cfg: DoctrineConfig): 'passed' | 'did_not_pass' {
  return percent >= cfg.passPercent ? 'passed' : 'did_not_pass';
}
```

Applicant API returns `{ outcome: 'accepted' }` or a staff-approved unsatisfactory message — never `{ percent: 72 }`.

Unsatisfactory → notify RED (task + email). Do not auto-transition to `declined`.

`complete_staff_review` additionally requires `doctrinal_assessment` in `{complete, waived, not_applicable}` — `submitted` / `in_review` / `did_not_pass` block issuance-side staff completion. Doctrine lives on the **pathway** gate for applicant submit, and on the staff checklist for `complete_staff_review`.

Tests: pastoral `reference` still `waiting_on_third_party` ⇒ `evaluateGate(pathway).canAdvance === false`. All blocking forms submitted + required refs complete ⇒ exactly one `submit_pathway_package` (idempotent). Ungraded doctrine ⇒ pathway may advance; `complete_staff_review` refused.

### Prior work survives upgrades

When opening an upgrade application (`opened_reason = 'upgrade'`):

1. Snapshot the published set for the **target** credential type (Certified, etc.).
2. For each `requirement_key`, if `person_completions` has a row, set `application_requirements.status = 'complete'` and `credited_from_completion_id`.
3. Doctrine: credit **only if** stored official percent ≥ **new** threshold. 75% ministerial pass does **not** satisfy Certified 80%. That is configuration comparison, not a new policy.
4. National Certified page: “None – if previously satisfactorily completed” for some competencies — encode as the same `requirement_key` credit. Do not invent which electives are waived beyond keys already listed in the Manual/process.
5. Specialized: no keys to credit unless RED copies specific `requirement_key`s onto the application.

`person_completions` is written when a requirement reaches `complete` on any application.

### Versioning and migration

Same idea as CMC task plans (`cmc_task_plan_templates.status in draft/published/archived`, `cmc_participant_task_plans.template_version`, master changes never silently rewrite):

- Publishing set vN+1 does not touch in-flight applications on vN.
- CM action `migrate_requirement_set` copies missing keys, does not un-complete credited work, writes `audit_events`.
- Applicants cannot self-migrate.

### Exception workflows without UI hard-coding

```sql
create table exception_triggers (
  id uuid primary key default gen_random_uuid(),
  form_key text not null,
  json_path text not null,       -- e.g. '$.marital.divorce_and_remarriage'
  predicate jsonb not null,      -- { "equals": true } — bound to packaged fields
  exception_kind text not null,
  blocks_invite boolean not null default true,
  is_active boolean not null default false  -- stays false until field set is packaged
);
```

On `submit` of a form, the server evaluates active triggers. If matched: create/update `exception_cases` + copy paths into `exception_case_payloads`, then `open_exception_review` if `blocks_invite`. Staff-visible DTOs apply `form_templates.sensitive_json_paths`. UI only displays Layer C **status** from `exception_case_status`. No page contains `if (divorce) showRedBannerReason()`.

Sit Waiver (`sit_waiver`) and Uniquely You are registered as `requirement_key`s with `fulfillment_kind = 'form_submission' | 'external_status'` and **inactive** triggers until their nature is known.

### Specialized Ministerial License

- Staff/RED opens `credential_applications` with `opened_reason = 'specialized'`.
- Assigned set has no default requirements.
- RED API `add_directed_requirement(application_id, requirement_key, metadata)` inserts `fulfillment_kind = 'red_directed'`.
- Do not seed Discipleship / doctrine / orientation as implied specialized defaults.

---

## Repository / Application Structure

Dedicated private GitHub repository owned by Open Bible / Open Bible East. Working name: `open-bible-credentialing`. **Not** `CMC-Pathway/credentialing`.

```
open-bible-credentialing/
  README.md
  package.json
  netlify.toml                  # KD-19 default host (CMC pattern). Vercel is a repo-init option only.
  .github/workflows/ci.yml
  apps/
    web/                        # Vite + TypeScript, responsive
      src/
        applicant/
        staff/
        public-intake/          # Getting Acquainted (may be unauthenticated)
        shared/                 # tokens, tables, timeline — CMC visual ideas, East branding
        lib/auth.ts             # analogue of auth.js (session, no role self-assign)
  netlify/
    functions/                  # serverless API (service role only on the server)
      _auth.ts                  # requireUser, requireRole(role, region, district)
      _regions.ts               # suggest region from state (CMC _regions.js as data, not as model)
      _rate-limit.ts            # actor_key = user UUID or IP (public GA)
      _references.ts
      _requirements.ts
      _redact.ts                # sensitive_json_paths projection
      _packet.ts                # assemble_interview_packet allow-list
      transitions/
        transition-application.ts
      intake/
      pathway/
      reviews/
      doctrine/
      background/
      interviews/
      credentials/
      emails/
      jobs/
        process-sla-timers.ts   # Netlify scheduled function, hourly
  supabase/
    migrations/                 # numbered SQL from day one
      0001_extensions.sql
      0002_org_and_identity.sql
      0003_applications_workflow.sql
      0004_requirements.sql
      0005_forms_documents.sql
      0006_rls.sql
      ...
    seed/
      regions_east.sql
      credential_types.sql
      requirement_keys.sql
      synthetic_applicants.sql  # staging only
    tests/                      # pgTAP: RLS, user_has_role, Layer C redaction, transitions
  forms/
    getting_acquainted/v1.json  # placeholder until packaged
    application/v1.json
    references/...
    doctrine/v1.json            # questions forthcoming
    sit_waiver/v1.json          # unknown nature
    uniquely_you/v1.json        # unknown nature
  emails/
    pastoral-notification.html
    pathway-invitation.html
    interview-notice.html
  packages/
    shared-types/               # TS types shared by web + functions; TransitionAction generated from catalog
  tests/
    authorization.test.ts       # lands with PR-02
    transitions.test.ts
    duplicate-submissions.test.ts
    reference-tokens.test.ts
    file-restrictions.test.ts
    doctrine-score.test.ts
    reopen.test.ts
    evaluate-gate.test.ts
```

### Stack

| Layer | Choice |
| --- | --- |
| Frontend | Modern responsive web app (Vite + TypeScript). East-branded. Reuse CMC typography *ideas* (Montserrat roles, spacing scale) as `--obe-*` tokens, not a CMC CSS fork that still says `cmcHeader`. |
| Auth | Supabase Auth. Email magic link / password. Separate credentialing project. |
| DB | PostgreSQL via Supabase. **Migrations + RLS.** |
| Files | Private buckets `credentialing-uploads` and `credentialing-restricted` |
| Email | Resend; `FROM`/`reply-to` `credentials@openbibleeast.org` |
| Backend | Netlify Functions. Service role only on the server. |
| Hosting | Netlify prod + staging. Scheduled function `process_sla_timers`. Product owner may choose Vercel at repo init (KD-19). |
| Tests | `npm test` + pgTAP in CI: authorization (PR-02), transitions, duplicate submits, token expiry, MIME/size, doctrine math (once formula known), reopen, evaluateGate. |

Frontend talks to **functions** for writes. Browser Supabase client is limited to: session, own non-sensitive reads that RLS allows. Privileged tables are revoked from `authenticated` the way CMC revoked `cmc_pastoral_references`.

### SSO later (not a dead end)

- Keep `user_accounts.id = auth.users.id` in **this** project.
- `user_identities` is on the ERD and in PR-02 migrations; unused in v1 except `provider = 'supabase'`.
- `people.user_id` remains the only link from minister to login. A future CMC login maps to the same `people` row via identity, not via email match.
- Do not share this Postgres with CMC Pathway. This **is** the one credentialing Postgres for all five Regions.

---

## API / Interface Changes

There is no existing credentialing API. The v1 surface is function-based. Critical signatures:

```ts
// netlify/functions/transitions/transition-application.ts
// TransitionAction is generated from the catalog tables in this document.
// Do not maintain a hand-written partial union.
export type TransitionAction =
  | 'start_getting_acquainted'
  | 'submit_getting_acquainted'
  | 'confirm_routing_to_district'
  | 'confirm_routing_with_exception'
  | 'reassign_district'
  | 'reassign_district_pre_invite'
  | 'void_dd_approval_and_reassign'
  | 'dd_approve'
  | 'dd_decline'
  | 'cm_override_dd_approve'
  | 'cm_override_dd_decline'
  | 'red_approve_intake'
  | 'red_decline_intake'
  | 'red_return_to_district'
  | 'open_exception_review'
  | 'red_clear_exception_to_district'
  | 'red_clear_exception_to_routing'
  | 'red_clear_exception_to_red_review'
  | 'red_clear_exception_to_invited'
  | 'red_clear_exception_resume'
  | 'red_decline_exception'
  | 'claim_invite'
  | 'nudge_unclaimed_invite'
  | 'assign_advocate'
  | 'submit_pathway_package'
  | 'return_to_pathway'
  | 'complete_staff_review'
  | 'send_to_staff_review'
  | 'record_background_status'
  | 'complete_background_to_interview'
  | 'flag_background_to_exception'
  | 'schedule_interview'
  | 'reschedule_interview'
  | 'submit_interview_report'
  | 'board_approve'
  | 'board_deny'
  | 'board_request_info'
  | 'national_approve'
  | 'national_deny'
  | 'national_request_info'
  | 'issue_credential'
  | 'place_on_hold'
  | 'resume_from_hold'
  | 'withdraw'
  | 'archive'
  | 'reopen_withdrawn'
  | 'reopen_declined'
  | 'open_upgrade'
  | 'open_specialized'
  | 'open_ordination'
  | 'add_directed_requirement'
  | 'migrate_requirement_set'
  | 'merge_people'
  | 'grant_role'
  | 'revoke_role'
  | 'record_inquiry';

export interface TransitionCommand {
  applicationId: string;          // UUID, never display_id
  action: TransitionAction;
  expectedFromState: string;      // optimistic concurrency
  idempotencyKey: string;
  payload: Record<string, unknown>;
}

export interface TransitionResult {
  ok: true;
  applicationId: string;
  fromState: string;
  toState: string;
  replayed: boolean;              // idempotent hit
}

export async function transitionApplication(
  actor: { userId: string },
  cmd: TransitionCommand
): Promise<TransitionResult>;
```

Postgres implementation sketch:

```sql
create or replace function public.transition_application(
  p_application_id uuid,
  p_action text,
  p_expected_from text,
  p_idempotency_key text,
  p_payload jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec credential_applications%rowtype;
begin
  -- 1. idempotency: SELECT transition_idempotency WHERE key = p_idempotency_key
  --    if found, return stored result with replayed=true (do not require expectedFromState)
  -- 2. lock the application row
  select * into rec from credential_applications
    where id = p_application_id for update;
  if rec.workflow_state is distinct from p_expected_from then
    raise exception 'state_mismatch' using errcode = 'P0001';
  end if;
  -- 3. authorize actor via role_assignments (also checked in the function gateway)
  -- 4. evaluate guards (evaluateGate + exception_cases)
  -- 5. update workflow_state, assignments, audit_events
  --    AND insert transition_idempotency(key, application_id, action, result)
  --    in the same transaction
  -- 6. return { from, to, replayed: false }
end;
$$;

revoke all on function public.transition_application(uuid, text, text, text, jsonb)
  from anon, authenticated;
-- called only with service role from the serverless gateway
```

Tests: double-submit same key ⇒ `replayed: true`; second key with stale `expectedFromState` ⇒ `state_mismatch`. Public GA and reference submit use the same store (`application_id` nullable for pre-application rate-limited actions).

Other functions (illustrative): `submit-form`, `reopen-form` (writes `form_submission_versions` first), `upload-complete` (verify MIME/size + path prefix `userId/`), `request-reference`, `submit-reference` (token, no auth, single-use), `record-doctrine-review`, `record-background-status`, `claim-invite`, `merge-people`, `assemble-interview-packet`, `grant-role`.

Public Getting Acquainted may be unauthenticated (current Jotform is). Protect with IP rate limits + bot resistance. Duplicate-person **suggestions** for CM (email/phone/name) — never auto-merge. `merge_people` is M1.

---

## Screen-by-screen blueprint (deferred)

Screen inventory, wireframes, and page-by-page field layout are **out of scope** for this architecture package. They follow M0 (remaining form packaging) and this document.

Enough UI guidance to avoid a false start:

- Applicant: intake, invite claim, pathway home (“what is required next”), messaging.
- Staff: person record (backed by `person_summaries`: active application, credential status, Layer C badge — not a screen inventory), pipeline board (filters by Layer A state + Layer C badge), routing confirmation, DD/RED queues, exception review (RED/CM only for payload).
- No region switcher in v1. East chrome only.

---

## Alternatives Considered

### A1. Wedge credentialing into CMC Pathway

- **Pros:** One login already exists; reuse courses, pastoral-reference tokens, leader UI.
- **Cons:** CMC `candidate_profiles.account_role` is a single role; region is a string; applications are JSON blobs; run-once SQL; different product, different confidentiality, different retention. Settled decision forbids this.
- **Verdict:** Rejected. Pattern source only.

### A2. Model the product as a form builder (Jotform replacement)

- **Pros:** Fastest path to “Getting Acquainted is in our system.”
- **Cons:** Recreates the spreadsheet problem: no person lifecycle, no upgrade credit, no credential history, no owner of next action.
- **Verdict:** Rejected as the *primary* model. Forms remain schema-driven evidence.

### A3. Encode workflow only in requirement completion (no Layer A state machine)

- **Pros:** Fewer states.
- **Cons:** DD SLA, hold, district correction, National more-info, and exception badges are not “a requirement row.” Staff would fake them as fake requirements.
- **Verdict:** Rejected. Two (really three) layers.

### A4. Applicant self-selects district

- **Pros:** Less CM work.
- **Cons:** Contradicts settled routing rules; wrong-DD already happens.
- **Verdict:** Rejected. Suggestion + CM confirmation.

### A5. East-only schema (`is_east boolean`, no `regions` table)

- **Pros:** Slightly less v1 code.
- **Cons:** Guaranteed rewrite. CMC already suffered region-as-string.
- **Verdict:** Rejected. Real Organization / Region / District / Church entities; East-only **UI**.

### A8. Five independent regional databases (copy East four times)

- **Pros:** Hard isolation; each Region could hire its own host.
- **Cons:** National cannot see one credentialing picture; a minister who moves becomes two people; national requirements fork; five copies of schema and RLS. Contradicts “one platform, regional administration.”
- **Verdict:** Rejected. One Postgres, scoped `role_assignments`, RLS that fails closed across Region boundaries.

### A6. Browser writes with RLS only (no service-role functions)

- **Pros:** Fewer functions.
- **Cons:** CMC had to *remove* browser writes on applications to lock submits and protect roles. Credentialing has higher confidentiality.
- **Verdict:** Rejected for workflow, scores, references, exceptions, roles.

### A7. Auto-approve doctrine / auto-advance on Pathwright completion

- **Pros:** Less staff time.
- **Cons:** Contradicts human ownership of scores and East’s RED-notify-on-unsatisfactory path. Future AI is suggestion-only.
- **Verdict:** Rejected.

---

## Security & Privacy Considerations

### Threat model (small user base; high confidentiality)

| Threat | Severity | Mitigation |
| --- | --- | --- |
| Staff or DD reads marital/exception detail because they are “in the chain” | High | Split `exception_case_payloads`; redacted form DTOs; packet **allow-list**; no column-level RLS fiction |
| Applicant reads doctrine numbers or reference prose | High | Revoke `authenticated` on those tables; applicant-facing outcome only |
| Referee token leak / reuse | High | SHA-256 `token_hash`, expiry, single-use submit, hashed at rest (CMC `_pastoral-reference.js`) |
| Browser sets `workflow_state` or `role_key` | High | No RLS write policies; trigger analogue of `protect_cmc_profile_privileges`; service role only |
| Storage path traversal / MIME spoof | Medium | Path `{auth.uid()}/{person_id}/...`; second bucket for Trak-1; server verifies size/MIME |
| Background-check raw data retained forever | High | Status + approved PDF in `credentialing-restricted`; no vendor JSON blob; retention job (duration is Open Question — do not invent years) |
| Email flooding / GA spam | Medium | `rate_limit_events.actor_key` = user UUID **or IP**; no browser policies |
| Staging contains real ministers | High | Synthetic seed only; separate Supabase project |
| SSO later accidentally joins on email | Medium | `people.user_id` + `user_identities`; `merge_people` is a CM tool |
| Board deliberations in ordinary notes | Medium | `visibility` enum; messages cannot carry sensitive visibilities |
| Duplicate people from public GA | Medium | Always-insert `people`; CM duplicate queue; `merge_people` |

### Auth

- Individual accounts. No shared password (CMC already deleted `ADMIN_PASSWORD`).
- Roles not self-assignable.
- Public GA is the only unauthenticated write; it cannot set district or state. Always inserts `people`; never attaches.
- Invite claim uses `application_invites.token_hash`, not email match.

### Data handling

- Encryption at rest = Supabase default; in transit TLS.
- Signed URLs for staff file access, short-lived.
- Audit payload must not echo `sensitive_payload`, essay scores, or reference `response`.
- Support mailbox `credentials@openbibleeast.org` remains the human fallback; software must not put restricted files in ordinary email attachments (link to authenticated view instead).

---

## Observability

Load is small (tens of active applicants, hundreds of historical records). Optimize for **staff trust**, not throughput.

| Signal | What | Alert |
| --- | --- | --- |
| `audit_events` | Every transition, reopen, district correction, role grant | None (queryable timeline on the person) |
| `email_outbox.status` | Bounces / Resend errors | CM email if invite or DD SLA notice fails |
| `review_assignments.due_at` | DD 3-business-day breach | Produced by `process_sla_timers`; notify RED + CM |
| Function logs | `action`, `application_id`, `actor_user_id`, latency, error code | Staging noise OK; prod 5xx to CM/ops |
| `rate_limit_events` | GA / reference / email abuse | Spike on public endpoints |
| Doctrine | Count `did_not_pass` vs `passed` (staff dashboard) | No applicant-facing metric |
| Backup | Supabase PITR on | Verify restore in staging quarterly |

No PII in log lines beyond UUIDs. Do not log essay text or exception payload.

---

## Rollout Plan

Feature flags in `workflow_settings` (region-scoped): `public_ga`, `pathway_in_app`, `references_in_app`, `doctrine_in_app`, `background_tracking`, `interview_packet`, `national_handoff`, `renewals`.

### Parallel-run then cutover

1. **M0 gate:** remaining form/module packaging. No production cutover without Getting Acquainted schema.
2. **Staging:** synthetic people only. Run transition + RLS tests.
3. **Pilot (East staff):** CM/DD/RED use the pipeline overview against **shadow** records while Jotform remains system of record. No applicant logins yet.
4. **GA cutover:** flag `public_ga` — new Getting Acquainted hits this app; Jotform form unpublished. Existing in-flight Jotform rows are **not** silently imported as real PII until a CM-supervised import decision (Open Question: historical import vs freeze-and-finish in old tools).
5. **Invite/pathway cutover:** new invites stop going to Pathwright when `pathway_in_app` is on. In-flight Pathwright applicants finish there; staff records `external_status = completed` against `requirement_key`s.
6. **Sheet freeze:** once staff trust the pipeline board, the Google Sheet becomes read-only archive.
7. **Drive:** new uploads to Storage only; historical Drive folders remain until a retention decision.
8. **Rollback:** turn flags off; Jotform/Pathwright links restored. Database remains; no destructive rollback. Display IDs continue so a re-enable does not mint duplicates.

National Box + Sheila email remains until National adopts. Trak-1 remains.

---

## Risks

| Risk | Severity | Mitigation |
| --- | --- | --- |
| Form packages arrive late; engineers invent questions | High | Placeholders; M0 is a gate; this document forbids invented wording |
| Encoding workflow accidentally creates policy (e.g. auto-void DD on reassign) | High | Default to explicit CM choice; Open Questions listed |
| District list / state→district rules missing | Medium | Suggestion may be region-only (from CMC map) until East rules exist |
| Staff bypass via service-role key in the browser | High | Key only in function env; CMC already made this mistake-class visible |
| Exception status leaks reason via `exception_kind` in lists | High | Status badge copy is fixed: “Additional RED Review Required”; kind not in DD/Advocate/committee APIs |
| Duplicate people from unauthenticated GA | Medium | Always-insert; CM match queue; `merge_people`; UUID joins |
| Pathwright/Uniquely You/Sit Waiver remain undefined | Medium | **Partially closed 2026-09-15:** S.I.T. Waiver and Uniquely You identified; Pathwright orientation is eight named videos. Exact required-vs-optional per credential still M0. |
| Doctrine formula unknown | Medium | Store 1–7 per essay; percent function behind `percentFormulaKey`; tests skip until specified |
| Historical sheet data is dirty | Medium | No automatic import of messy columns; optional later cleaning |
| “Pastor Josh” hardcoded | Low | Coordinator role |
| AI scoring trusted too early | Medium | Separate columns; no UI default-copy |

---

## Source inventory (Credentialing Pathway Website info, 2026-09-15)

Folder: Desktop `Credentialing Pathway Website info`. Contains the East Manual, Pipeline sheet, a **103-page compiled credential packet** (real applicant data — **confidential; not copied here**), a second named East packet, and New Minister Orientation transcripts + Vimeo links.

Do **not** paste exam answer keys or applicant PII into the repo or this document. The packet includes SSNs, Life Benefit Plan TINs, criminal/sexual-history answers, and the doctrine exam with scored multiple-choice.

### Closed / narrowed from this folder

| Item | Finding |
| --- | --- |
| Sit Waiver (6.0) | **Secular Income Tithe Waiver (S.I.T.)**. Ministers whose income is not from ministry may request that the full 10% tithe of secular income remain in their affiliated Open Bible church. Eligibility: good standing 2 years; not a senior pastor; attend an officially affiliated cooperating church 2 years. **RED approval** (national office contacts the director). On the application as a request, not a separate mystery form. |
| Uniquely You | Third-party **Uniquely You, Inc.** profile: 4 DISC types + 16 spiritual gifts. Applicant completes an external questionnaire; a PDF report is filed in the packet. Not Pathwright-authored content. Store as `external_status` + uploaded report in `credentialing-uploads`. Do not reimplement the instrument. |
| Open Bible Orientation modules | Eight videos (captions/transcripts in the folder): Heritage & Horizons; We Believe; Governance; Partnership 1; Partnership 2; Mission Venture Plan; Global Missions; Connections. Vimeo URLs in `New Minister Video Links.docx`. |
| Getting Acquainted fields | See list below. Current Jotform lets the applicant **pick a Region from a map**. That remains a **hint**; CM still confirms (KD-7). |
| Application fields | See list below. Includes SSN / spouse SSN, Life Benefit Plan, criminal and sexual-misconduct questions, S.I.T. request, photo upload. |
| Doctrine exam | Not essays-only. Honor code (alone, no resources including Bible, do not share contents). **3-hour timer.** Multiple-choice per topic **plus** eight essays (one chosen per essay topic). Essays in this packet were scored 1–7 in-line. MC also scored (including negative marks). **Full MC keys and unused essay options are not reproduced here** (exam confidentiality). |
| Interview report | Web vs in-person; spouse present; datetime; interviewer count and names; recommendation; strongest assets; weak points; how Open Bible can assist; send to Region. |
| References | Ministerial/pastoral form and Individual form: capacity/length known; 1–10 skill ratings; Highly Recommend / recommend scale; restrictions; comments. Employer and denominational forms were **not** in this compiled packet. |
| Background consent | Application authorizes criminal, **credit**, and **driving** checks, plus FCRA notice pages in the packet. |

### Getting Acquainted (field names only)

Contact: name, email, address, phone, country of birth, date of birth, spouse name, pastor name / phone / email, **Region (map pick — hint only)**.

Narrative: pastor supportive? (Y/N); how learned about Open Bible; why interested; how long in fellowship; why seeking a credential; explain God’s call; how prepared for ministry; family’s attitude toward ministry.

Marital: current status; previous marriages? (exception trigger path).

### Application (field groups only)

- Applicant: legal name, address, phone, email, country of birth, current citizenship, DOB, **SSN**, current employer.
- Spouse: name, DOB, email, **SSN**, country of birth / citizenship.
- Dependents: ages.
- Church / spiritual: church name and address; pastor; length of membership; born again; water baptism; baptism in the Holy Spirit; pray in tongues. Conditional follow-up if Spirit baptism / tongues is no (assurance of belief, not automatic disqualification).
- Ministry: why a license matters now; current/past credentials elsewhere; discipline / dismissal / forced resignation by a religious body.
- Education: college rows (school, years, credits, degree); non-accredited education.
- Family: previous marriages (applicant and spouse); spouse attitude and role; health concerns affecting ministry; child support / non-custodial minors.
- Liability: felony/misdemeanor (excl. minor traffic); sexual misconduct involving minor or adult (listed offenses); civil liability / out-of-court settlement; employer sued because of applicant’s conduct. Preamble: yes does not automatically disqualify; false answers do.
- Substances: alcohol (if yes, explain); tobacco / recreational drugs / narcotics.
- Standards: Official Statement About Human Sexuality; Ministerial Covenant of Ethics; Official Statements.
- Doctrine affirmations: Statement of Faith; doctrines in conflict with SoF.
- References listed: senior pastor; individual references (add more).
- Life Benefit Plan: $1,500 death benefit; primary beneficiary name / address / SSN or TIN. Activates on Basic / Certified / Ordination approval.
- Legal: agree to Manual including ministerial tithe and MVP; no contract created; information correct; false information is grounds for dismissal; authorization for references; references confidential from applicant; background / credit / driving consent.
- S.I.T. Waiver request (yes/no).
- Uploads: photo not older than one year; if married, include spouse.

### Doctrine exam topics (this packet)

Essay topics (applicant chooses **one** option per topic, 8 total): Biblical Inspiration; Trinity / Nature of God; Angels and Demons; Christology & Atonement; Ecclesiology / the Church; Spirit Baptism & Spiritual Gifts; Divine Healing; Eschatology / End Times.

Multiple-choice also appears on: Biblical Inspiration; Trinity; Angels; Sin and the Fall; Christology; Soteriology; Sanctification; Ecclesiology; Water Baptism & Lord’s Supper; Spirit Baptism; Eschatology.

**Still unknown:** unused essay option wording; official scoring keys; how MC and 1–7 essays combine into 70%/80%.

### Orientation module keys (seed)

`heritage_and_horizons`, `we_believe`, `governance`, `partnership_1`, `partnership_2`, `mission_venture_plan`, `global_missions`, `connections`. These are the Open Bible Orientation content, not the full Pathwright pathway. Which are required vs staff-reviewed per credential remains Open Question 6.

---

## Open Questions

Do **not** silently resolve these in code.

1. Remaining field gaps: employer and denominational **reference form** wording (not in this packet); unused doctrine essay options; exact upload list beyond photo (transcripts/résumé/immigration appeared as files, not as labeled Jotform 2.1 in this PDF).
2. Doctrine **scoring formula**: how MC + eight 1–7 essays become a percent vs 70/80; official keys. Do not publish keys in git.
3. **Closed.** Sit Waiver = Secular Income Tithe Waiver; RED-approved; eligibility as stated above.
4. **Closed.** Uniquely You = third-party DISC + 16 spiritual gifts report; store status + PDF.
5. District Director Manual contents — DD duties beyond the 3-business-day Getting Acquainted review.
6. Which of the eight orientation videos (and other Pathwright exercises: Open Bible Manual, tithing, Covenant of Ethics, SoF, Official Statements, Ministerial Standards, Before you begin) are **required** vs staff-reviewed per credential.
7. Whether “Pastor Josh” is a named person, RED, or assignable coordinator role. (Architecture assumes assignable `interview_coordinator`.)
8. National: in-system review vs Box export for v1 (current process is Box + email Sheila).
9. Payment provider for application fee / renewals.
10. Background-check vendor API vs status tracking only (default in this design: status + report file).
11. Interview calendar integration.
12. Whether Advocates are assigned automatically or by CM. (Default: CM/RED assigns; auto-assign is a flag off.)
13. State→district suggestion rules for East (CMC has state→region only in `_regions.js` / `cmc_region_for_state`).
14. Phone inquiry: in-system or remains outside v1 (default: outside).
15. Official East district names and codes for seed data.
16. Whether district correction after DD *approval* silently voids that approval (default: no; CM must choose).
17. Business-holiday calendar for the 3-day DD SLA.
18. Historical Jotform/Sheet/Drive import vs finish-in-place.
19. Retention period for Trak-1 reports and exception payloads (do not invent a number).
20. Whether credential numbers exist and their format (do not mint `OBE-CRED-…` as policy).
21. Exact advocate-assignable approval point (default config: after `invited`).
22. Who may record National’s decision in v1 if National has no login (CM vs Regional admin).
23. Dual-credential / transfer-from-another-body flows (Manual mentions dual credentials and transfers; East process not packaged here).
24. Whether unsatisfactory doctrine always opens Layer C exception or only notifies RED (process says notify RED).
25. Whether Regional Administrator may read `board_deliberation` notes. Default until answered: **no**.
26. Exact East Manual section for interview panel composition (Advocate + ≥2 Regional Board Members + ≥1 additional credentialed minister is encoded as `workflow_settings.interview_panel`, not a table CHECK, and is **unverified** against a Manual file in this workspace).
27. If a person with an **open** application changes Regions, does the case move, stay, or require CM action? Default until answered: **CM action** (`change_affiliation` does not rewrite `credential_applications.region_id`).
28. Official display names / codes for the five Regions if they differ from CMC’s East, Pacific, Central, Mountain Plains, Southeast. Prefixes other than East `OBE` are not invented here.
29. Church directory: seed from an existing list vs create churches lazily from intake text.
30. Exact National permission set beyond “cross-region visibility + national-stage actions already in the East process.” Do not invent.
31. Whether v1 collects applicant/spouse **SSN** (and Life Benefit Plan TIN) in our database vs collecting only what Trak-1 needs, with a short retention policy. Do not invent a retention number.
32. Whether Life Benefit Plan enrollment is in-app in v1 or remains a national/paper process triggered at approval.
33. Application consent currently covers criminal **and credit and driving** checks. Confirm whether East still runs all three.

---

## References

- Open Bible Churches credentialing pages: [Apply](https://www.openbible.org/connect/credentials), [Ministerial](https://www.openbible.org/connect/credentials/ministerial), [Certified](https://www.openbible.org/connect/credentials/certified), [Ordination](https://www.openbible.org/connect/credentials/ordination), [We Believe](https://www.openbible.org/resources/training-materials/we-believe)
- Open Bible Manual (national policy source): `https://www.openbible.org/filesimages/pdf/OpenBibleManual_07302025.pdf`
- East Credentialing Manual, Pipeline spreadsheet, compiled credential packet, and New Minister Orientation transcripts: Desktop `Credentialing Pathway Website info` (2026-09-15). Field names inventoried above; applicant PII and doctrine answer keys are **not** copied into this document.
- CMC Pathway pattern source: `https://github.com/exitramp505/CMC-Pathway`
  - `README.md`, `README-SUPABASE.md`, `README-CMC-PATHWAY.md`, `TYPOGRAPHY-GUIDE.md`
  - `supabase_schema.sql`, `supabase_cmc_pathway_schema.sql`, `supabase_security_hardening.sql`, `supabase_pastoral_reference_schema.sql`, `supabase_task_plans_schema.sql`
  - `netlify/functions/_auth.js`, `_regions.js`, `_rate-limit.js`, `_pastoral-reference.js`, `application-submit.js`
  - `auth.js`, `dashboard.js`
- Support address: `credentials@openbibleeast.org`

---

## PR Plan

Each PR is independently reviewable and mergeable. PRs are smaller than milestones. M0 is a **gate**, not a PR. No time/team estimates (sequencing only). Screens stay deferred — PR-10 is a pipeline board, not a page inventory.

**M0 — Discovery (gate):** inventory remaining forms, doctrine keys, Pathwright modules, East district list. No application code.

### Foundation (M1)

| PR | Title | Files / components | Depends on | Description |
| --- | --- | --- | --- | --- |
| PR-01 | Repo scaffold, CI, env, Netlify, design tokens | `apps/web`, `netlify.toml`, `netlify/functions/_auth.ts`, CI, `--obe-*` tokens | — | Private repo, prod/staging, Supabase env pattern (CMC README), no shared admin password. Host = Netlify (KD-19). |
| PR-02 | Org, identity, RLS helpers, pgTAP, auth trigger | `organizations`, `regions` (all five), `districts`, `churches`, `user_accounts`, `user_identities`, `people`, `person_affiliations`, `inquiries`, `roles`, `role_assignments`, `user_has_role`, `tests/authorization.test.ts`, `supabase/tests/` | PR-01 | Scope CHECKs; East-cannot-see-Pacific tests; `auth.users` → `user_accounts` trigger; East onboarded; other Regions present and not onboarded. |
| PR-03 | Applications, display IDs, idempotency store, two sample transitions | `credential_applications`, `application_number_sequences` per region, `transition_idempotency`, `audit_events`, `start_getting_acquainted`, `submit_getting_acquainted` | PR-02 | UUID PK + Region prefix from `regions.application_display_prefix` (East: `OBE-YYYY-NNNN`) in `America/New_York`; CHECK on `workflow_state`; framework only. |
| PR-04 | Getting Acquainted placeholder + always-insert people + redaction contract | `forms/getting_acquainted/v1.json`, `form_templates.sensitive_json_paths`, `_redact.ts`, `form_submission_versions`, IP rate limit | PR-03 | No invented questions. Always insert `people`. Staff DTO redaction tests with a planted sensitive path. |
| PR-05 | Thin requirement sets + exception tables + CM routing | national + regional `requirement_sets`, `exception_cases`, `exception_case_payloads`, `exception_triggers`, `workflow_settings`, `routing_rules`, `confirm_routing_to_district`, `confirm_routing_with_exception`, `grant_role`, `change_affiliation` | PR-04 | Snapshot merge (national + East overlay). Regional role cannot UPDATE national rows (pgTAP). Layer C split. State→region suggestion. Exception tables **before** DD queue. |
| PR-06 | `merge_people` + CM duplicate queue | `merge_people`, audit | PR-04 | Rewrite FKs by UUID. No email join. |
| PR-07 | District correction | `reassign_district*` | PR-05 | Cancel wrong DD, audit, new assignment; GA not reopened. |
| PR-08 | DD queue + `process_sla_timers` + DD approve/decline + CM override | `review_assignments`, `tasks`, `netlify/functions/jobs/process-sla-timers.ts` | PR-05 | DD scoped by non-null `district_id`. SLA worker skips Sat/Sun. No auto-approve. |
| PR-09 | RED intake + exception clear/decline actions | `red_approve_intake`, `red_decline_intake`, `red_clear_exception_*` | PR-05, PR-08 | Named resume targets. |
| PR-10 | Invites, claim, pastoral notification | `application_invites`, `claim_invite`, emails | PR-05, PR-09 | Token hash + expiry; snapshot the **already-published** thin set; 3-day nudge via SLA job. |
| PR-11 | `assign_advocate` API (no portal UI) | `advocate_user_id` | PR-10 | Needed before `schedule_interview`. Tests: Advocate cannot read payload/scores/refs. |
| PR-12 | Staff pipeline overview + `person_summaries` | staff board (not a screen inventory) | PR-03–PR-11 | Layer A filters; Layer C badge without reason. |
| PR-13 | Feature flags + synthetic seed | `seed/synthetic_applicants.sql` | PR-12 | No real PII. |

M1 is the first production-shaped increment: GA → CM routing → DD → RED → invite + pipeline board.

### Pathway (M2)

| PR | Title | Files / components | Depends on | Description |
| --- | --- | --- | --- | --- |
| PR-14 | Requirement evaluator + seed catalog | `evaluateGate`, national set + East overlay seeds, `migrate_requirement_set` | PR-05 | Specialized zero **national** rows; 70/80 on East overlay; authority tags; merge tests. |
| PR-15 | Applicant pathway home + module/external tracking | applicant UI, `external_status` | PR-14 | “What is required next.” |
| PR-16 | Application form + uploads + storage policies | `forms/application`, two buckets | PR-14 | Path `{auth.uid()}/{person_id}/...`; MIME/size tests. |
| PR-17 | Ordinary notes + messaging | `internal_notes` ordinary/advocate_visible, `messages.visibility` | PR-12 | No sensitive topics in-app messages. |
| PR-18 | Staff reopen | `reopen-form`, versions | PR-16 | 409 on duplicate submit; snapshot prior answers. |

### References and doctrine (M3)

| PR | Title | Files / components | Depends on | Description |
| --- | --- | --- | --- | --- |
| PR-19 | Five reference types, tokens, confidential responses | `reference_requests/responses` | PR-14 | Hash + expiry; revoke browser on responses. |
| PR-20 | Doctrine assessment + human scoring queue | `assessments/*` | PR-14 | 1–7 stored; formula behind config; applicant never sees numbers. |
| PR-21 | `suggested_score` column (unused UI) | `assessment_reviews` | PR-20 | Future AI; no auto-copy. |

### Interview through credential (M4)

| PR | Title | Files / components | Depends on | Description |
| --- | --- | --- | --- | --- |
| PR-22 | Background-check status + restricted bucket | `background_checks`, `credentialing-restricted` | PR-16 | Status + waived/not_required; no raw vendor JSON. |
| PR-23 | Interview schedule, panel, packet assembler, report | `interviews*`, `_packet.ts`, `workflow_settings.interview_panel` | PR-11, PR-19, PR-22 | Coordinator matrix; allow-list packet; require advocate; no calendar vendor. |
| PR-24 | Regional board decision | `approvals`, `board_*` | PR-23 | `board_recorder_role` config. |
| PR-25 | National handoff | Box URL, Sheila template, `national_approve` / `national_deny` | PR-24 | Board of Credentials / National committee (East: Box + Sheila). |
| PR-26 | Issue credential + letter | `credentials`, `issue_credential` | PR-25 | First-year snapshot spawned. |
| PR-27 | Advocate limited portal | advocate UI | PR-11, PR-17 | Mentoring access only. |

### Lifecycle (M5 — architecture already in schema)

| PR | Title | Files / components | Depends on | Description |
| --- | --- | --- | --- | --- |
| PR-28 | First-year onboarding checklist | first-year keys | PR-26 | From the Level 1 Ministers sheet. |
| PR-29 | Upgrades with completion credit | `open_upgrade`, `person_completions` | PR-14, PR-26 | Same person; doctrine threshold re-check. |
| PR-30 | Annual renewals (March) | `renewals` | PR-26 | Tithe / MVP / fee fields; provider still Open Question. |
| PR-31 | Onboard a second Region | `regions.is_onboarded`, that Region’s overlay set, CM/RED accounts, district seed | PR-02, PR-05, PR-12 | Flip onboarding — do not clone the database. No v1 East region picker. |

Wording PRs (GA, application, refs, doctrine, interview report) stay blocked on M0 artifacts; tables, locks, redaction, and transitions merge with placeholder schemas.

---

*End of architecture draft. Policy remains with Open Bible national requirements and East process owners. Software implements; it does not invent.*
