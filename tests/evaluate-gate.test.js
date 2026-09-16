import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateGate } from "../packages/shared/evaluate-gate.js";

test("outstanding pastoral reference blocks the pathway gate", () => {
  const result = evaluateGate(
    [
      { requirementKey: "application_form", fulfillmentKind: "form_submission", gate: "pathway", isRequired: true, blocksProgress: true, status: "submitted" },
      { requirementKey: "pastoral_reference", fulfillmentKind: "reference", gate: "pathway", isRequired: true, blocksProgress: true, status: "waiting_on_third_party" }
    ],
    "pathway"
  );
  assert.equal(result.canAdvance, false);
});

test("submitted doctrine may leave the pathway gate; references must be complete", () => {
  const result = evaluateGate(
    [
      { requirementKey: "application_form", fulfillmentKind: "form_submission", gate: "pathway", isRequired: true, blocksProgress: true, status: "submitted" },
      { requirementKey: "doctrinal_assessment", fulfillmentKind: "assessment", gate: "pathway", isRequired: true, blocksProgress: true, status: "submitted" },
      { requirementKey: "pastoral_reference", fulfillmentKind: "reference", gate: "pathway", isRequired: true, blocksProgress: true, status: "complete" }
    ],
    "pathway"
  );
  assert.equal(result.canAdvance, true);
});
