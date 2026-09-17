import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../supabase/migrations/0032_sit_waiver_workflow.sql", import.meta.url), "utf8");
const applicant = fs.readFileSync(new URL("../apps/web/src/applicant/SitWaiver.tsx", import.meta.url), "utf8");
const pathway = fs.readFileSync(new URL("../apps/web/src/applicant/SitWaiverCard.tsx", import.meta.url), "utf8");
const staff = fs.readFileSync(new URL("../apps/web/src/staff/SitWaiverPanel.tsx", import.meta.url), "utf8");
const managementCard = fs.readFileSync(new URL("../apps/web/src/staff/ApplicantManagementCard.tsx", import.meta.url), "utf8");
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

test("regional approval is RED-only and distinct from final National approval", () => {
  assert.match(migration, /national_pending/);
  assert.match(migration, /national_approved/);
  assert.match(migration, /red_decision/);
  assert.match(migration, /national_decision/);
  assert.match(migration, /ra\.role_key='red'/);
  assert.match(migration, /Only the Regional Executive Director can record the regional SIT decision/);
  assert.match(managementCard, /const canSitDecide=roles\.has\("red"\)/);
  assert.match(staff, /Approve for National review/);
  assert.match(staff, /Final approval is not complete until National \/ the Open Bible Administrative Committee acts/);
});

test("SIT is integrated into applicant and staff credentialing surfaces", () => {
  assert.match(pathway, /6\. Secular Income Tithe Waiver/);
  assert.match(app, /\/me\/sit-waiver/);
  assert.match(app, /StaffApplicantPage/);
  assert.match(staff, /Secular Income Tithe Waiver/);
});
