import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

function read(path) {
  return fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

const legacyKeys = [
  "obe-credentialing-local-v2",
  "obe-credentialing-local-v1",
  "obe-credentialing-session-v1",
  "obe-credentialing-accounts-v1",
  "obe-credentialing-applicant-accounts-v1",
  "obe-ministerial-application-drafts-v1",
  "obe-divorce-remarriage-v1",
  "obe-credentialing-region-contacts-v1"
];

test("production startup quarantines every legacy prototype storage key", () => {
  const source = read("apps/web/src/main.tsx");
  assert.match(source, /if \(import\.meta\.env\.DEV\) return;/);
  for (const key of legacyKeys) {
    assert.ok(source.includes(`\"${key}\"`), `main.tsx must quarantine ${key}`);
  }
  assert.match(source, /localStorage\.removeItem\(key\)/);
});

test("production applicant portal explicitly prefers Supabase", () => {
  const source = read("apps/web/src/applicant/ApplicantPortal.tsx");
  assert.match(source, /if \(!import\.meta\.env\.DEV\) return <LiveApplicantHome \/>/);
});

test("production ministerial application explicitly prefers Supabase", () => {
  const source = read("apps/web/src/applicant/MinisterialApplicationPortal.tsx");
  assert.match(source, /if \(!import\.meta\.env\.DEV\) return <LiveMinisterialApplication \/>/);
});

test("production Command Center and preserved pathway use live Supabase screens", () => {
  const app = read("apps/web/src/App.tsx");
  const settings = read("apps/web/src/staff/StaffSettings.tsx");
  const ccApi = read("apps/web/src/command-center/commandCenterApi.ts");
  const staffHome = read("apps/web/src/staff/LiveStaffHome.tsx");
  const summaryCard = read("apps/web/src/staff/ApplicantSummaryCard.tsx");
  const timeline = read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  const staffApplicantPage = read("apps/web/src/staff/StaffApplicantPage.tsx");
  assert.match(settings, /import LiveStaffHome from ".\/LiveStaffHome";/);
  assert.match(settings, /section==="pathway-applicants"&&<LiveStaffHome embedded\/>/);
  assert.match(ccApi, /\.from\("cc_applicants"\)/);
  assert.match(app, /import StaffApplicantPage from ".\/staff\/StaffApplicantPage";/);
  assert.match(app, /<Route path="\/staff" element={<CommandCenterDashboard \/>} \/>/);
  assert.match(app, /<Route path="\/staff\/applicants" element={<CommandCenterApplicants \/>} \/>/);
  assert.match(app, /<Route path="\/staff\/:id" element={<StaffApplicantPage \/>} \/>/);
  assert.match(staffHome, /getStaffApplicantQueue/);
  assert.match(staffHome, /ApplicantSummaryCard/);
  assert.match(summaryCard, /to=\{"\/staff\/"\+row\.applicationId\}/);
  assert.match(timeline, /getStaffApplicant/);
  assert.match(timeline, /BackgroundCheckPanel/);
  assert.match(staffApplicantPage, /ApplicantCredentialingTimeline/);
  assert.doesNotMatch(staffApplicantPage, /Navigate to=\{["']\/staff\?app=/);
});

test("local demo login is development-only", () => {
  const source = read("apps/web/src/applicant/Login.tsx");
  assert.match(source, /const showDemoAccounts = import\.meta\.env\.DEV;/);
  assert.match(source, /if \(showDemoAccounts\)/);
});
