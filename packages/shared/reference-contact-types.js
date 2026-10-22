/**
 * A denominational LEADER can serve as a core personal/ministry reference.
 * A "denomination" record is a separate, conditional credential-history
 * verification. They are intentionally different request types and templates.
 */
export const CORE_REFERENCE_TYPE_OPTIONS = Object.freeze([
  { value: "individual", label: "Individual / ministry reference" },
  { value: "employer", label: "Employer" },
  { value: "denominational_leader", label: "Denominational leader" }
]);

export function validCoreReferenceType(type) {
  return CORE_REFERENCE_TYPE_OPTIONS.some((option) => option.value === type);
}

export function missingCoreReferenceTypes(contacts) {
  return (contacts || [])
    .filter((contact) => contact.slotNumber === 2 || contact.slotNumber === 3)
    .filter((contact) => !validCoreReferenceType(contact.referenceType))
    .map((contact) => Number(contact.slotNumber));
}
