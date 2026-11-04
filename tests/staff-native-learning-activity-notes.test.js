import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {nativeLearningSummary} from "../packages/shared/staff-native-learning.js";
import {staffRecentMilestones} from "../packages/shared/staff-activity.js";
import {staffApplicantAttention} from "../packages/shared/staff-admin-model.js";
const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const section=(sectionKey,completed,total)=>({sectionKey,completed,total});

test("native learning completion is recorded per published section, not staff approval",()=>{
  const rows=[
    section("pathway_to_credentials",2,2),
    section("our_statements",4,5),
    section("orientation_who_we_are",3,4),
    section("orientation_how_we_function",1,3),
    section("orientation_how_we_minister",0,3),
    section("open_bible_east",1,1)
  ];
  assert.deepEqual(nativeLearningSummary(rows,"pathways-intro",true),
    {available:true,complete:true,completed:2,total:2,label:"Completed"});
  assert.deepEqual(nativeLearningSummary(rows,"orientation",true),
    {available:true,complete:false,completed:4,total:10,label:"4 of 10 lessons completed"});
  assert.equal(nativeLearningSummary(rows,"regional-orientation",true).complete,true);
  assert.equal(nativeLearningSummary(rows,"our-statements",true).label,"4 of 5 lessons completed");
  assert.equal(nativeLearningSummary(rows,"orientation",false).available,false);
  assert.equal(nativeLearningSummary(rows.filter(x=>x.sectionKey!=="orientation_how_we_function"),"orientation",true).available,false);
  assert.equal(nativeLearningSummary([section("orientation_who_we_are",0,0)],"orientation",true).complete,false);
});
test("native course lessons no longer create manual staff external-verification actions",()=>{
  const row={workflowState:"active_pathway",drOpenCount:0,hasOpenException:false,
    doctrineStatus:"completed",backgroundStatus:"complete",sitWaiverStatus:"not_applicable"};
  const records=["pathways-intro","orientation","regional-orientation"].map(key=>
    ({key,status:"needs_follow_up"}));
  assert.deepEqual(staffApplicantAttention(row,[],null,records).map(x=>x.key),[]);
  assert.deepEqual(staffApplicantAttention(row,[],null,[...records,{key:"education",status:"needs_follow_up"}])
    .map(x=>x.key),["external-education"]);
});
test("activity shows all actual decisions, including repeated reviews, without routine saves",()=>{
  const ref={requestId:"ref-1",referenceType:"denominational_leader"};
  const events=[
    {action:"doctrine_response_saved",at:"2026-11-02T18:06:00Z",details:{}},
    {action:"external_requirement_verified",at:"2026-11-03T16:00:00Z",details:{requirement:"application",status:"verified"}},
    {action:"reference_attention_review_recorded",at:"2026-11-02T17:44:00Z",details:{request_id:"ref-1",disposition:"reviewed_no_follow_up"}},
    {action:"reference_attention_review_recorded",at:"2026-11-02T17:43:00Z",details:{request_id:"ref-1",disposition:"reviewed_no_follow_up"}},
    {action:"doctrine_essay_review_saved",at:"2026-11-02T17:02:00Z",details:{score:7}}
  ];
  const display=staffRecentMilestones(events,[ref]);
  assert.equal(display.length,3);
  assert.equal(display[0].label,"Ministerial application verified");
  assert.equal(display[1].label,"Denominational leader reference reviewed");
  assert.equal(display[1].detail,"No further action");
  assert.equal(display[2].label,"Denominational leader reference reviewed");
  assert.equal(display[2].detail,"No further action");
  assert.equal(display[0].at,"2026-11-03T16:00:00Z");
});
test("audit summaries never disclose raw confidential event payloads or email addresses",()=>{
  const events=[{action:"credentialing_invitation_emailed",at:"2026-11-01T17:00:00Z",
    details:{recipient:"private@example.com",providerMessageId:"very-private"}}];
  const display=staffRecentMilestones(events);
  assert.equal(display.length,1);
  assert.deepEqual(Object.keys(display[0]).sort(),["at","detail","key","label"].sort());
  assert.doesNotMatch(JSON.stringify(display),/private@example|very-private/);
});
test("staff pathway no longer requires a separate show/hide button",()=>{
  const page=read("apps/web/src/staff/StaffApplicantPage.tsx");
  assert.doesNotMatch(page,/showFullPathway|View full credentialing pathway|Hide full credentialing pathway/);
  assert.match(page,/<ApplicantCredentialingTimeline/);
  assert.match(page,/Recent decisions/);
  assert.match(page,/staffRecentMilestones\(details\?\.history,references\)/);
  assert.ok(page.indexOf('className="staff-file-control-workspace"')<page.indexOf('<ApplicantCredentialingTimeline'));
});
test("notes use one workspace; collapse preserves typed draft",()=>{
  const page=read("apps/web/src/staff/StaffApplicantPage.tsx");
  const notes=read("apps/web/src/staff/ApplicantNotesPanel.tsx");
  assert.match(page,/notesEverOpened/);
  assert.match(page,/hidden=\{toolsPanel!=="notes"\}/);
  assert.match(page,/notesEverOpened&&<div className="staff-notes-workspace-content"/);
  assert.match(page,/key=\{id\} applicationId=\{id\} onCountChange=\{updateNoteCount\}/);
  assert.match(notes,/New note/);
  assert.match(notes,/Attach to a section \(optional\)/);
  assert.match(notes,/View all /);
  assert.match(notes,/notes\.slice\(0,3\)/);
  assert.match(notes,/addStaffApplicantNote\(applicationId,body\.trim\(\),stage \|\| null\)/);
});
test("learning progress RPC is read-only and requires explicit staff file authorization",()=>{
  const sql=read("supabase/migrations/0091_staff_native_learning_progress.sql");
  assert.match(sql,/current_staff_can_view_application\(p_application_id\)/);
  assert.match(sql,/auth\.uid\(\)/);
  assert.match(sql,/revoke all on function public\.current_staff_applicant_learning_progress\(uuid\)/);
  assert.match(sql,/from public,anon;/);
  assert.match(sql,/applicant_pathway_step_progress pr/);
  assert.match(sql,/ps\.pathway_version_id=a\.pathway_version_id/);
  assert.doesNotMatch(sql,/update public\.|delete from public\.|insert into public\./i);
});
test("genuinely external education/report reviews retain their original controls",()=>{
  const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  assert.match(timeline,/nativeLearningBody\("orientation"\)/);
  assert.match(timeline,/nativeLearningBody\("pathways-intro"\)/);
  assert.match(timeline,/nativeLearningBody\("regional-orientation"\)/);
  assert.match(timeline,/externalTask\("education"/);
  assert.match(timeline,/externalTask\("uniquely-you"/);
  assert.match(timeline,/canNationalPrivateForms&&/);
});
