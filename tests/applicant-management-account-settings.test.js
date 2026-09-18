import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync(new URL("../apps/web/src/App.tsx", import.meta.url), "utf8");
const home = fs.readFileSync(new URL("../apps/web/src/staff/LiveStaffHome.tsx", import.meta.url), "utf8");
const card = fs.readFileSync(new URL("../apps/web/src/staff/ApplicantManagementCard.tsx", import.meta.url), "utf8");
const notes = fs.readFileSync(new URL("../apps/web/src/staff/ApplicantNotesPanel.tsx", import.meta.url), "utf8");
const account = fs.readFileSync(new URL("../apps/web/src/applicant/AccountSettings.tsx", import.meta.url), "utf8");
const accountPanel = fs.readFileSync(new URL("../apps/web/src/applicant/AccountSettingsPanel.tsx", import.meta.url), "utf8");
const accountClient = fs.readFileSync(new URL("../apps/web/src/lib/accountSettings.ts", import.meta.url), "utf8");
const migration = fs.readFileSync(new URL("../supabase/migrations/0044_applicant_management_account_settings.sql", import.meta.url), "utf8");
const hardening = fs.readFileSync(new URL("../supabase/migrations/0045_applicant_management_security_hardening.sql", import.meta.url), "utf8");

test("staff navigation keeps applicant management in one list", () => {
  assert.match(app, /<NavLink to="\/staff">Applicants<\/NavLink>/);
  assert.doesNotMatch(app, /<NavLink to="\/staff\/references">References<\/NavLink>/);
  assert.doesNotMatch(app, /<NavLink to="\/staff\/doctrine">Doctrine<\/NavLink>/);
  assert.doesNotMatch(app, /<NavLink to="\/staff\/background-checks">Background checks<\/NavLink>/);
  assert.match(app, /path="\/staff\/references" element={<Navigate to="\/staff" replace \/>}/);
  assert.match(app, /path="\/staff\/doctrine" element={<Navigate to="\/staff" replace \/>}/);
  assert.match(app, /path="\/staff\/background-checks" element={<Navigate to="\/staff" replace \/>}/);
});

test("applicant list renders the unified management card", () => {
  assert.match(home, /ApplicantManagementCard/);
  assert.match(home, /Management stays with the applicant instead of in separate queues/);
  assert.match(home, /initialStep=/);
});

test("applicant card has one calm do-next pointer and expandable steps", () => {
  assert.match(card, /className="applicant-do-next"/);
  assert.match(card, /<small>Do next<\/small>/);
  assert.match(card, /management-step-toggle/);
  for (const label of [
    "Getting Acquainted & intake",
    "Application & pathway",
    "References",
    "Doctrinal Assessment",
    "Secular Income Tithe Waiver",
    "Interview packet",
    "Background check",
    "Credential interview",
    "Board & National",
    "Staff notes"
  ]) assert.match(card, new RegExp(label.replace(/[.*+?^$\{\}()|[\]\\]/g, "\\$&")));
});

test("live management tools are embedded inside the applicant card", () => {
  assert.match(card, /<ApplicantReferencesStep applicationId=/);
  assert.match(card, /<ApplicantDoctrineStep applicationId=/);
  assert.match(card, /<SitWaiverPanel applicationId=/);
  assert.match(card, /<InterviewPacketPanel applicationId=/);
  assert.match(card, /<BackgroundCheckPanel applicationId=/);
  assert.match(card, /<InterviewCommitteePanel applicationId=/);
  assert.match(card, /<InterviewWorkspacePanel applicationId=/);
});

test("staff notes are persistent, can be file or step notes, and preserve workflow notes", () => {
  assert.match(migration, /create table if not exists app_private\.applicant_staff_notes/);
  assert.match(migration, /stage_key text/);
  assert.match(migration, /ae\.details->>'note'/);
  assert.match(migration, /'fromWorkflow',from_workflow/);
  assert.match(notes, /Attach to/);
  assert.match(notes, /Add a staff note to this applicant file/);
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
