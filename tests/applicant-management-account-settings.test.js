import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync(new URL("../apps/web/src/App.tsx", import.meta.url), "utf8");
const home = fs.readFileSync(new URL("../apps/web/src/staff/LiveStaffHome.tsx", import.meta.url), "utf8");
const summaryCard = fs.readFileSync(new URL("../apps/web/src/staff/ApplicantSummaryCard.tsx", import.meta.url), "utf8");
const applicantPage = fs.readFileSync(new URL("../apps/web/src/staff/StaffApplicantPage.tsx", import.meta.url), "utf8");
const timeline = fs.readFileSync(new URL("../apps/web/src/staff/ApplicantCredentialingTimeline.tsx", import.meta.url), "utf8");
const notes = fs.readFileSync(new URL("../apps/web/src/staff/ApplicantNotesPanel.tsx", import.meta.url), "utf8");
const account = fs.readFileSync(new URL("../apps/web/src/applicant/AccountSettings.tsx", import.meta.url), "utf8");
const accountPanel = fs.readFileSync(new URL("../apps/web/src/applicant/AccountSettingsPanel.tsx", import.meta.url), "utf8");
const accountClient = fs.readFileSync(new URL("../apps/web/src/lib/accountSettings.ts", import.meta.url), "utf8");
const migration = fs.readFileSync(new URL("../supabase/migrations/0044_applicant_management_account_settings.sql", import.meta.url), "utf8");
const hardening = fs.readFileSync(new URL("../supabase/migrations/0045_applicant_management_security_hardening.sql", import.meta.url), "utf8");

test("staff navigation opens Command Center and preserves the legacy pathway in Settings", () => {
  assert.match(app, /<NavLink to="\/staff" end>Dashboard<\/NavLink>/);
  assert.match(app, /<NavLink to="\/staff\/applicants">Applicants<\/NavLink>/);
  assert.doesNotMatch(app, /<NavLink to="\/staff\/references">References<\/NavLink>/);
  assert.doesNotMatch(app, /<NavLink to="\/staff\/doctrine">Doctrine<\/NavLink>/);
  assert.doesNotMatch(app, /<NavLink to="\/staff\/background-checks">Background checks<\/NavLink>/);
  assert.match(app, /path="\/staff\/references" element={<Navigate to="\/settings\?section=pathway-applicants" replace \/>}/);
  assert.match(app, /path="\/staff\/doctrine" element={<Navigate to="\/settings\?section=pathway-applicants" replace \/>}/);
  assert.match(app, /path="\/staff\/background-checks" element={<Navigate to="\/settings\?section=pathway-applicants" replace \/>}/);
});

test("applicant list is compact and opens a dedicated applicant page", () => {
  assert.match(home, /ApplicantSummaryCard/);
  assert.doesNotMatch(home, /ApplicantManagementCard/);
  assert.match(summaryCard, /to=\{"\/staff\/"\+row\.applicationId\}/);
  assert.match(summaryCard, /CredentialingPhaseTrack/);
  assert.match(summaryCard, /<small>Do next<\/small>/);
  assert.match(applicantPage, /ApplicantCredentialingTimeline/);
  assert.doesNotMatch(applicantPage, /Navigate to=\{["']\/staff\?app=/);
});

test("dedicated applicant page contains the full phased credentialing timeline", () => {
  for (const phase of [
    "Phase 1 · Entry & approval",
    "Phase 2 · Applicant requirements",
    "Phase 3 · Interview readiness",
    "Phase 4 · Regional decision",
    "Phase 5 · National & completion"
  ]) assert.match(timeline, new RegExp(phase.replace(/[.*+?^$\{\}()|[\]\\]/g, "\\$&")));

  for (const label of [
    "Getting Acquainted submitted",
    "Pathways to Credentials introduction",
    "Our Statements",
    "Application for Ministerial Credentials",
    "Application fee",
    "Required document uploads",
    "Educational requirements verified",
    "Ministerial references",
    "New Ministers Orientation",
    "Doctrinal Assessment",
    "Regional / Open Bible East pathway information",
    "Uniquely You profile",
    "Background check",
    "SIT Waiver — National Office",
    "Divorce & Remarriage review",
    "Compile & freeze pre-interview packet",
    "Credential interview",
    "Regional Board credential vote",
    "Submit final credentialing packet to National",
    "National Credentialing Committee vote",
    "Applicant result displayed / communicated",
    "Credential issued & file completed"
  ]) assert.match(timeline, new RegExp(label.replace(/[.*+?^$\{\}()|[\]\\]/g, "\\$&")));
});

test("live management tools are embedded inside the dedicated applicant timeline", () => {
  assert.match(timeline, /<ApplicantReferencesStep applicationId=/);
  assert.match(timeline, /<ApplicantDoctrineStep applicationId=/);
  assert.match(timeline, /<SitWaiverPanel applicationId=/);
  assert.match(timeline, /<InterviewPacketPanel applicationId=/);
  assert.match(timeline, /<BackgroundCheckPanel applicationId=/);
  assert.match(timeline, /<InterviewCommitteePanel applicationId=/);
  assert.match(timeline, /<InterviewWorkspacePanel applicationId=/);
  assert.match(applicantPage, /<ApplicantNotesPanel key=\{id\} applicationId=/);
});

test("staff notes are persistent, can be file or step notes, and preserve workflow notes", () => {
  assert.match(migration, /create table if not exists app_private\.applicant_staff_notes/);
  assert.match(migration, /stage_key text/);
  assert.match(migration, /ae\.details->>'note'/);
  assert.match(migration, /'fromWorkflow',from_workflow/);
  assert.match(notes, /Attach to/);
  assert.match(notes, /Record a decision, follow-up, or helpful context for another reviewer/);
});

test("account settings support changing name, email, and password", () => {
  assert.match(app, /path="\/account\/settings" element={<AccountSettings \/>}/);
  assert.match(account, /AccountSettingsPanel/);
  assert.match(accountPanel, /Personal account/);
  assert.match(accountPanel, /Sign-in email/);
  assert.match(accountPanel, /Password/);
  assert.match(accountClient, /auth\.updateUser\(\{\s*data: \{ full_name: clean \}/);
  assert.match(accountClient, /auth\.updateUser\(\{ email: clean \}\)/);
  assert.match(accountClient, /auth\.updateUser\(\{ password \}\)/);
});

test("confirmed auth email changes synchronize credentialing account records", () => {
  assert.match(migration, /create or replace function app_private\.sync_auth_email_to_credentialing/);
  assert.match(migration, /update public\.user_accounts/);
  assert.match(migration, /update public\.people/);
  assert.match(migration, /update app_private\.staff_access_grants/);
  assert.match(migration, /after update of email on auth\.users/);
});

test("notes and account settings remain authenticated RPCs", () => {
  assert.match(migration, /revoke all on function public\.current_account_settings\(\) from public,anon/);
  assert.match(migration, /grant execute on function public\.current_account_settings\(\) to authenticated/);
  assert.match(migration, /revoke all on function public\.current_staff_applicant_notes\(uuid\) from public,anon/);
  assert.match(migration, /grant execute on function public\.add_staff_applicant_note\(uuid,text,text\) to authenticated/);
});

test("public applicant queue is an invoker wrapper over private authorized logic", () => {
  assert.match(hardening, /create or replace function app_private\.current_staff_applicant_queue\(\)/);
  assert.match(hardening, /security definer/);
  assert.match(hardening, /create or replace function public\.current_staff_applicant_queue\(\)/);
  assert.match(hardening, /security invoker/);
  assert.match(hardening, /select app_private\.current_staff_applicant_queue\(\)/);
});
