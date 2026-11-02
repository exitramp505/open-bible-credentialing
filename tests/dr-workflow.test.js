import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createDRInterviewAutosaver} from "../packages/shared/dr-interview-autosave.js";
const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("rapid edits are serialized, preserving newest interview notes",async()=>{
  const saved=[];let release;
  const autosave=createDRInterviewAutosaver({save:async(value)=>{
    saved.push(value);
    if(saved.length===1)await new Promise(resolve=>release=resolve);
  },delayMs:100000});
  autosave.update({summary:"first"});
  const one=autosave.flush();
  await Promise.resolve();await Promise.resolve();
  autosave.update({summary:"latest"});
  release();
  await one;
  await autosave.flush();
  assert.equal(saved.at(-1).summary,"latest");
  assert.equal(autosave.dirty(),false);
});

test("failed interview saves remain dirty for retry",async()=>{
  let count=0;const states=[];
  const autosave=createDRInterviewAutosaver({save:async()=>{if(++count===1)throw new Error("Unavailable");},onStatus:s=>states.push(s),delayMs:100000});
  autosave.update({summary:"Important"});
  await assert.rejects(autosave.flush(),/Unavailable/);
  assert.equal(autosave.dirty(),true);
  await autosave.flush();
  assert.equal(autosave.dirty(),false);
  assert.ok(states.includes("error"));
});

test("D&R workflow includes Jotform fields, account assignment and explicit RED and Board decisions",()=>{
  const panel=read("apps/web/src/staff/DRCaseWorkspace.tsx");
  const src=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  assert.match(panel,/Former spouse/);
  assert.match(panel,/Scriptural cause/);
  assert.match(panel,/Counseling/);
  assert.match(panel,/Resend to RED/);
  assert.match(panel,/Reassign/);
  assert.match(panel,/Complete interview/);
  assert.match(panel,/RED recommendation/);
  assert.match(panel,/Regional Board action/);
  assert.match(src,/DRReviewPanel/);
  const sql=read("supabase/migrations/0082_dr_assignment_and_workflow.sql");
  assert.match(sql,/assigned_interviewer_user_id.*v_red/s);
  assert.match(sql,/owner_red_user_id/);
  assert.match(sql,/current_staff_can_view_application/);
  assert.match(sql,/two-thirds regional board threshold/);
  assert.match(sql,/reference.*role|staff_dr_assign/);
});

test("notification delivery is server-only and hides private family history",()=>{
  const src=read("netlify/functions/_dr-notifications.js");
  assert.match(src,/server_claim_dr_notifications/);
  assert.match(src,/Idempotency|idempotencyKey/);
  assert.doesNotMatch(src,/formerSpouseName|marriageHistory|basisExplanation/);
  const handler=read("netlify/functions/dr-notify.js");
  assert.match(handler,/staff_dr_queue_reminder/);
  assert.match(handler,/referenceSendingError/);
});
