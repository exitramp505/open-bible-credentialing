import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../supabase/migrations/0034_interview_packet_builder.sql", import.meta.url), "utf8");
const hardening = fs.readFileSync(new URL("../supabase/migrations/0035_interview_packet_hardening.sql", import.meta.url), "utf8");
const panel = fs.readFileSync(new URL("../apps/web/src/staff/InterviewPacketPanel.tsx", import.meta.url), "utf8");
const view = fs.readFileSync(new URL("../apps/web/src/staff/InterviewPacketView.tsx", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("../apps/web/src/App.tsx", import.meta.url), "utf8");
const timeline = fs.readFileSync(new URL("../apps/web/src/staff/ApplicantCredentialingTimeline.tsx", import.meta.url), "utf8");

test("packet framework is reusable for interview, board, and National packet stages", () => {
  assert.match(migration, /'pre_interview','post_interview','national_final'/);
  assert.match(migration, /unique\(application_id, packet_type, version\)/);
  assert.match(migration, /snapshot jsonb not null/);
  assert.match(hardening, /supersede_prior_credential_packet/);
});

test("pre-interview packet assembles the credentialing record and readiness state", () => {
  for (const token of [
    "gettingAcquainted",
    "credentialApplication",
    "documents",
    "references",
    "doctrine",
    "backgroundCheck",
    "divorceRemarriage",
    "interviewPreparation"
  ]) assert.match(migration, new RegExp(token));
  assert.match(migration, /readyForInterview/);
  assert.match(migration, /Orientation \/ Pathwright completion/);
  assert.match(migration, /Not yet tracked natively/);
});

test("interview packet does not duplicate high-risk identity and restricted source documents", () => {
  assert.match(migration, /in \('photo','resume','transcripts'\)/);
  assert.doesNotMatch(migration, /in \('photo','resume','transcripts','immigration'\)/);
  assert.match(migration, /Restricted report remains in the protected background-check workflow/);
  assert.match(migration, /Detailed D&R interview material stays in the protected D&R workflow/);
  assert.match(hardening, /socialsecuritynumber/);
  assert.match(hardening, /taxpayeridentificationnumber/);
  assert.doesNotMatch(hardening, /not like '%tin%'/);
});

test("packet building is audited and role-scoped", () => {
  assert.match(migration, /staff_can_build_interview_packet/);
  assert.match(migration, /user_has_role\('interview_coordinator'/);
  assert.match(migration, /user_has_role\('credentialing_manager'/);
  assert.match(migration, /pre_interview_packet_built/);
  assert.match(migration, /current_staff_can_view_application/);
});

test("staff UI can build frozen versions, open history, download PDFs, and remove unused versions", () => {
  assert.match(panel, /Build frozen interview packet/);
  assert.match(panel, /Build review packet anyway/);
  assert.match(panel, /Saved packet versions/);
  assert.match(view, /Download PDF/);
  assert.match(view, /downloadInterviewPacketPdf/);
  assert.doesNotMatch(view, /window\.print\(/);
  assert.match(panel, /deleteStaffInterviewPacket/);
  assert.match(panel, /packet-delete-confirm/);
  assert.match(view, /openPacketDocument/);
  assert.match(view, /Credential Applicant Interview Packet/);
  assert.match(timeline, /InterviewPacketPanel/);
  assert.match(app, /interview-packet\/:packetId/);
});

test("current regional packets and PDF exports exclude all National-only forms",()=>{
  const protect=fs.readFileSync(new URL("../supabase/migrations/0085_exclude_national_forms_from_regional_packets.sql",import.meta.url),"utf8");
  const pdf=fs.readFileSync(new URL("../apps/web/src/lib/interviewPdfExport.ts",import.meta.url),"utf8");
  const types=fs.readFileSync(new URL("../apps/web/src/lib/interviewPackets.ts",import.meta.url),"utf8");
  assert.doesNotMatch(protect,/'sitWaiver',coalesce/);
  assert.match(protect,/snapshot - 'sitWaiver' - 'lifeBeneficiary' - 'beneficiary'/);
  assert.doesNotMatch(view,/Secular Income Tithe Waiver/);
  assert.doesNotMatch(pdf,/Secular Income Tithe Waiver/);
  assert.doesNotMatch(types,/sitWaiver: Record<string, unknown>/);
});
