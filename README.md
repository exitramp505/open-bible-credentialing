# Open Bible Credentialing Pathway

One **Open Bible Credentialing Platform** with regional administration. Open Bible East is the first Region. The data model is national: Organization → Region → District → Church → Person.

This is a sister product to [CMC Pathway](https://github.com/exitramp505/CMC-Pathway), not an extension of the CMC database.

## What is running in this first slice

- East-branded public site
- Getting Acquainted (real field names from the current process)
- Applicant and staff shells
- Workflow helpers, region suggestion, RLS-shaped role tests
- Postgres migrations for org, identity, applications, forms, exceptions

Supabase persistence of live applicants is the next wiring step. Until `SUPABASE_SERVICE_ROLE_KEY` is set, submit validates and does not write production data.

## Local

```bash
npm install
npm test
npm run dev
```

Open http://localhost:5173

## Supabase

1. Create a dedicated project (not the CMC project).
2. Run `supabase/migrations/` in order, then `supabase/seed/001_organization_regions.sql`.
3. Copy `.env.example` to `.env` and fill keys.
4. Never put real applicant PII in staging.

## Hosting

Netlify. Functions live in `netlify/functions/`. Scheduled SLA worker: `jobs-process-sla-timers`.

## Architecture

See `docs/architecture.md`. Do not invent form questions or credentialing policy.
