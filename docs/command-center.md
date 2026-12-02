# Open Bible East Credentialing Command Center

Current product direction — December 2, 2026.

## Product decisions
- An internal administrative tool for three staff members, all with equal Command Center access. No role hierarchy, regional scoping, applicant portal, or additional staff permission tiers.
- Use the existing Open Bible Credentials Supabase project. Isolate new records in cc_* tables, without rewriting or deleting legacy records.
- Applicants continue using the existing numbered Jotforms and Pathwright. The National Office is exploring a replacement credentialing platform; do not recreate applicant-facing learning/forms.
- Keep the previous credentialing platform intact for the National Office demonstration. Its staff applicant list lives at Settings > Pathway Applicants, at the bottom. Old detailed file routes and the applicant-side routes remain available. After the demonstration, disconnect the legacy website experience only when authorized; keep its source.
- Staff can manually mark requirements complete, waive, or correct them without an additional evidence entry. Automatically received records are distinct from staff verification; no AI-made credentialing decisions.
- No production deploy, schema application, emails, or automatic intake import while the first batch is being developed. Test before a single meaningful deployment.

## First batch
- Navigation: Dashboard, Applicants, Settings. Preserve legacy administration.
- Separate staff-only data model and lightweight membership list keyed by existing Supabase Auth user ID; no new project or role levels. Provision exactly the three approved staff before launch.
- Dashboard and applicant files: active/paused/completed/archived, stage, waiting on, next action, due date, assignment, notes, configurable requirements and source records.
- Current numbered form registry: 1.0, 2., 2.1, 3.0–3.5, 4.0, 5.0, 6.0, 7.0. Ignore unnumbered versions. Validate East-region answers and applicant identity before matching. Beneficiary identifiers, raw background reports, full confidential reference answers and other sensitive fields stay in source systems.
- Stage is a staff-managed workflow state; requirement receipt or verification does not silently move a person to another stage. Don't fabricate completeness.
- Historical import: reconcile active spreadsheet records first; do not silently import everyone who has ever applied. Jotform source scan requires a staff-selected date cutoff. The initial pipeline importer accepts a header + tab-delimited Google Sheets paste, previews it, skips duplicate names/emails, and preserves ambiguous cells as notes. Staff may create applicants from unmatched intake or link to existing applicants. Linked form submissions create/update a received requirement, but never override a staff decision. Name-only or conflicting matches go to review; no guess-based merges.
- Pathwright, Gmail, MCP, recurring automation and production rollout follow after the core is validated.

## Validation / activation
1. Review docs/command-center-schema-draft.sql and convert to a proper migration using the Supabase CLI. Test against a disposable local database or approved development branch, not production.
2. Verify anonymous/unapproved accounts cannot read or write cc_* and all three staff can. Provision membership explicitly.
3. Run npm test and npm run build; check dashboard, list, profile, requirement editing and legacy tab in authenticated browser. No deploy previews required.
4. Set server-only JOTFORM_API_KEY (read-only access) in hosting environment when ready; never commit credentials. Validate source field mappings against real East-region submissions and review import cutoff. Import existing pipeline before ingesting historical intake.
5. Only deploy or apply production migrations after the full batch is reviewed. First launch must validate the date range and import active pipeline records; automated scheduling and webhooks are later work.
