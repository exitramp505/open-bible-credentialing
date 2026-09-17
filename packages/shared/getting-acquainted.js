export const GA_SENSITIVE_PATHS = [
  "marital.previousMarriages", "marital.previousMarriageDisposition", "marital.divorceCount",
  "marital.annulmentCount", "marital.circumstances", "marital.circumstancesExplanation",
  "spouse.previousMarriages", "spouse.previousMarriageDisposition", "spouse.divorceCount",
  "spouse.annulmentCount", "spouse.circumstances", "spouse.circumstancesExplanation"
];

export const MARITAL_STATUSES = ["single", "married"];
export const MARRIAGE_DISPOSITIONS = ["divorce", "annulled", "widowed"];
export const TRAINING_AREAS = [
  "Christian Formation & Disciple Making", "Christian Doctrine", "New Testement Studies",
  "Old Testiment Studies", "Hermeneutics", "Homiletics", "Christian Leadership", "Financial Literacy"
];
export const APPLICANT_MARRIAGE_CIRCUMSTANCES = [
  "Adultery by the spouse", "Before salvation", "Desertion by an unbelieving spouse",
  "Abuse (Jeremiah 22:3, Luke 4:18-19)",
  "Desertion by a professing believer (1 Timothy 5:8, Psalm 147:3)",
  "Repentant of sin with evident, heartfelt honor and respect for the sanctity of marriage. (Matthew 12:31, 1 John 1:9, Ephesians 5:21-25)",
  "Other"
];
export const SPOUSE_MARRIAGE_CIRCUMSTANCES = [
  "Adultery by the spouse", "Before salvation", "Desertion by an unbelieving spouse", "Other"
];

export function validateGettingAcquainted(input) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) return ["Invalid form."];
  for (const field of ["address", "pastor", "marital", "spouse"]) {
    if (!input[field] || typeof input[field] !== "object" || Array.isArray(input[field])) errors.push(`${field} is invalid.`);
  }
  if (typeof input.pastor?.supportive !== "boolean") errors.push("Pastor support must be yes or no.");
  if (typeof input.marital?.previousMarriages !== "boolean") errors.push("Previous marriages must be yes or no.");
  if (!MARITAL_STATUSES.includes(input.marital?.status)) errors.push("Marital status is invalid.");
  const required = [
    ["firstName", "First name"], ["lastName", "Last name"], ["email", "Email"],
    ["phone", "Phone number"], ["address.line1", "Street address"], ["address.city", "City"],
    ["address.state", "State"], ["address.postalCode", "Postal code"], ["hintedRegionCode", "Region"],
    ["countryOfBirth", "Country of birth"], ["dateOfBirth", "Date of birth"], ["churchName", "Church name"],
    ["pastor.name", "Pastor's name"], ["pastor.email", "Pastor's email"], ["pastor.phone", "Pastor's phone"],
    ["howLearnedAboutOpenBible", "How you learned about Open Bible"], ["whyInterested", "Why you are interested"],
    ["fellowshipLength", "How long you have been in fellowship"], ["whySeekingCredential", "Why you are seeking a credential"],
    ["godsCall", "God's call on your life"], ["ministryPreparation", "How you have prepared for ministry"],
    ["familyAttitude", "Your family's attitude toward ministry"], ["marital.status", "Marital status"]
  ];
  if (input.hintedRegionCode === "east") required.push(["hintedDistrictName", "District"]);
  for (const [path, label] of required) requireValue(input, path, label, errors);
  if (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(input.email))) errors.push("Email looks invalid.");
  if (input.pastor?.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(input.pastor.email))) errors.push("Pastor's email looks invalid.");
  validateMarriageHistory(input.marital, "Your", APPLICANT_MARRIAGE_CIRCUMSTANCES, errors);
  if (input.marital?.status === "married") {
    requireValue(input, "spouse.name", "Spouse's name", errors);
    if (typeof input.spouse?.previousMarriages !== "boolean") errors.push("Spouse's previous marriages must be yes or no.");
    validateMarriageHistory(input.spouse, "Your spouse's", SPOUSE_MARRIAGE_CIRCUMSTANCES, errors);
  }
  return errors;
}

