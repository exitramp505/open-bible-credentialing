import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const home=fs.readFileSync(new URL("../apps/web/src/staff/LiveStaffHome.tsx",import.meta.url),"utf8");
const summary=fs.readFileSync(new URL("../apps/web/src/staff/ApplicantSummaryCard.tsx",import.meta.url),"utf8");
const page=fs.readFileSync(new URL("../apps/web/src/staff/StaffApplicantPage.tsx",import.meta.url),"utf8");
const timeline=fs.readFileSync(new URL("../apps/web/src/staff/ApplicantCredentialingTimeline.tsx",import.meta.url),"utf8");
const progress=fs.readFileSync(new URL("../apps/web/src/lib/credentialingProgress.ts",import.meta.url),"utf8");

test("applicant cards use the labeled five-phase progress model",()=>{
  assert.match(home,/ApplicantSummaryCard/);
  assert.doesNotMatch(home,/ApplicantManagementCard/);
  assert.match(summary,/CredentialingPhaseTrack/);
  assert.match(progress,/phaseStates/);
  assert.match(progress,/CREDENTIALING_PHASES/);
  for(const phase of ["Entry & approval","Applicant requirements","Interview readiness","Regional decision","National & completion"]){
    assert.match(progress,new RegExp(phase.replace(/[.*+?^$\{\}()|[\]\\]/g,"\\$&")));
  }
});

test("opening an applicant card navigates to a dedicated applicant file",()=>{
  assert.match(summary,/to=\{"\/staff\/"\+row\.applicationId\}/);
  assert.match(page,/ApplicantCredentialingTimeline/);
  assert.match(page,/to="\/settings\?section=pathway-applicants">(?:Back to Pathway Applicants|← Pathway Applicants)/);
  assert.doesNotMatch(page,/\/staff\?app=/);
});

test("dedicated applicant file shows multiple attention items and direct navigation",()=>{
  assert.match(page,/nextApplicantAction/);
  assert.match(page,/staff-applicant-attention/);
  assert.match(page,/staffApplicantAttention/);
  assert.match(page,/focusStep/);
  assert.match(page,/focusTask\(item\.step,true\)/);
});

test("timeline contains five subtle ordered phases",()=>{
  const phases=[
    "Phase 1 · Entry & approval",
    "Phase 2 · Applicant requirements",
    "Phase 3 · Interview readiness",
    "Phase 4 · Regional decision",
    "Phase 5 · National & completion"
  ];
  let last=-1;
  for(const phase of phases){
    const index=timeline.indexOf(phase);
    assert.ok(index>last,phase+" should appear in order");
    last=index;
  }
});

test("timeline retains all 38 requirements including National-only beneficiary, but organizes phase-two tasks by purpose",()=>{
  const tasks=[...timeline.matchAll(/<Task id="([^"]+)" number=\{(\d+)\} title="([^"]+)"/g)]
    .map((match)=>({id:match[1],number:Number(match[2]),title:match[3]}));
  assert.equal(tasks.length,38);
  assert.deepEqual(tasks.map(task=>task.number).sort((a,b)=>a-b),Array.from({length:38},(_,i)=>i+1));
  assert.equal(new Set(tasks.map(task=>task.id)).size,38);
  for(const id of ["application","uploads","fee","education","references","doctrine",
    "background","sit","life-beneficiary","dr","pathways-intro","our-statements","orientation","regional-orientation","uniquely-you",
    "packet","interview","interview-report","national-vote","credential-issued"]){
      assert.ok(tasks.some(t=>t.id===id),id);
  }
  assert.match(timeline,/RequirementGroup id="application"/);
  assert.match(timeline,/RequirementGroup id="assessment"/);
  assert.match(timeline,/RequirementGroup id="learning"/);
});

test("applicant-owned and externally verified requirements stay visible",()=>{
  for(const label of [
    "Pathways to Credentials introduction",
    "Our Statements",
    "Application for Ministerial Credentials",
    "Application fee",
    "Required document uploads",
    "Educational requirements verified",
    "New Ministers Orientation",
    "Regional / Open Bible East pathway information",
    "Uniquely You profile"
  ]) assert.match(timeline,new RegExp(label.replace(/[.*+?^$\{\}()|[\]\\]/g,"\\$&")));
  assert.match(timeline,/externalTask\("education"/);
  assert.match(timeline,/nativeLearningBody\("orientation"\)/);
});

test("conditional requirements remain visible instead of disappearing",()=>{
  assert.match(timeline,/SIT Waiver — National Office/);
  assert.match(timeline,/Divorce & Remarriage review/);
  assert.match(timeline,/Regional Board D&R action/);
  assert.match(timeline,/Not required/);
});

test("regional, board, and National handoffs stay in one ordered file",()=>{
  for(const label of [
    "Credential file readiness review",
    "Compile & freeze pre-interview packet",
    "Assign interview leader & build committee",
    "Credential interview",
    "Official Credential Applicant Interview Report",
    "RED review of interview recommendation",
    "Regional Board credential vote",
    "Compile final regional / post-interview packet",
    "Submit final credentialing packet to National",
    "National office receives & reviews packet",
    "National Credentialing Committee vote",
    "Record National Committee result",
    "Applicant result displayed / communicated",
    "Credential issued & file completed"
  ]) assert.match(timeline,new RegExp(label.replace(/[.*+?^$\{\}()|[\]\\]/g,"\\$&")));
});
