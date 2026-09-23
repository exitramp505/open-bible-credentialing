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
  assert.match(page,/Back to applicants|← Applicants/);
  assert.doesNotMatch(page,/\/staff\?app=/);
});

test("dedicated applicant file keeps one expandable do-next action",()=>{
  assert.match(page,/nextApplicantAction/);
  assert.match(page,/applicant-file-next/);
  assert.match(page,/<small>Do next<\/small>/);
  assert.match(page,/nextExpanded/);
  assert.match(page,/focusStep/);
  assert.match(page,/Work on this task|Open next step/);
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

test("timeline exposes all 37 credentialing requirements in sequence",()=>{
  const tasks=[...timeline.matchAll(/<Task id="([^"]+)" number=\{(\d+)\} title="([^"]+)"/g)]
    .map((match)=>({id:match[1],number:Number(match[2]),title:match[3]}));
  assert.equal(tasks.length,37);
  assert.deepEqual(tasks.map((task)=>task.number),Array.from({length:37},(_,index)=>index+1));
  assert.deepEqual(tasks.map((task)=>task.id),[
    "ga","routing","district-review","red-intake","account",
    "pathways-intro","our-statements","application","fee","uploads","education","references","orientation",
    "doctrine","regional-orientation","uniquely-you","background","sit","dr",
    "file-review","packet","committee","committee-composition","schedule","committee-prep","interview","interview-report",
    "red-final","regional-board","dr-board","post-interview-packet","national-submit",
    "national-review","national-vote","national-result","applicant-result","credential-issued"
  ]);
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
  assert.match(timeline,/External \/ manual verification/);
  assert.match(timeline,/External \/ Pathwright verification/);
});

test("conditional requirements remain visible instead of disappearing",()=>{
  assert.match(timeline,/Secular Income Tithe waiver/);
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
