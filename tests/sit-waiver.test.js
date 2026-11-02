import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../supabase/migrations/0032_sit_waiver_workflow.sql", import.meta.url), "utf8");
const applicant = fs.readFileSync(new URL("../apps/web/src/applicant/SitWaiver.tsx", import.meta.url), "utf8");
const pathway = fs.readFileSync(new URL("../apps/web/src/applicant/SitWaiverCard.tsx", import.meta.url), "utf8");
const staff = fs.readFileSync(new URL("../apps/web/src/staff/SitWaiverPanel.tsx", import.meta.url), "utf8");
const timeline = fs.readFileSync(new URL("../apps/web/src/staff/ApplicantCredentialingTimeline.tsx", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("../apps/web/src/App.tsx", import.meta.url), "utf8");

test("SIT eligibility requires the three Form 6.0 screening conditions", () => {
  assert.match(migration, /hasSecularIncome/);
  assert.match(migration, /ministryOtherThanLeadPastor/);
  assert.match(migration, /attendsAffiliatedOpenBibleChurch/);
  assert.match(migration, /sit_screening_qualifies/);
  assert.match(applicant, /Do you earn income that is not derived from ministry/);
  assert.match(applicant, /Is your service in ministry something other than Lead Pastor/);
  assert.match(applicant, /Do you attend an affiliated Open Bible Church/);
});

test("SIT applicant flow preserves current waiver application requirements", () => {
  assert.match(applicant, /Minister's secular occupation/);
  assert.match(applicant, /Lead Pastor's email/);
  assert.match(applicant, /5% and MVP for the previous two years/);
  assert.match(applicant, /current SIT Waiver fee is \$375/);
  assert.match(migration, /feeAcknowledged/);
  assert.match(migration, /churchInFullCooperation/);
});

test("National Office alone handles private SIT Waiver reviews", () => {
  const national=fs.readFileSync(new URL("../supabase/migrations/0086_national_only_sit_waiver_access.sql", import.meta.url),"utf8");
  assert.match(national,/national_private_forms_access/);
  assert.match(national,/National Office access required/);
  assert.match(national,/p_action not in \('national_approve','national_not_approve'\)/);
  assert.match(national,/sitWaiverStatus',case when app_private.national_private_forms_access/);
  assert.match(timeline,/canNationalPrivateForms/);
  assert.match(timeline,/NationalBeneficiaryPanel/);
  assert.match(staff,/Approve SIT Waiver/);
  assert.doesNotMatch(staff,/Approve for National review/);
  assert.doesNotMatch(timeline,/const canSitDecide=roles.has\("red"\)/);
});

test("SIT is integrated into applicant and staff credentialing surfaces", () => {
  assert.match(pathway, /6\. Secular Income Tithe Waiver/);
  assert.match(app, /\/me\/sit-waiver/);
  assert.match(app, /StaffApplicantPage/);
  assert.match(staff, /Secular Income Tithe Waiver/);
});
