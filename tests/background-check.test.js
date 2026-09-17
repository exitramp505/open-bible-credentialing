import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../supabase/migrations/0027_background_check_workflow.sql", import.meta.url), "utf8");
const hardening = fs.readFileSync(new URL("../supabase/migrations/0028_background_check_hardening.sql", import.meta.url), "utf8");
const staffStatus = fs.readFileSync(new URL("../supabase/migrations/0029_background_check_staff_status.sql", import.meta.url), "utf8");
const apiHardening = fs.readFileSync(new URL("../supabase/migrations/0030_background_check_api_hardening.sql", import.meta.url), "utf8");
const applicant = fs.readFileSync(new URL("../apps/web/src/applicant/LiveApplicantHome.tsx", import.meta.url), "utf8");
const staff = fs.readFileSync(new URL("../apps/web/src/staff/BackgroundCheckPanel.tsx", import.meta.url), "utf8");
const staffApplicant = fs.readFileSync(new URL("../apps/web/src/staff/LiveStaffApplicant.tsx", import.meta.url), "utf8");
const region = fs.readFileSync(new URL("../apps/web/src/staff/RegionContact.tsx", import.meta.url), "utf8");
const intake = fs.readFileSync(new URL("../apps/web/src/public-intake/GettingAcquainted.tsx", import.meta.url), "utf8");
const reportFunction = fs.readFileSync(new URL("../netlify/functions/background-report.js", import.meta.url), "utf8");
const regionFunction = fs.readFileSync(new URL("../netlify/functions/region-contact.js", import.meta.url), "utf8");

test("background check workflow keeps reports restricted and gates credential completion", () => {
  assert.match(migration, /credentialing-restricted/);
  assert.match(migration, /block_credential_completion_without_background/);
  assert.match(migration, /block_credential_board_approval_without_background/);
  assert.match(migration, /background_check_reports/);
  assert.match(hardening, /drop policy if exists "background_reports_staff_read"/);
  assert.match(staffStatus, /status not in \('requested','applicant_reported_complete','report_received','follow_up_required'\)/);
});

test("applicant sees requested status without access to report contents", () => {
  assert.match(applicant, /I've completed my background check/);
  assert.match(applicant, /under review by the regional credentialing team/);
  assert.doesNotMatch(applicant, /Open secure report/);
});

test("staff workflow supports provider portal, secure report upload, follow-up, and applicant record integration", () => {
  assert.match(staff, /Open provider website/);
  assert.match(staff, /Upload report/);
  assert.match(staff, /Follow-up required/);
  assert.match(staff, /Open secure report/);
  assert.match(staffApplicant, /BackgroundCheckPanel/);
  assert.match(staffApplicant, /getStaffBackgroundCheckStatus/);
  assert.match(staffApplicant, /status only/);
});

test("regional provider settings are stored in live settings UI and public intake reads live contact", () => {
  assert.match(region, /Provider staff\/admin URL/);
  assert.match(region, /Enable background checks for this region/);
  assert.match(region, /saveStaffRegionSettings/);
  assert.match(intake, /getLiveRegionContact/);
  assert.doesNotMatch(intake, /getRegionContact/);
  assert.match(regionFunction, /server_public_region_contact/);
});

test("background RPC surface is hardened and reports validate PDF content", () => {
  assert.match(apiHardening, /set schema app_private/);
  assert.match(apiHardening, /security invoker/);
  assert.match(apiHardening, /server_public_region_contact/);
  assert.match(reportFunction, /%PDF-/);
  assert.match(reportFunction, /endsWith\("\.pdf"\)/);
  assert.match(reportFunction, /createSignedUrl\(report\.storagePath, 300/);
});
