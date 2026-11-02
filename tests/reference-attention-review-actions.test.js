import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {referenceAttentionReasons,referenceAttentionState} from "../packages/shared/reference-review.js";

const reference={
  requestId:"example",
  status:"submitted",
  flags:{restrictionConcern:true},
  answers:{restrictionExplanation:"A confidential concern"}
};
const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("completed reference with an unreviewed concern requires staff action",()=>{
  const reasons=referenceAttentionReasons(reference.flags,reference.answers);
  assert.equal(reasons.length,1);
  const state=referenceAttentionState({...reference,review:null});
  assert.equal(state.needsAction,true);
  assert.equal(state.label,"Complete · Needs review");
});

test("follow-up stays visible without editing the submitted reference",()=>{
  const state=referenceAttentionState({...reference,review:{
    disposition:"follow_up_required",note:"Contact regional leadership."
  }});
  assert.equal(state.flagged,true);
  assert.equal(state.needsAction,true);
  assert.equal(state.label,"Follow-up needed");
});

test("reviewed with no further action changes the staff indicator but retains the warning",()=>{
  const reviewed={...reference,review:{
    disposition:"reviewed_no_follow_up",note:"Reviewed supporting records."
  }};
  assert.deepEqual(referenceAttentionReasons(reviewed.flags,reviewed.answers),
    referenceAttentionReasons(reference.flags,reference.answers));
  assert.deepEqual(referenceAttentionState(reviewed),{
    flagged:true,needsAction:false,label:"Reviewed"
  });
});

test("both staff reference pages share one decision form and refresh after save",()=>{
  const detail=read("apps/web/src/staff/ApplicantReferencesStep.tsx");
  const queue=read("apps/web/src/staff/StaffReferences.tsx");
  for(const ui of [detail,queue]){
    assert.match(ui,/ReferenceAttentionReview/);
    assert.match(ui,/referenceAttentionState/);
  }
  assert.match(detail,/onSaved=\{refreshParent\}/);
  assert.match(queue,/onSaved=\{refresh\}/);
  assert.match(detail,/canReview=\{canReview\}/);
  const form=read("apps/web/src/staff/ReferenceAttentionReview.tsx");
  assert.match(form,/Needs follow-up/);
  assert.match(form,/Reviewed — no further action/);
  assert.match(form,/Review note/);
  assert.match(form,/onSaved\(\)/);
  assert.match(form,/reference\.review\.recordedBy/);
  assert.match(form,/maxLength=\{1500\}/);
});

test("review decisions use authenticated RPCs and preserve submitted reference data",()=>{
  const client=read("apps/web/src/lib/references.ts");
  assert.match(client,/current_staff_reference_attention_reviews/);
  assert.match(client,/record_staff_reference_attention_review/);
  const sql=read("supabase/migrations/0081_reference_attention_reviews.sql");
  assert.match(sql,/app_private\.reference_attention_reviews enable row level security/);
  assert.match(sql,/revoke all on app_private\.reference_attention_reviews from public,anon,authenticated/);
  assert.match(sql,/current_staff_can_view_application/);
  assert.match(sql,/user_has_role\('district_director'/);
  assert.match(sql,/v_reference\.status<>'submitted'/);
  assert.match(sql,/char_length\(v_note\)<1/);
  assert.match(sql,/insert into public\.audit_events/);
  assert.doesNotMatch(sql,/update\s+public\.reference_submissions/i);
  assert.doesNotMatch(sql,/update\s+public\.reference_requests/i);
});

test("save button never silently disables for a missing required review note",()=>{
  const form=read("apps/web/src/staff/ReferenceAttentionReview.tsx");
  assert.match(form,/<form noValidate onSubmit=/);
  assert.match(form,/Review note <span className="reference-review-required">\(required\)<\/span>/);
  assert.match(form,/setError\(requiredNoteMessage\)/);
  assert.match(form,/noteInput\.current\?\.focus\(\)/);
  assert.match(form,/type="submit" disabled=\{busy\}/);
  assert.doesNotMatch(form,/disabled=\{busy\|\|!disposition\|\|!note\.trim\(\)\}/);
  assert.match(form,/aria-invalid=\{error===requiredNoteMessage\}/);
  assert.match(form,/Review decision saved\./);
  assert.match(form,/Review saved\. Refresh the references/);
});
