export function isSatisfiedForGate(requirement) {
  if (["complete", "waived", "not_applicable"].includes(requirement.status)) return true;
  if (
    requirement.status === "submitted" &&
    (requirement.fulfillmentKind === "form_submission" || requirement.fulfillmentKind === "assessment")
  ) {
    return true;
  }
  return false;
}

export function evaluateGate(requirements, gate) {
  const inGate = (requirements || []).filter((r) => r.gate === gate && r.isRequired && r.blocksProgress);
  const blockingIncomplete = inGate.filter((r) => !isSatisfiedForGate(r));
  return { gate, blockingIncomplete, canAdvance: blockingIncomplete.length === 0 };
}
