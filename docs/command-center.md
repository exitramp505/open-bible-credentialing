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
- Dashboard starts with named staff actions, due follow-ups and ready-to-advance files. No active totals, stage counts, waiting-on statistics or KPI tiles. Show a submission review section only when there is actionable work or an error. Applicant records live in Applicants.
- Current numbered form registry: 1.0, 2., 2.1, 3.0–3.5, 4.0, 5.0, 6.0, 7.0. Ignore unnumbered versions. Validate East-region answers and applicant identity before matching. Beneficiary identifiers, raw background reports, full confidential reference answers and other sensitive fields stay in source systems.
- Stage is a staff-managed workflow state; requirement receipt or verification does not silently move a person to another stage. Don't fabricate completeness.
- The live East Credentialing Pipeline spreadsheet's main tab, with Status exactly Active, is the sole roster for new records. No arbitrary manual applicant creation, no paste import, no creation from a Jotform inquiry. Direct server-side read-only access; no new applicant is created from another tab or region. Preserve past records when someone leaves the active roster, but hide them from the active workspace and stop ingestion. Fail closed on malformed, stale or ambiguous roster reads. Every Jotform scan refreshes the roster first. Unknown names, conflicting emails, non-East or unclassified region submissions are excluded, not queued. A unique name-only match is a pending confirmation attached to that one active roster member; staff confirm using the source. Never auto-approve a credentialing requirement from a reference or assessment receipt. Existing staff work is not overwritten by roster refresh.
- Pathwright, Gmail, MCP, recurring automation and production rollout follow after the core is validated.

## Validation / activation
1. Review docs/command-center-schema-draft.sql and convert to a proper migration using the Supabase CLI. Test against a disposable local database or approved development branch, not production.
2. Verify anonymous/unapproved accounts cannot read or write cc_* and all three staff can. Provision membership explicitly.
3. Run npm test and npm run build; check dashboard, list, profile, requirement editing and legacy tab in authenticated browser. No deploy previews required.
4. Configure server-only CC_GOOGLE_SERVICE_ACCOUNT_JSON for a Google service account with Viewer access to the specific pipeline spreadsheet and Sheets API enabled; use the spreadsheets.readonly scope. Configure server-only JOTFORM_API_KEY. Never commit secrets. Validate field mappings and the active roster against real records before enabling automation.
5. Only deploy or apply production migrations after the full batch is reviewed. First launch must reconcile the live roster before importing any Jotform data; automatic scheduling and webhooks follow after verified live connections.
