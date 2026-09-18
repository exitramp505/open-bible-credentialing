# Open Bible Credentialing Pathway

One **Open Bible Credentialing Platform** with regional administration. Open Bible East is the first Region. The data model is national: Organization → Region → District → Church → Person.

This is a sister product to [CMC Pathway](https://github.com/exitramp505/CMC-Pathway), not an extension of the CMC database.

## What is running in this first slice

- East-branded public site
- Getting Acquainted using the real field names from the current process
- Applicant and staff shells
- Workflow helpers and region/district suggestion
- Live Supabase schema for organization, identity, applications, forms, exceptions, audit history, and storage
- Region-scoped Row Level Security for authenticated users
- Private applicant uploads and separately restricted credentialing documents
- Transactional Getting Acquainted persistence through a trusted Netlify server function
- Server-side submission throttling
- Supabase Auth-backed applicant sign-in and secure invitation claiming after RED approval
- Application for Ministerial Credentials sourced from Jotform form `233254583657161`
- Automatic database draft saving with no manual Save button
- Separate Application → Uploads → References pathway stages
- Private applicant Uploads screen backed by the `credentialing-uploads` bucket
- Credentialing-native References workflow based on current Jotform forms 3.0–3.5
- Three core references with pastor/pastor-substitute rules plus a conditional denomination reference
- Secure no-account reference links, confidential submissions, reminders, replacements, delivery logging, and region-scoped staff review

The public Getting Acquainted page posts to `/api/submit-getting-acquainted`; the browser never receives a Supabase secret key. Applicant authentication, application drafts, final application submission, private uploads, and applicant reference status use the browser-safe Supabase publishable key plus RLS. Reference tokens and confidential reference responses are mediated through trusted server functions.

## Local

```bash
npm install
npm test
npm run dev
```

Open http://localhost:5173

For local persistence, copy `.env.example` to `.env`. Use the browser-safe Vite variables for applicant Auth/Storage and set server-side secrets only in your Netlify development environment. Never expose `SUPABASE_SECRET_KEY` or transactional email credentials to Vite/client code.

## Supabase

Production project: **Open Bible Credentials**

- Project URL: `https://mlooqudhhjujqyheeypl.supabase.co`
- Region: `us-east-1`
- Apply `supabase/migrations/` in order for a fresh project.
- Then apply `supabase/seed/001_organization_regions.sql` for the Open Bible organization, five Regions, roles, and credential types.
- RLS must remain enabled on every table in the exposed `public` schema.
- Server-only tables intentionally have no browser policies.
- Never put real applicant PII in staging or test fixtures.

### Browser environment

Set these in Netlify for the Vite applicant experience:

```text
VITE_SUPABASE_URL=https://mlooqudhhjujqyheeypl.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<Supabase sb_publishable key>
```

The publishable key is intentionally browser-safe. RLS and authenticated RPC checks enforce applicant access.

### Server environment

Set these in Netlify project environment variables, not in GitHub:

```text
SUPABASE_URL=https://mlooqudhhjujqyheeypl.supabase.co
SUPABASE_SECRET_KEY=<Supabase sb_secret key>
```

The legacy `SUPABASE_SERVICE_ROLE_KEY` is supported only as a temporary fallback. Prefer a rotatable `sb_secret_...` key for new deployments.

Reference email delivery is controlled independently by server-only Resend configuration. Keep `REFERENCE_EMAIL_MODE=disabled` until the sending domain, sender identity, reply-to address, API credential, and webhook secret are ready.

## Applicant pathway

After regional routing, District Director review, and RED approval, an applicant receives an invitation. A live invitation can only be claimed when the authenticated Supabase user's email matches the unexpired invitation record.

The first applicant-facing stages are:

1. **Application** — Application for Ministerial Credentials; drafts autosave to Supabase.
2. **Uploads** — private applicant documents stored under `{auth.uid()}/{person_id}/{application_id}/...`.
3. **References** — three confidential core references, including a pastor or documented pastor substitute. Current/former outside credentials can trigger a supplemental denomination/credentialing-body reference.

Once reference requests are sent, later applicant-owned work can proceed while references are pending. Required references must be complete before the credentialing packet can be treated as staff-review complete.

Introductory content can be inserted before or around the application later without changing this data model. Historical Jotform submissions are intentionally not imported.

## Storage

- `credentialing-uploads` — private applicant documents; applicant access is constrained to `{auth.uid()}/{person_id}/{application_id}/...` and scoped staff can read files for applications they are authorized to see.
- `credentialing-restricted` — private restricted documents such as background or exception material. It has no direct authenticated-browser policy; access must be mediated by trusted server code and short-lived signed URLs.

## Hosting

Netlify. Functions live in `netlify/functions/`. Scheduled workers include SLA processing and reference reminders.

The credentialing deployment must store its Supabase and transactional-email secrets in Netlify environment variables. Do not reuse the CMC Pathway Supabase database or place credentialing secrets in source control.

## Documentation and continuity

For product direction and continuity, read these in order:

1. `docs/current-product-guide.md` — **current product philosophy, credentialing order, role boundaries, UX direction, and deployment rules**
2. `docs/ui-design-system.md` — UI hierarchy, typography, spacing, and interaction conventions
3. `docs/architecture.md` — original architecture reasoning and data-model background
4. latest files in `supabase/migrations/` — implementation truth
5. `tests/` — important workflow and permission invariants

The repository should be able to restore product context even when a developer or AI coding session begins with limited conversational history.

When a meaningful product decision changes, update the Current Product Guide in the same PR whenever practical.

## Architecture

See `docs/architecture.md` for the original architecture package. It is now a historical baseline; later product decisions are recorded in `docs/current-product-guide.md`.

Do not invent form questions or credentialing policy.
