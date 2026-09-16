import { test } from "node:test";
import assert from "node:assert/strict";
import { redactAnswers, copySensitivePayload } from "../packages/shared/redact.js";
import { GA_SENSITIVE_PATHS } from "../packages/shared/getting-acquainted.js";

const answers = {
  legalName: "Jane Example",
  marital: { status: "married", previousMarriages: true, previousMarriagesExplanation: "confidential" }
};

test("DD-visible DTO strips previous-marriage detail", () => {
  const redacted = redactAnswers(answers, GA_SENSITIVE_PATHS);
  assert.deepEqual(redacted.marital.previousMarriages, { redacted: true });
  assert.equal(redacted.legalName, "Jane Example");
});

test("sensitive payload is copied for Layer C, not left only on the form row", () => {
  const payload = copySensitivePayload(answers, GA_SENSITIVE_PATHS);
  assert.equal(payload["marital.previousMarriages"], true);
  assert.equal(payload["marital.previousMarriagesExplanation"], "confidential");
});
