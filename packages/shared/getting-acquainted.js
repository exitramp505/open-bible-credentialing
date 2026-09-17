export const GA_SENSITIVE_PATHS = ["marital.previousMarriages", "marital.previousMarriagesExplanation"];

export const MARITAL_STATUSES = ["single", "married", "widowed", "divorced", "other"];

export function validateGettingAcquainted(input) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) return ["Invalid form."];
  for (const field of ["address", "pastor", "marital"]) {
    if (!input[field] || typeof input[field] !== "object" || Array.isArray(input[field])) errors.push(`${field} is invalid.`);
  }
  for (const path of ["pastor.supportive", "marital.previousMarriages"]) {
    if (typeof get(input, path) !== "boolean") errors.push(`${path} must be yes or no.`);
  }
  if (!MARITAL_STATUSES.includes(input.marital?.status)) errors.push("Marital status is invalid.");
  const required = [
    ["firstName", "First name"],
    ["lastName", "Last name"],
    ["email", "Email"],
    ["phone", "Phone number"],
    ["address.line1", "Street address"],
    ["address.city", "City"],
    ["address.state", "State"],
    ["address.postalCode", "Postal code"],
    ["countryOfBirth", "Country of birth"],
    ["dateOfBirth", "Date of birth"],
    ["pastor.name", "Pastor's name"],
    ["pastor.email", "Pastor's email"],
    ["pastor.phone", "Pastor's phone"],
    ["pastor.supportive", "Pastor support"],
    ["howLearnedAboutOpenBible", "How you learned about Open Bible"],
    ["whyInterested", "Why you are interested"],
    ["fellowshipLength", "How long you have been in fellowship"],
    ["whySeekingCredential", "Why you are seeking a credential"],
    ["godsCall", "God's call on your life"],
    ["ministryPreparation", "How you have prepared for ministry"],
    ["familyAttitude", "Your family's attitude toward ministry"],
    ["marital.status", "Marital status"]
  ];

  for (const [path, label] of required) {
    const value = get(input, path);
    if (value != null && typeof value !== "string" && typeof value !== "boolean") errors.push(`${label} is invalid.`);
    if (value === undefined || value === null || String(value).trim() === "") {
      errors.push(`${label} is required.`);
    }
  }

  if (input?.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(input.email))) {
    errors.push("Email looks invalid.");
  }
  if (input?.marital?.status === "married" && !String(input?.spouseName || "").trim()) {
    errors.push("Spouse's name is required.");
  }
  if (input?.marital?.previousMarriages === true && !String(input?.marital?.previousMarriagesExplanation || "").trim()) {
    errors.push("Please briefly explain previous marriages. This is reviewed privately.");
  }
  return errors;
}

export function personDisplayName(answers) {
  const preferred = String(answers?.preferredName || "").trim();
  const first = String(answers?.firstName || "").trim();
  const last = String(answers?.lastName || "").trim();
  const legal = String(answers?.legalName || "").trim();
  if (preferred) return preferred;
  if (first || last) return [first, last].filter(Boolean).join(" ");
  return legal || "Unnamed applicant";
}

export function buildGettingAcquaintedAnswers(input) {
  const firstName = String(input.firstName || "").trim();
  const lastName = String(input.lastName || "").trim();
  return {
    firstName,
    lastName,
    legalName: String(input.legalName || [firstName, lastName].filter(Boolean).join(" ")).trim(),
    preferredName: String(input.preferredName || "").trim(),
    email: String(input.email || "").trim().toLowerCase(),
    phone: String(input.phone || "").trim(),
    address: {
      line1: String(input.address?.line1 || "").trim(),
      line2: String(input.address?.line2 || "").trim(),
      city: String(input.address?.city || "").trim(),
      state: String(input.address?.state || "").trim().toUpperCase(),
      postalCode: String(input.address?.postalCode || "").trim(),
      country: String(input.address?.country || "United States").trim()
    },
    countryOfBirth: String(input.countryOfBirth || "").trim(),
    dateOfBirth: String(input.dateOfBirth || "").trim(),
    hintedRegionCode: input.hintedRegionCode || null,
    pastor: {
      name: String(input.pastor?.name || "").trim(),
      phone: String(input.pastor?.phone || "").trim(),
      email: String(input.pastor?.email || "").trim().toLowerCase(),
      supportive: Boolean(input.pastor?.supportive)
    },
    churchName: String(input.churchName || "").trim(),
    howLearnedAboutOpenBible: String(input.howLearnedAboutOpenBible || "").trim(),
    whyInterested: String(input.whyInterested || "").trim(),
    fellowshipLength: String(input.fellowshipLength || "").trim(),
    whySeekingCredential: String(input.whySeekingCredential || "").trim(),
    godsCall: String(input.godsCall || "").trim(),
    ministryPreparation: String(input.ministryPreparation || "").trim(),
    familyAttitude: String(input.familyAttitude || "").trim(),
    marital: {
      status: input.marital?.status || "",
      previousMarriages: Boolean(input.marital?.previousMarriages),
      previousMarriagesExplanation: String(input.marital?.previousMarriagesExplanation || "").trim()
    },
    spouseName: String(input.spouseName || "").trim()
  };
}

function get(obj, path) {
  return path.split(".").reduce((cur, part) => (cur == null ? cur : cur[part]), obj);
}
