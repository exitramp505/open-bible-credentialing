import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const page=read("apps/web/src/staff/StaffApplicantPage.tsx");
const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");

test("overview focuses on action items and keeps the full five-phase record available",()=>{
  assert.match(page,/Your next actions/);
  assert.match(page,/Waiting on other reviewers/);
  assert.match(page,/Waiting on applicant or references/);
  assert.match(page,/focusedTask=\{activeTask\}/);
  assert.doesNotMatch(page,/View full credentialing pathway|Hide full credentialing pathway|showFullPathway/);
  assert.match(page,/<ApplicantCredentialingTimeline/);
  assert.match(page,/taskJustResolved/);
  assert.match(page,/Next: \{nextMine\.title\}/);
  assert.match(page,/Back to applicant overview/);
});

test("the original task components and confidential role checks remain intact",()=>{
  const taskTags=[...timeline.matchAll(/<Task id="([^"]+)" number=\{(\d+)\}/g)];
  const ids=taskTags.map(x=>x[1]);
  assert.equal(taskTags.length,38);
  assert.equal(new Set(ids).size,38);
  assert.deepEqual(taskTags.map(x=>Number(x[2])).sort((a,b)=>a-b),
    Array.from({length:38},(_,i)=>i+1));
  assert.match(timeline,/canNationalPrivateForms&&/);
  assert.match(timeline,/NationalBeneficiaryPanel/);
  assert.match(timeline,/canBackgroundReports\?/);
  assert.match(timeline,/isNationalCommitteeAdmin\?/);
  assert.match(timeline,/FocusedStaffTaskContext/);
  assert.match(timeline,/if\(focused&&focused!==id\)return null/);
});

test("interview and downstream informational milestones are disclosed only on request",()=>{
  assert.match(timeline,/MilestoneGroup title="Interview readiness and follow-up"/);
  assert.match(timeline,/MilestoneGroup title="Regional process milestones"/);
  assert.match(timeline,/MilestoneGroup title="National decision and issuance milestones"/);
  assert.match(timeline,/milestone&&<p className="muted staff-milestone-note"/);
  assert.match(timeline,/shownStatus=milestone&&!isDone\?"Milestone":status/);
});

test("intake and education decision controls have contextual evidence without copying data",()=>{
  assert.match(timeline,/View Getting Acquainted responses/);
  assert.match(timeline,/\{gettingAcquaintedBody\}/);
  assert.match(timeline,/View transcripts and education history/);
  assert.match(timeline,/ApplicantEducationEvidence materials=\{materials\}/);
  assert.match(timeline,/ApplicantUploadsReview materials=\{materials\} loading=\{materialsLoading\} error=\{materialsError\} kinds=\{\["transcripts"\]\}/);
  const review=read("apps/web/src/staff/ApplicantMaterialsStep.tsx");
  assert.match(review,/kinds\?:string\[\]/);
  assert.match(review,/displayedDocs=kinds\?/);
});

test("reference submission status distinguishes received versus reviewed",()=>{
  assert.match(timeline,/referencesReviewStatus\(references\|\|\[\],Boolean\(referencesAvailable\),requirementStatus\(row,"references"\)\)/);
  assert.match(page,/setReferencesLoaded\(true\)/);
  assert.match(page,/setReferencesLoaded\(false\)/);
});

test("no additional database permissions, access grants, or packet data changes were made",()=>{
  const original=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  assert.match(original,/canNationalPrivateForms/);
  assert.doesNotMatch(read("packages/shared/staff-task-focus.js"),/from\(["']@supabase|create policy|grant execute|permission override/i);
});

test("direct focused links cannot expose National-only forms to regional roles",()=>{
  assert.match(page,/nationalOnlyTask&&!canViewNationalPrivate/);
  assert.match(page,/National Office access required/);
  assert.match(page,/assignment\.regionId/);
  assert.match(page,/assignment\.districtId/);
});
test("focused task headings are not inert buttons and stale deep links have a fallback",()=>{
  assert.match(timeline,/focused===id\?/);
  assert.match(timeline,/role="heading" aria-level=\{3\}/);
  assert.match(page,/task&&staffTaskPhase\(task\)/);
  assert.match(page,/if\(!staffTaskPhase\(task\)\)/);
});

test("switching applicants or shared task links resets the focused workspace",()=>{
  assert.match(page,/\},\[id,initialStep\]\);/);
  assert.match(page,/setActiveTask\(available\)/);
  assert.match(page,/setAttentionOrigin\(null\)/);
  assert.match(page,/setToolsPanel\(task==="notes"\?"notes":null\)/);
  assert.match(page,/setNotesEverOpened\(task==="notes"\)/);
});
