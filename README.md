# Open Bible Credentialing Pathway

One **Open Bible Credentialing Platform** with regional administration. Open Bible East is the first Region. The data model is national: Organization → Region → District → Church → Person.

This is a sister product to [CMC Pathway](https://github.com/exitramp505/CMC-Pathway), not an extension of the CMC database.

## What is running in this first slice

- East-branded public site
- Getting Acquainted (real field names from the current process)
- Applicant and staff shells
- Workflow helpers, region suggestion, RLS-shaped role tests
- Postgres migrations for org, identity, applications, forms, exceptions

Getting Acquainted now has a transactional Supabase save path. It is **disabled
by default** until configured and verified with synthetic staging data. It no
longer reports success when no database write occurred. Staff/applicant account
screens remain local prototypes, not production authentication.

See [implementation status](docs/implementation-status.md) for the handoff,
security changes, test coverage, and remaining work.

The Getting Acquainted definition was verified against Jotform form
`90424467685163` (`1.0 Getting Acquainted`). Do not edit its policy-bearing
questions or conditional choices without process-owner approval.

## Local

```bash
npm ci
npm test
npm run dev
```

Open http://localhost:5173. To walk through the original browser-only prototype,
set `VITE_DEMO_MODE=true` in `.env.local`; use fictional information only. This
mode is disabled in production builds. For the server-backed form, run through
Netlify's local development gateway so `/api/*` reaches the functions. Vite alone
serves the UI and cannot save server-backed intake.

## Supabase

1. Create a dedicated project (not the CMC project).
2. Run every file in `supabase/migrations/` in order, then both files in `supabase/seed/` in order.
3. Copy `.env.example` to `.env` and fill keys.
4. Set server-only `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and a random
   `INTAKE_HASH_SECRET` (at least 32 bytes) in the Netlify environment. Never use
   a `VITE_` prefix for secrets. Keep `INTAKE_ENABLED=false` until ready to test.
5. On synthetic staging only, set `INTAKE_ENABLED=true`, submit twice with the
   same request key, verify one saved application, and verify regional access.
   Check the Supabase Security Advisor and concurrent submissions on hosted
   Postgres. No migration is applied automatically by the build.
6. Never put real applicant PII in staging or enable real intake before staff
   authentication and processing are connected. Invitation sending is disabled.

`npm test` includes an embedded PostgreSQL suite; no live database credentials
or Docker are needed. It runs migrations and real RLS roles with a minimal local
Supabase auth fixture. Hosted integration verification remains a separate step.

## Hosting

Netlify. Functions live in `netlify/functions/`. Scheduled SLA worker: `jobs-process-sla-timers`.

## Architecture

See `docs/architecture.md`. Do not invent form questions or credentialing policy.
