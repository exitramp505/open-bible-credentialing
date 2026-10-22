import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {educationEntriesFromAnswers,educationEntryIsFilled} from "../packages/shared/education-entries.js";
import {MINISTERIAL_APPLICATION_SECTIONS,validateMinisterialApplication} from "../packages/shared/ministerial-application.js";
import {HOLY_SPIRIT_POLICY,MINISTERIAL_POLICIES,OPEN_BIBLE_MANUAL_URL} from "../packages/shared/ministerial-policies.js";

const read = (p)=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("legacy education answers become editable entries, not five empty boxes",()=>{
  const normalized=educationEntriesFromAnswers({collegeEducation1:"Bachelor in Theology, Example Bible College",collegeEducation3:"Graduate coursework",certificateProgram2:"INSTE Discipleship"});
  assert.equal(normalized.schools.length,2);
  assert.equal(normalized.schools[0].notes,"Bachelor in Theology, Example Bible College");
  assert.equal(normalized.schools[1].notes,"Graduate coursework");
  assert.equal(normalized.certificates.length,1);
  assert.match(normalized.certificates[0].notes,/INSTE/);
  assert.deepEqual(educationEntriesFromAnswers({}),{schools:[],certificates:[]});
});
test("new education entries survive a reload and are not truncated at five",()=>{
  const schools=Array.from({length:7},(_,i)=>({id:String(i),schoolName:"School "+i,program:"Ministry",notes:""}));
  const certificate={id:"c1",provider:"INSTE",program:"Discipleship",completed:"2024",notes:""};
  const normalized=educationEntriesFromAnswers({schools,certificates:[certificate],collegeEducation1:"Old ignored when structured records exist"});
  assert.equal(normalized.schools.length,7);
  assert.equal(normalized.schools[0].schoolName,"School 0");
  assert.equal(normalized.certificates[0].program,"Discipleship");
  assert.equal(educationEntryIsFilled(schools[0]),true);
  assert.equal(educationEntryIsFilled({id:"blank",schoolName:""}),false);
});
test("education questions are added on demand and not duplicated in ministry experience",()=>{
  const ministry=MINISTERIAL_APPLICATION_SECTIONS.find(s=>s.key==="ministry_credentials");
  const education=MINISTERIAL_APPLICATION_SECTIONS.find(s=>s.key==="education");
  assert.match(ministry.fields.find(f=>f.key==="otherTrainingPreparation").label,/Apart from formal schools/);
  assert.equal(education.fields.length,0);
  const live=read("apps/web/src/applicant/LiveMinisterialApplication.tsx");
  const demo=read("apps/web/src/applicant/MinisterialApplication.tsx");
  for(const source of [live,demo]){
    assert.match(source,/educationEntriesFromAnswers/);
    assert.match(source,/<EducationEntries/);
    assert.match(source,/<HolySpiritStatement/);
    assert.match(source,/<PolicyReadout/);
  }
  const editor=read("apps/web/src/applicant/EducationEntries.tsx");
  assert.match(editor,/Add .*school/);
  assert.match(editor,/Add .*certificate/);
  assert.match(editor,/Remove/);
});
test("policy explainer is tied to authoritative official resources",()=>{
  assert.match(HOLY_SPIRIT_POLICY.summary.join(" "),/speaking in tongues/);
  assert.match(HOLY_SPIRIT_POLICY.summary.join(" "),/Spirit baptism/i);
  assert.ok(HOLY_SPIRIT_POLICY.sourceUrl.startsWith("https://www.openbible.org/"));
  assert.equal(MINISTERIAL_POLICIES.ministerialCovenantEthics.sourceUrl,OPEN_BIBLE_MANUAL_URL);
  assert.match(MINISTERIAL_POLICIES.tithePolicyAcknowledged.summary.join(" "),/Mission Venture Plan/);
  const view=read("apps/web/src/applicant/ApplicationPolicyReadout.tsx");
  assert.match(view,/<details className="application-policy-details">/);
  assert.match(view,/<summary>Read:/);
  assert.match(view,/sourceLabel/);
});
test("explicit tithe acknowledgement is required with the other statements",()=>{
  const section=MINISTERIAL_APPLICATION_SECTIONS.find(s=>s.key==="statements_standards");
  assert.ok(section.fields.some(f=>f.key==="tithePolicyAcknowledged"&&f.type==="checkbox"));
  const incomplete={
    fullName:"Test Person",email:"test@example.org",phoneNumber:"(419) 555-0123",spiritBaptized:"yes",prayInTongues:"yes",
    humanSexualityStandard:true,statementsOfFaith:true,ministerialCovenantEthics:true,officialStatements:true,substanceStandard:true,
    agreementAccepted:true,authorizationAccepted:true,backgroundCheckAccepted:true,
    certificationName:"Test Person",initials:"TP",approvalDate:"2026-10-22"
  };
  assert.ok(validateMinisterialApplication(incomplete).some(msg=>/tithe/i.test(msg)));
  assert.ok(!validateMinisterialApplication({...incomplete,tithePolicyAcknowledged:true}).some(msg=>/tithe/i.test(msg)));
});
test("the applicant fee report cannot verify payment; only staff action inserts completion progress",()=>{
 const migration=read("supabase/migrations/0069_application_fee_reports_and_staff_verification.sql");
 const report=migration.split("create or replace function public.report_applicant_fee_payment()")[1].split("create or replace function public.current_staff_fee_status")[0];
 const staff=migration.split("create or replace function public.staff_review_application_fee")[1];
 assert.match(report,/status='reported'/);
 assert.doesNotMatch(report,/applicant_pathway_step_progress|status='complete'/);
 assert.match(staff,/app_private.can_manage_application_fee/);
 assert.match(staff,/applicant_pathway_step_progress/);
 assert.match(staff,/status='complete'/);
 assert.match(staff,/needs_follow_up/);
 assert.match(migration,/enable row level security/);
 assert.match(migration,/revoke all on public.application_fee_reviews from public,anon,authenticated/);
 assert.match(migration,/app_private.user_has_role\('credentialing_manager',a.region_id\)/);
 assert.match(migration,/app_private.user_has_role\('regional_administrator',a.region_id\)/);
 assert.match(migration,/app_private.user_has_role\('red',a.region_id\)/);
});
test("applicant and staff fee UIs make verification separate from reporting",()=>{
 const publicPage=read("apps/web/src/applicant/ApplicantApplicationFee.tsx");
 const staff=read("apps/web/src/staff/ApplicationFeeReviewPanel.tsx");
 const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
 const route=read("apps/web/src/applicant/LivePathwayStep.tsx");
 assert.match(publicPage,/I've paid — notify my credentialing office/);
 assert.match(publicPage,/staff must verify|Staff must verify/);
 assert.match(publicPage,/reportApplicantApplicationFeePayment/);
 assert.match(staff,/I checked the payment record/);
 assert.match(staff,/reviewStaffApplicationFee/);
 assert.match(timeline,/ApplicationFeeReviewPanel/);
 assert.match(route,/ApplicantApplicationFee/);
});