function validateMarriageHistory(history, owner, allowedCircumstances, errors) {
  if (!history?.previousMarriages) return;
  if (!MARRIAGE_DISPOSITIONS.includes(history.previousMarriageDisposition)) {
    errors.push(`${owner} previous marriage outcome is required.`);
    return;
  }
  if (history.previousMarriageDisposition === "divorce") requireCount(history.divorceCount, `${owner} number of divorces`, errors);
  if (history.previousMarriageDisposition === "annulled") requireCount(history.annulmentCount, `${owner} number of annulments`, errors);
  if (["divorce", "annulled"].includes(history.previousMarriageDisposition)) {
    if (!Array.isArray(history.circumstances) || history.circumstances.length === 0) errors.push(`${owner} marriage circumstances are required.`);
    else if (history.circumstances.some((value) => !allowedCircumstances.includes(value))) errors.push(`${owner} marriage circumstances are invalid.`);
    if (history.circumstances?.includes("Other") && !String(history.circumstancesExplanation || "").trim()) {
      errors.push(`${owner} other marriage circumstances require an explanation.`);
    }
  }
}

function requireCount(value, label, errors) {
  if (!Number.isInteger(Number(value)) || Number(value) < 1) errors.push(`${label} is required.`);
}
function requireValue(input, path, label, errors) {
  const value = get(input, path);
  if (value != null && typeof value !== "string" && typeof value !== "boolean") errors.push(`${label} is invalid.`);
  if (value === undefined || value === null || String(value).trim() === "") errors.push(`${label} is required.`);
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
  const middleName = String(input.middleName || "").trim();
  const lastName = String(input.lastName || "").trim();
  return {
    firstName, middleName, lastName,
    legalName: String(input.legalName || [firstName, middleName, lastName].filter(Boolean).join(" ")).trim(),
    preferredName: String(input.preferredName || "").trim(),
    email: String(input.email || "").trim().toLowerCase(), phone: String(input.phone || "").trim(),
    address: {
      line1: String(input.address?.line1 || "").trim(), line2: String(input.address?.line2 || "").trim(),
      city: String(input.address?.city || "").trim(), state: String(input.address?.state || "").trim().toUpperCase(),
      postalCode: String(input.address?.postalCode || "").trim(), country: String(input.address?.country || "United States").trim()
    },
    countryOfBirth: String(input.countryOfBirth || "").trim(), dateOfBirth: String(input.dateOfBirth || "").trim(),
    hintedRegionCode: String(input.hintedRegionCode || "").trim() || null,
    hintedDistrictName: String(input.hintedDistrictName || "").trim() || null,
    trainingAreas: Array.isArray(input.trainingAreas) ? input.trainingAreas.filter((v) => TRAINING_AREAS.includes(v)) : [],
    trainingDescription: String(input.trainingDescription || "").trim(),
    pastor: { name: String(input.pastor?.name || "").trim(), phone: String(input.pastor?.phone || "").trim(),
      email: String(input.pastor?.email || "").trim().toLowerCase(), supportive: Boolean(input.pastor?.supportive) },
    churchName: String(input.churchName || "").trim(), churchDenomination: String(input.churchDenomination || "").trim(),
    howLearnedAboutOpenBible: String(input.howLearnedAboutOpenBible || "").trim(),
    whyInterested: String(input.whyInterested || "").trim(), fellowshipLength: String(input.fellowshipLength || "").trim(),
    whySeekingCredential: String(input.whySeekingCredential || "").trim(), godsCall: String(input.godsCall || "").trim(),
    ministryPreparation: String(input.ministryPreparation || "").trim(), familyAttitude: String(input.familyAttitude || "").trim(),
    additionalComments: String(input.additionalComments || "").trim(),
    marital: normalizeMarriageHistory(input.marital),
    spouse: { name: String(input.spouse?.name || "").trim(), ...normalizeMarriageHistory(input.spouse) }
  };
}

function normalizeMarriageHistory(value) {
  return {
    status: value?.status || undefined, previousMarriages: Boolean(value?.previousMarriages),
    previousMarriageDisposition: String(value?.previousMarriageDisposition || "").trim() || null,
    divorceCount: value?.divorceCount === "" || value?.divorceCount == null ? null : Number(value.divorceCount),
    annulmentCount: value?.annulmentCount === "" || value?.annulmentCount == null ? null : Number(value.annulmentCount),
    circumstances: Array.isArray(value?.circumstances) ? value.circumstances.map(String) : [],
    circumstancesExplanation: String(value?.circumstancesExplanation || "").trim()
  };
}
function get(obj, path) { return path.split(".").reduce((cur, part) => (cur == null ? cur : cur[part]), obj); }
