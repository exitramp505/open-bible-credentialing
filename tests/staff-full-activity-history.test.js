import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {staffActivityHistory,staffRecentMilestones} from "../packages/shared/staff-activity.js";

const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

const review=(date,disposition="reviewed_no_follow_up")=>({
  action:"reference_attention_review_recorded",
  at:date,
  details:{request_id:"reference-1",disposition}
});

test("meaningful audit history is not truncated to six or deduplicated by decision",()=>{
  const events=Array.from({length:12},(_,i)=>review(
    new Date(Date.UTC(2026,10,3,10,i)).toISOString(),
    i%2?"follow_up_required":"reviewed_no_follow_up"
  ));
  const complete=staffRecentMilestones(events);
  assert.equal(complete.length,12);
  assert.equal(new Set(complete.map(x=>x.key)).size,12);
  assert.equal(complete[0].at,events[11].at);
  assert.equal(complete[11].at,events[0].at);
  assert.equal(staffRecentMilestones(events,[],6).length,6);
});

test("complete log includes routine saves but does not reveal submitted answer text",()=>{
  const events=[
    review("2026-11-03T12:00:00Z"),
    {action:"doctrine_response_saved",at:"2026-11-03T12:01:00Z",
      details:{question_id:"123",sensitive_answer:"Never display this answer"}},
    {action:"resend_invite",at:"2026-11-03T12:02:00Z",details:{email:"private@example.test"}},
    {action:"future_unknown_event",at:"2026-11-03T12:03:00Z",
      details:{private_details:"Never display private details"}}
  ];
  const milestones=staffRecentMilestones(events);
  assert.equal(milestones.length,2);
  assert.equal(milestones[0].label,"Credentialing invitation resent");
  assert.equal(milestones[1].label,"Reference reviewed");
  const complete=staffActivityHistory(events,[],{includeRoutine:true});
  assert.equal(complete.length,4);
  assert.equal(complete[0].label,"Other activity recorded");
  assert.equal(complete[2].label,"Doctrinal assessment response saved");
  assert.ok(!JSON.stringify(complete).includes("Never display"));
  assert.ok(!JSON.stringify(complete).includes("private@example.test"));
});

test("events with the same action and timestamp still remain separate",()=>{
  const time="2026-11-03T12:00:00Z";
  const events=[review(time),review(time)];
  const complete=staffRecentMilestones(events);
  assert.equal(complete.length,2);
  assert.notEqual(complete[0].key,complete[1].key);
});

test("overview is six by default with a full-history and routine-saves disclosure",()=>{
  const page=read("apps/web/src/staff/StaffApplicantPage.tsx");
  const css=read("apps/web/src/staff/staff-applicant-overview.css");
  assert.match(page,/milestones\.slice\(0,6\)/);
  assert.match(page,/showAllMilestones/);
  assert.match(page,/staffActivityHistory\(details\?\.history,references,\{includeRoutine:true\}\)/);
  assert.match(page,/Show all /);
  assert.match(page,/meaningful events/);
  assert.match(page,/complete log/);
  assert.match(page,/setIncludeRoutineSaves\(false\)/);
  assert.match(page,/setShowAllMilestones\(false\)/);
  assert.match(css,/\.staff-applicant-file \.staff-activity-expand/);
  assert.match(css,/\.staff-applicant-file \.staff-activity-routine/);
});
