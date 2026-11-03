import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const sql=read("supabase/migrations/0097_staff_applicant_archive_restore_and_delete.sql");
const controls=read("apps/web/src/staff/ApplicantFileActions.tsx");
const client=read("apps/web/src/lib/staffApplicants.ts");
const card=read("apps/web/src/staff/ApplicantSummaryCard.tsx");
const home=read("apps/web/src/staff/LiveStaffHome.tsx");
const applicant=read("apps/web/src/applicant/LiveApplicantHome.tsx");
const guard=read("apps/web/src/applicant/ApplicantHoldGate.tsx");
const app=read("apps/web/src/App.tsx");
const page=read("apps/web/src/staff/StaffApplicantPage.tsx");

test("one audited, role-checked pause and resume RPC preserves an exact prior stage",()=>{
  assert.ok(sql.includes("add column if not exists hold_restore_state text"));
  assert.ok(sql.includes("app_private.staff_set_applicant_hold("));
  assert.ok(sql.includes("app_private.current_staff_can_view_application(p_application_id)"));
  assert.ok(sql.includes("app_private.user_has_role('credentialing_manager',v_region)"));
  assert.ok(sql.includes("hold_restore_state=v_file.workflow_state"));
  assert.ok(sql.includes("v_restore:=v_file.hold_restore_state"));
  assert.ok(sql.includes("workflow_state=v_restore,hold_restore_state=null"));
  assert.ok(sql.includes("credentialing_file_paused"));
  assert.ok(sql.includes("credentialing_file_resumed"));
  assert.ok(sql.includes("grant execute on function public.staff_set_applicant_hold(uuid,boolean,text)"));
  assert.ok(client.includes('rpc("staff_set_applicant_hold"'));
});

test("archiving a paused file retains enough state for restore followed by resume",()=>{
  assert.ok(sql.includes("prior_workflow_state=v_file.workflow_state"));
  assert.ok(sql.includes("workflow_state=v_restore,prior_workflow_state=null"));
  assert.ok(!sql.includes("hold_restore_state=null,prior_workflow_state=null"));
  assert.ok(sql.includes("credentialing_file_archived"));
  assert.ok(sql.includes("credentialing_file_restored"));
});

test("hold blocks ongoing lesson submissions, applicant edits and storage uploads",()=>{
  assert.ok(sql.includes("'withdrawn','declined','archived','on_hold'"));
  assert.ok(sql.includes("guard_paused_applicant_write"));
  for(const table of [
    "public.form_submissions","public.applicant_pathway_step_progress",
    "app_private.applicant_lesson_quiz_answers","public.doctrine_attempts"
  ])assert.ok(sql.includes("on "+table));
  assert.ok(sql.includes("a.workflow_state not in ('archived','on_hold')"));
  assert.ok(applicant.includes('if(next.workflowState==="on_hold")return;'));
  assert.ok(applicant.includes("Your pathway is on hold"));
  assert.ok(guard.includes('state==="held"'));
  for(const path of ["/me/application","/me/uploads","/me/references","/me/doctrine","/me/pathway/:sectionKey/:stepKey"]){
    assert.ok(app.includes('path="'+path+'" element={<ApplicantHoldGate>'));
  }
});

test("both dashboard and individual applicant share the same file actions",()=>{
  assert.ok(controls.includes('action==="hold"'));
  assert.ok(controls.includes('action==="resume"'));
  assert.ok(controls.includes('action==="archive"'));
  assert.ok(controls.includes('action==="restore"'));
  assert.ok(controls.includes("Reason for archiving"));
  assert.ok(controls.includes("Reason for hold (optional)"));
  assert.ok(controls.includes("setStaffApplicantHold("));
  assert.ok(controls.includes("setStaffApplicantArchive("));
  assert.ok(card.includes("<ApplicantFileActions"));
  assert.ok(page.includes("<ApplicantFileActions"));
  assert.ok(card.includes("onChanged={onChanged}"));
  assert.ok(page.includes("onChanged={async()=>{await refresh();}}"));
});

test("after lifecycle changes the main list immediately moves to the matching tab",()=>{
  assert.ok(home.includes('{id:"on_hold",label:"On hold"}'));
  assert.ok(home.includes('{id:"archived",label:"Archived"}'));
  assert.ok(home.includes('if(state==="on_hold")return "on_hold"'));
  assert.ok(home.includes("setTab(bucketFor(state))"));
  assert.ok(home.includes("await refresh()"));
  assert.ok(home.includes("onChanged={afterFileAction}"));
  assert.ok(card.includes('row.workflowState==="on_hold"'));
  assert.ok(card.includes("!inactive&&<div"));
});

test("missing database migration is explained instead of a generic archive error",()=>{
  assert.ok(controls.includes('code==="PGRST202"'));
  assert.ok(controls.includes("not active in the database yet"));
  assert.ok(controls.includes("role=\"alert\""));
});
