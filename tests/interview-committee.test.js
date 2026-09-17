import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../supabase/migrations/0036_interview_committee_management.sql", import.meta.url), "utf8");
const hardening = fs.readFileSync(new URL("../supabase/migrations/0037_interview_committee_hardening.sql", import.meta.url), "utf8");
const privacy = fs.readFileSync(new URL("../supabase/migrations/0038_interview_committee_portal_privacy.sql", import.meta.url), "utf8");
const client = fs.readFileSync(new URL("../apps/web/src/lib/interviewCommittees.ts", import.meta.url), "utf8");
const staffPanel = fs.readFileSync(new URL("../apps/web/src/staff/InterviewCommitteePanel.tsx", import.meta.url), "utf8");
const portal = fs.readFileSync(new URL("../apps/web/src/public-intake/InterviewCommitteePortal.tsx", import.meta.url), "utf8");
const endpoint = fs.readFileSync(new URL("../netlify/functions/interview-committee.js", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("../apps/web/src/App.tsx", import.meta.url), "utf8");
const managementCard = fs.readFileSync(new URL("../apps/web/src/staff/ApplicantManagementCard.tsx", import.meta.url), "utf8");

test("committee model encodes Josh's required interview composition", () => {
  assert.match(migration, /regionalBoardMembers/);
  assert.match(migration, /localCredentialedMinisters/);
  assert.match(migration, /v_board < 2/);
  assert.match(migration, /v_local_ministers < 1/);
  assert.match(migration, /At least two Regional Board members/);
  assert.match(migration, /Open Bible credentialed minister from the applicant church or local area/);
  assert.match(migration, /v_total < 3/);
});

test("committee membership is independent of staff accounts but can optionally link a platform user", () => {
  assert.match(migration, /linked_user_id uuid references public\.user_accounts/);
  assert.match(migration, /name text not null/);
  assert.match(migration, /email text not null/);
  assert.match(migration, /additional_role_label/);
  assert.match(migration, /is_regional_board_member/);
  assert.match(migration, /is_open_bible_credentialed_minister/);
});

test("committee access uses hashed expiring revocable tokens", () => {
  assert.match(migration, /interview_committee_access_tokens/);
  assert.match(migration, /token_hash bytea not null unique/);
  assert.match(migration, /extensions\.gen_random_bytes\(32\)/);
  assert.match(migration, /extensions\.digest\(v_token,'sha256'\)/);
  assert.match(migration, /expires_at timestamptz not null/);
  assert.match(migration, /revoked_at timestamptz/);
  assert.match(migration, /update app_private\.interview_committee_access_tokens set revoked_at=now\(\)/);
  assert.doesNotMatch(migration, /token text not null/);
});

test("browser links keep the bearer secret in the URL fragment and send it only by POST", () => {
  assert.match(client, /\/interview\/committee#token=/);
  assert.match(client, /window\.location\.hash/);
  assert.match(client, /method: "POST"/);
  assert.match(client, /body: JSON\.stringify\(body\)/);
  assert.doesNotMatch(endpoint, /searchParams\.get\(["']token/);
  assert.match(endpoint, /request\.method !== "POST"/);
  assert.match(endpoint, /MAX_BODY_BYTES/);
});

test("public token portal RPCs are service-role only", () => {
  assert.match(hardening, /revoke all on function public\.server_interview_committee_context\(text\) from public,anon,authenticated/);
  assert.match(hardening, /grant execute on function public\.server_interview_committee_context\(text\) to service_role/);
  assert.match(hardening, /server_leader_add_interview_committee_member/);
  assert.match(hardening, /server_interview_committee_document_access/);
  assert.match(migration, /revoke all on app_private\.interview_committee_access_tokens from public,anon,authenticated/);
});

test("regional staff committee permissions use the live three-argument role helper", () => {
  assert.match(hardening, /user_has_role\('credentialing_manager',t\.region_id,null\)/);
  assert.match(hardening, /user_has_role\('regional_administrator',t\.region_id,null\)/);
  assert.match(hardening, /user_has_role\('red',t\.region_id,null\)/);
  assert.match(hardening, /user_has_role\('interview_coordinator',t\.region_id,null\)/);
});

test("roster or packet changes reopen a ready committee and revoke participant access", () => {
  assert.match(migration, /reopen_interview_committee_after_change/);
  assert.match(migration, /packet_superseded/);
  assert.match(migration, /trg_interview_packet_superseded_reopens_committee/);
  assert.match(hardening, /v_was_ready/);
  assert.match(hardening, /not m\.is_leader/);
});

test("ordinary participants receive sanitized roster metadata", () => {
  assert.match(privacy, /if v_member\.is_leader then/);
  assert.match(privacy, /'email',''/);
  assert.match(privacy, /'phone',null/);
  assert.match(privacy, /'accessActive',false/);
  assert.match(privacy, /'qualificationNote',null/);
});

test("staff and public UI expose the committee workflow without extending into interview reporting", () => {
  assert.match(staffPanel, /Assign interview leader/);
  assert.match(staffPanel, /Confirm committee ready/);
  assert.match(staffPanel, /Move committee to current packet/);
  assert.match(portal, /Roster validation/);
  assert.match(portal, /Add an interviewer/);
  assert.match(portal, /Create packet link/);
  assert.match(managementCard, /InterviewCommitteePanel/);
  assert.match(app, /path="\/interview\/committee"/);
  assert.doesNotMatch(portal, /Interview Report|committee recommendation|RED approval/i);
});
