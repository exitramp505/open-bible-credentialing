import { test } from "node:test";
import assert from "node:assert/strict";
import {
  snapshotRequirements,
  progress,
  groupStatus,
  nextOwner,
  columnForState,
  stageColumnFor,
  stageForHistoryAction
} from "../packages/shared/pathway.js";

test("ministerial snapshot includes getting acquainted and pastoral reference", () => {
  const rows = snapshotRequirements("ministerial_license");
  assert.ok(rows.some((row) => row.key === "getting_acquainted"));
  assert.ok(rows.some((row) => row.key === "pastoral_reference"));
  assert.equal(rows.find((row) => row.key === "nt_studies"), undefined);
});

test("certified snapshot adds extra education", () => {
  const rows = snapshotRequirements("certified_ministerial_license");
  assert.ok(rows.some((row) => row.key === "hermeneutics"));
});

test("progress counts only required complete items", () => {
  const rows = snapshotRequirements("ministerial_license");
  rows.find((row) => row.key === "getting_acquainted").status = "complete";
  const result = progress(rows);
  assert.equal(result.done, 1);
  assert.ok(result.total > 10);
  assert.ok(result.percent < 20);
});

test("orientation group stays todo until a module starts", () => {
  const rows = snapshotRequirements("ministerial_license");
  assert.equal(groupStatus(rows, "orientation"), "todo");
  rows.find((row) => row.key === "we_believe").status = "complete";
  assert.equal(groupStatus(rows, "orientation"), "current");
});

test("pipeline column maps DD wait to district", () => {
  assert.equal(columnForState("awaiting_district_review"), "district");
});

test("next owner names the DD while waiting on district", () => {
  const text = nextOwner({ workflowState: "awaiting_district_review", requirements: [] });
  assert.match(text, /District Director/);
});

test("routing next owner depends on whether district is already assigned", () => {
  assert.match(nextOwner({ workflowState: "awaiting_routing", districtName: null }), /assign district/);
  assert.match(nextOwner({ workflowState: "awaiting_routing", districtName: "Allegheny" }), /send to District Director/);
});

test("history actions map onto the pathway stage they belong to", () => {
  assert.equal(stageForHistoryAction("confirm_routing_to_district"), "intake");
  assert.equal(stageForHistoryAction("dd_approve_intake"), "district");
  assert.equal(stageForHistoryAction("claim_invite"), "application");
  assert.equal(stageForHistoryAction("board_approve"), "board");
});

test("active pathway current card is the first unfinished Pathwright section", () => {
  const requirements = snapshotRequirements("ministerial_license");
  requirements.find((row) => row.key === "getting_acquainted").status = "complete";
  assert.equal(stageColumnFor({ workflowState: "active_pathway", requirements }), "application");
  for (const key of ["application_form", "application_fee", "photo", "resume", "transcripts"]) {
    requirements.find((row) => row.key === key).status = "complete";
  }
  assert.equal(stageColumnFor({ workflowState: "active_pathway", requirements }), "references");
});
