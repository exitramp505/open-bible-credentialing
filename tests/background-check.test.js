import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../supabase/migrations/0027_background_check_workflow.sql", import.meta.url), "utf8");
const hardening = fs.readFileSync(new URL("../supabase/migrations/0028_background_check_hardening.sql", import.meta.url), "utf8");
const applicant = fs.readFileSync(new URL("../apps/web/src/applicant/LiveApplicantHome.tsx", import.meta.url), "utf8");
const staff = fs.readFileSync(new URL("../apps/web/src/staff/BackgroundCheckPanel.tsx", import.meta.url), "utf8");
const region = fs.readFileSync(new URL("../apps/web/src/staff/RegionContact.tsx", import.meta.url), "utf8");

test("background check workflow keeps reports restricted and gates credential completion", () => {
  assert.match(migration, /credentialing-restricted/);
  assert.match(migration, /block_credential_completion_without_background/);
  assert.match(migration, /block_credential_board_approval_without_background/);
  assert.match(migration, /background_check_reports/);
  assert.match(hardening, /drop policy if exists "background_reports_staff_read"/);
});

test("applicant sees requested status without access to report contents", () => {
  assert.match(applicant, /I've completed my background check/);
  assert.match(applicant, /under review by the regional credentialing team/);
  assert.doesNotMatch(applicant, /Open secure report/);
});

test("staff workflow supports provider portal, secure report upload, and follow-up", () => {
  assert.match(staff, /Open provider website/);
  assert.match(staff, /Upload report/);
  assert.match(staff, /Follow-up required/);
  assert.match(staff, /Open secure report/);
});

test("regional provider settings are stored in live settings UI", () => {
  assert.match(region, /Provider staff\/admin URL/);
  assert.match(region, /Enable background checks for this region/);
  assert.match(region, /saveStaffRegionSettings/);
});
