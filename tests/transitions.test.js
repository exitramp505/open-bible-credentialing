import { test } from "node:test";
import assert from "node:assert/strict";
import { applyTransition } from "../packages/shared/transitions.js";

test("public GA submit moves draft_intake to awaiting_routing", () => {
  const result = applyTransition({ action: "submit_getting_acquainted", fromState: "draft_intake" });
  assert.equal(result.ok, true);
  assert.equal(result.toState, "awaiting_routing");
});

test("illegal transition is refused", () => {
  const result = applyTransition({ action: "red_approve_intake", fromState: "draft_intake" });
  assert.equal(result.ok, false);
  assert.equal(result.error, "illegal_transition");
});

test("same idempotency key replays", () => {
  const store = {};
  const first = applyTransition({
    action: "submit_getting_acquainted",
    fromState: "draft_intake",
    idempotencyStore: store,
    key: "ga-1"
  });
  const second = applyTransition({
    action: "submit_getting_acquainted",
    fromState: "draft_intake",
    idempotencyStore: store,
    key: "ga-1"
  });
  assert.equal(first.replayed, false);
  assert.equal(second.replayed, true);
  assert.equal(second.toState, "awaiting_routing");
});
