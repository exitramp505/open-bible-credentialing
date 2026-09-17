import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../supabase/migrations/0042_interview_scheduling_workspace.sql", import.meta.url), "utf8");
const client = fs.readFileSync(new URL("../apps/web/src/lib/interviewWorkspace.ts", import.meta.url), "utf8");
const staff = fs.readFileSync(new URL("../apps/web/src/staff/InterviewWorkspacePanel.tsx", import.meta.url), "utf8");
const managementCard = fs.readFileSync(new URL("../apps/web/src/staff/ApplicantManagementCard.tsx", import.meta.url), "utf8");
const portal = fs.readFileSync(new URL("../apps/web/src/public-intake/InterviewWorkspacePortalSection.tsx", import.meta.url), "utf8");
const committeePortal = fs.readFileSync(new URL("../apps/web/src/public-intake/InterviewCommitteePortal.tsx", import.meta.url), "utf8");
const endpoint = fs.readFileSync(new URL("../netlify/functions/interview-committee.js", import.meta.url), "utf8");

test("chunk 4 creates a separate interview session lifecycle without implementing Form 7.0", () => {
  assert.match(migration,/create table if not exists app_private\.interview_sessions/);
  assert.match(migration,/discussion_complete/);
  assert.match(migration,/'officialReportAvailable',false/);
  assert.match(migration,/official .*Interview Report and recommendation are completed in the next workflow step/);
  assert.doesNotMatch(migration,/committee_credential_recommendation/);
  assert.doesNotMatch(migration,/red_approved/);
});

test("scheduling distinguishes applicant join time from committee prep", () => {
  assert.match(migration,/scheduled_at timestamptz/);
  assert.match(migration,/prep_minutes integer not null default 20/);
  assert.match(migration,/scheduled_at-make_interval\(mins=>v_session\.prep_minutes\)/);
  assert.match(staff,/Applicant interview date & time/);
  assert.match(staff,/Committee prep before applicant/);
  assert.match(portal,/Waiting-room workflow is enabled/);
});

test("workspace includes current resource-kit guidance and applicant prep", () => {
  assert.match(migration,/1lk5JBr_JAC9qdXrPsnBKcIoiXeQ8I9w7dxmwJAuyT1g/);
  assert.match(migration,/at least one or two questions from each category/);
  assert.match(migration,/Business-casual attire/);
  assert.match(migration,/Spouse participation is encouraged and welcomed/);
  assert.match(migration,/Conclude the interview with prayer/);
  assert.match(staff,/Pre-interview call/);
  assert.match(staff,/staff-only and is not shown to committee participants/);
});

test("native interview question bank is grouped and assignable", () => {
  for (const category of [
    "Personal Testimony","Calling","Family","Education","Key Relationships and Influences",
    "Employment History","Ministry History","Authority — Response To and Use Of",
    "Character — Integrity","Character — Sexual Purity","Character — Money Management",
    "Theological Alignment","Mental / Emotional Health","Physical Health",
    "History of Substance Use / Abuse","People Skills","Spiritual Disciplines","Leadership",
    "Questions for the Applicant’s Spouse","Closing Question"
  ]) assert.match(migration,new RegExp(category.replace(/[.*+?^$\{\}()|[\]\\]/g,"\\$&")));
  assert.match(migration,/interview_question_assignments/);
  assert.match(staff,/Save question plan/);
  assert.match(portal,/Your assigned questions/);
});

test("question assignments only target active members of the same committee", () => {
  assert.match(migration,/assigned_member_id uuid references app_private\.interview_committee_members/);
  assert.match(migration,/id=v_member and committee_id=p_committee_id and status='active'/);
  assert.match(migration,/Assigned interviewer is not an active member of this committee/);
});

test("meeting links are restricted to http or https", () => {
  assert.match(migration,/Meeting link must use http or https/);
  assert.match(migration,/v_meeting_url !~\* '\^https\?:\/\/'/);
});

test("participant packet access closes when discussion ends while leader remains for report handoff", () => {
  assert.match(migration,/participant packet links close immediately/);
  assert.match(migration,/not m\.is_leader/);
  assert.match(migration,/committee deliberately remains in_progress/);
  assert.match(staff,/Official Interview Report is still pending/);
  assert.match(portal,/Official report pending/);
});

test("staff and leader can run the workspace but participant mutation stays server-scoped", () => {
  assert.match(client,/current_staff_interview_workspace/);
  assert.match(client,/savePortalInterviewSchedule/);
  assert.match(client,/completePortalInterviewDiscussion/);
  assert.match(migration,/grant execute on function public\.server_leader_save_interview_schedule\(text,jsonb\) to service_role/);
  assert.match(migration,/revoke all on function public\.server_leader_save_interview_schedule\(text,jsonb\) from public,anon,authenticated/);
});

test("committee endpoint exposes only supported leader workspace actions", () => {
  assert.match(endpoint,/action === "saveSchedule"/);
  assert.match(endpoint,/action === "saveQuestionPlan"/);
  assert.match(endpoint,/action === "updateChecklist"/);
  assert.match(endpoint,/action === "startInterview"/);
  assert.match(endpoint,/action === "completeDiscussion"/);
  assert.match(endpoint,/server_leader_complete_interview_discussion/);
});

test("staff applicant and token portal both render the same workspace", () => {
  assert.match(managementCard,/InterviewWorkspacePanel/);
  assert.match(committeePortal,/InterviewWorkspacePortalSection/);
  assert.match(committeePortal,/workspace=\{context\.workspace\}/);
});

test("starting interview requires a confirmed compliant committee and schedule", () => {
  assert.match(migration,/committee must be confirmed ready before the interview begins/i);
  assert.match(migration,/Committee requirements are not currently satisfied/);
  assert.match(migration,/Schedule the applicant interview before starting it/);
  assert.match(migration,/set status='in_progress'/);
});
