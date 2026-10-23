import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
 REFERENCE_REMINDER_COOLDOWN_HOURS,
 nextReferenceReminderAt,referenceReminderAvailability,
 referenceReminderHistoryForRequest,referenceStatusDisplay
} from "../packages/shared/reference-reminder-ui.js";

const read=(p)=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
const instant=Date.parse("2026-10-23T14:00:00Z");

test("a reminder is blocked for a full 48 hours, independent of browser state",()=>{
 const reference={status:"sent",lastReminderAt:"2026-10-23T14:00:00Z",reminderReservedAt:null,reminderSending:false};
 assert.equal(REFERENCE_REMINDER_COOLDOWN_HOURS,48);
 assert.equal(nextReferenceReminderAt(reference),"2026-10-25T14:00:00.000Z");
 assert.deepEqual(referenceReminderAvailability(reference,instant+47*3600000),{
  allowed:false,reason:"cooldown",nextAllowedAt:"2026-10-25T14:00:00.000Z"
 });
 assert.deepEqual(referenceReminderAvailability(reference,instant+48*3600000),{
  allowed:true,reason:null,nextAllowedAt:null
 });
});
test("parallel attempts stay blocked even before an email is accepted",()=>{
 const pending={status:"opened",reminderReservedAt:"2026-10-23T14:00:00Z",lastReminderAt:null,reminderSending:true};
 assert.equal(referenceReminderAvailability(pending,instant+49*3600000).reason,"processing");
 const failed={...pending,reminderSending:false};
 assert.equal(referenceReminderAvailability(failed,instant+24*3600000).reason,"cooldown");
 assert.equal(referenceReminderAvailability(failed,instant+49*3600000).allowed,true);
});
test("last successful send or reservation, whichever is later, determines the next available date",()=>{
 const reference={status:"delivered",lastReminderAt:"2026-10-23T12:00:00Z",reminderReservedAt:"2026-10-23T14:00:00Z",reminderSending:false};
 assert.equal(nextReferenceReminderAt(reference),"2026-10-25T14:00:00.000Z");
 assert.equal(referenceReminderAvailability({...reference,status:"submitted"},instant+999999999).reason,"not_eligible");
 assert.equal(referenceReminderAvailability({...reference,status:"expired"},instant+999999999).allowed,false);
 assert.equal(referenceReminderAvailability({status:"queued"},instant).allowed,false);
 assert.equal(referenceReminderAvailability({status:"sent"},instant).allowed,true);
});
test("applicant history is tied to the exact requested reference and ordered newest first",()=>{
 const history=[
  {requestId:"one",sentAt:"2026-10-23T09:00:00Z"},
  {requestId:"two",sentAt:"2026-10-23T10:00:00Z"},
  {requestId:"one",sentAt:"2026-10-23T11:00:00Z"},
  {requestId:"one",sentAt:"invalid"}
 ];
 assert.deepEqual(referenceReminderHistoryForRequest(history,"one").map(r=>r.sentAt),
  ["2026-10-23T11:00:00Z","2026-10-23T09:00:00Z"]);
 assert.deepEqual(referenceReminderHistoryForRequest(history,"two").map(r=>r.sentAt),
  ["2026-10-23T10:00:00Z"]);
});
test("applicant statuses remain readable without relying on status color",()=>{
 assert.deepEqual(referenceStatusDisplay("submitted"),{label:"Completed",tone:"complete"});
 assert.deepEqual(referenceStatusDisplay("opened"),{label:"Link opened",tone:"active"});
 assert.deepEqual(referenceStatusDisplay("sent"),{label:"Awaiting response",tone:"waiting"});
 assert.deepEqual(referenceStatusDisplay("delivery_failed"),{label:"Delivery needs attention",tone:"attention"});
});
test("database reservation is atomic, enforces full two days and covers the optional scheduled job",()=>{
 const sql=read("supabase/migrations/0072_reference_reminder_48h_history.sql");
 assert.match(sql,/add column reminder_reserved_at timestamptz/);
 assert.match(sql,/add column reminder_claim_id uuid/);
 assert.match(sql,/where r\.id=p_request_id and p\.user_id=p_user_id for update of r/);
 assert.match(sql,/for update of r skip locked/);
 assert.equal((sql.match(/interval '48 hours'/g)||[]).length>=3,true);
 assert.doesNotMatch(sql,/interval '24 hours'/);
 assert.match(sql,/v_r\.reminder_claim_id is not null/);
 assert.match(sql,/reminder_reserved_at=clock_timestamp\(\)/);
 assert.match(sql,/reminder_count=reminder_count\+1/);
 assert.match(sql,/if v_r\.reminder_claim_id is null then raise exception 'No pending reminder to finalize'/);
 assert.match(sql,/status in \('submitted','delivered','opened'\)/);
 assert.match(sql,/reminder_claim_id=null/);
});
test("reminder activity is secured to the signed-in owner, exposing dates but never confidential answers",()=>{
 const sql=read("supabase/migrations/0072_reference_reminder_48h_history.sql");
 assert.match(sql,/security definer set search_path=''/);
 assert.match(sql,/p\.user_id=\(select auth\.uid\(\)\)/);
 assert.match(sql,/e\.template_key='reference_reminder'/);
 assert.match(sql,/e\.sent_at is not null/);
 assert.match(sql,/revoke all on function public\.current_applicant_reference_reminder_history\(\) from public,anon,authenticated/);
 assert.match(sql,/grant execute on function public\.current_applicant_reference_reminder_history\(\) to authenticated,service_role/);
 const history=sql.split("create or replace function public.current_applicant_reference_reminder_history()")[1];
 assert.doesNotMatch(history,/answers|flags|error_summary|recipient_email/);
});
test("applicant sees named confirmations, history and next eligibility, not a generic success toast",()=>{
 const page=read("apps/web/src/applicant/LiveReferences.tsx");
 assert.match(page,/Reminder email sent to \$\{result\.recipientName\}/);
 assert.match(page,/referenceReminderAvailability\(item\)/);
 assert.match(page,/referenceReminderHistoryForRequest\(reminderHistory,item\.id\)/);
 assert.match(page,/Next reminder available \$\{referenceDate\(availability\.nextAllowedAt\)\}/);
 assert.match(page,/View reminder history \(\{history\.length\}\)/);
 assert.match(page,/\{item\.recipientName\} on \{referenceDate\(event\.sentAt\)\}/);
 assert.match(page,/of 3 received/);
 assert.match(page,/reference-simple-tracker/);
 assert.match(page,/reference-simple-item/);
 assert.doesNotMatch(page,/reference-progress-emblem/);
 assert.doesNotMatch(page,/<progress max=\{3\}/);
 assert.match(page,/reference-replacement-editor/);
 assert.doesNotMatch(page,/setNotice\("Reminder sent\."\)/);
});
test("applicant-side rate limit does not replace server-side enforcement",()=>{
 const endpoint=read("netlify/functions/reference-remind.js");
 const automatic=read("netlify/functions/jobs-reference-reminders.js");
 assert.match(endpoint,/server_prepare_reference_reminder/);
 assert.match(endpoint,/cooldown \? 429 : 400/);
 assert.match(endpoint,/idempotencyKey: `reference-reminder-\$\{data\.claimId\}`/);
 assert.match(endpoint,/server_mark_reference_email_result/);
 assert.match(endpoint,/recipientName: data\.recipientName/);
 assert.match(automatic,/idempotencyKey: `reference-reminder-\$\{item\.claimId\}`/);
 assert.match(automatic,/server_due_reference_reminders/);
});
test("reference tracker uses the CMC theme rather than isolated ad-hoc cards",()=>{
 const css=read("apps/web/src/styles.css");
 assert.match(css,/\.reference-simple-overview\s*\{/);
 assert.match(css,/\.reference-simple-tracker\s*\{/);
 assert.match(css,/\.reference-simple-summary\s*\{/);
 assert.doesNotMatch(css,/\.reference-progress-emblem\s*\{/);
 assert.match(css,/\.reference-reminder-log\s*\{/);
 assert.match(css,/@media \(max-width: 700px\)/);
 assert.match(css,/min-height: var\(--obe-touch-target\)/);
});
