# Intake persistence handoff

## Starting point

Reviewed commit `b134ad3` (the repository's only commit at handoff), README,
architecture, all four migrations and seed, Netlify functions, public form,
local account/store implementation, and existing tests. Original checks:
33 tests passed; Vite production build passed. A separate TypeScript check
reported 32 existing errors; Vite does not type-check. Those errors remain unchanged.

The README and submit endpoint identify Supabase intake persistence as the next
step. The visible form bypassed that endpoint and stored all answers in
localStorage. Staff/applicant logins and workflow edits were local simulations.
The configured server submit returned 501. The email endpoint accepted arbitrary
recipients and text without authentication. Role tests mirrored rules in JS;
they did not execute RLS. The exception status view bypassed RLS, and routing
rules/display sequences lacked RLS. Storage buckets/policies were not implemented.

## This slice

- Existing React/Vite + Netlify + Supabase architecture retained.
- The public form now mirrors Jotform `1.0 Getting Acquainted` (form
  `90424467685163`), verified on 2026-09-16. This includes its requiredness,
  conditional applicant/spouse marriage history, East district choices,
  education/competency fields, denomination, and additional comments. Region
  and district answers remain routing hints pending staff confirmation.
- Browser submits to Netlify, stores no intake answers locally, waits for a saved
  receipt, and preserves its random retry key while the form remains mounted.
  Refreshing starts a new submission; it does not recover a lost receipt.
- Server validates existing questions and boolean types, normalizes allowed
  fields, ignores client privilege/routing fields, limits request size, checks a
  honeypot, and hashes trusted Netlify IPs with a server secret. No PII is logged.
- A service-role-only, security-invoker RPC atomically saves a new person,
  unassigned-type application, submitted form, restricted original snapshot,
  exception payload when triggered, audit event, and idempotency record.
  An application owns its regional intake queue, but person affiliation and
  district remain unconfirmed. No DD assignment or credential policy is invented.
- Per-key locks protect idempotency; changed bodies conflict. Per-IP locks enforce
  an operational cap of five new saved submissions per hour. Replays do not count.
  Display numbers allocate atomically by region/year in America/New_York.
- Normal form rows redact both applicant and spouse marriage-history objects. Full submitted evidence
  remains in the browser-revoked version table; exception detail remains private.
- Five regions remain seeded. Online intake only accepts mapped, active,
  onboarded regions (currently East). Other states receive a regional-contact
  error, never a guessed East assignment.
- Explicit grants, missing RLS, disabled staff checks, and unsafe status-view
  access corrected. Status view stays inaccessible until a scoped DTO is built.
- Local prototype screens require `VITE_DEMO_MODE=true` AND Vite development mode.
  Production account routes show an unavailable message. Prototype email sending
  is disabled until authenticated, scoped, audited invitations are implemented.
  UI guards are not relied upon for database authorization.

## Verification and limits

`npm test` runs the original suite plus endpoint/client tests and PGlite PostgreSQL
integration tests. Tests execute every application migration, pgcrypto, seeds,
and real database role/RLS checks. Supabase auth roles and auth.uid are a local
fixture. Checks cover regional/national/district reads, disabled staff, forbidden
browser writes and private reads, replay/conflict, rate limits, and transaction
rollback after an injected late failure. PGlite serializes queries; true parallel
session contention still needs verification against staging Postgres.

This is not a hosted Supabase/Netlify end-to-end test. No live project was changed,
no real applicant data was used, and no mail was sent. Hosted Security Advisor,
PostgREST RPC permissions, Netlify's trusted IP header, database concurrency, and
bot resistance must be verified on synthetic staging data before activation.
The honeypot and per-IP cap are baseline controls, not a complete anti-abuse service.
Do not turn on real intake before authenticated staff can retrieve/process it.

## Next work

Connect Supabase Auth and scoped staff reads/CM routing; replace local role/account
simulation with verified server identity. Add a safely redacted staff form DTO and
scoped exception status view. Verify all remaining RLS surfaces against the full
architecture, including organization consistency and assignment-bound access.
Implement private/restricted storage before any uploads. Later milestones still
include invitations, workflow transitions/timers, requirement snapshots, and
production email. Existing hardcoded scoring/requirements in the demo must not
be treated as approved national policy. Resolve the 32 baseline type errors in a
separate pass.

Initial access decision from the product owner: George Williams
(`george@openbibleeast.org`) is the only initial Credentialing Manager and also
holds the national administrator role. Create the Auth user first, then grant two
dated role assignments by the resulting UUID; never infer or join that identity
by email inside application data.

Security implementation references: [Supabase database functions](https://supabase.com/docs/guides/database/functions),
[RLS](https://supabase.com/docs/guides/database/postgres/row-level-security),
[explicit API grants](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically).
