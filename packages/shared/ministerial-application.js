export const MINISTERIAL_APPLICATION_SOURCE = Object.freeze({
  provider: "jotform",
  formId: "233254583657161",
  title: "2. Application for Ministerial Credentials",
  sourceUpdatedAt: "2026-07-10T08:59:28",
  sourceQuestionCount: 129
});

/**
 * The date on Getting Acquainted is already saved in YYYY-MM-DD format by the
 * native HTML date input. An applicant's existing application answer wins, even
 * when it differs from the intake date. Only backfill an absent draft answer.
 *
 * Never parse birthdates into local time: timezone shifts can change the day.
 */
export function applicationBirthDate(intakeDate, savedApplicationDate) {
  const saved = String(savedApplicationDate ?? "").trim();
  if (saved) return saved;

  const rawIntakeDate = String(intakeDate ?? "").trim();
  // Accept the canonical date, or an ISO timestamp from older stored records.
  const match = rawIntakeDate.match(/^(\\d{4}-\\d{2}-\\d{2})(?:T.*)?$/);
  if (!match) return "";
  const date = match[1];
  const parsed = new Date(date + "T00:00:00.000Z");
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return "";
  return date;
}

const yesNo = Object.freeze([
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" }
]);

const field = (key, label, type = "text", extra = {}) => ({ key, label, type, ...extra });

export const MINISTERIAL_APPLICATION_SECTIONS = Object.freeze([
  {
    key: "personal",
    label: "Personal Information",
    fields: [
      field("fullName", "Full Name"),
      field("email", "Email", "email"),
      field("phoneNumber", "Phone Number", "tel"),
      field("address", "Address", "textarea"),
      field("dateOfBirth", "Date of Birth", "date"),
      field("countryOfBirth", "Country of Birth"),
      field("countryOfCurrentCitizenship", "Country of Current Citizenship"),
      field("currentEmployer", "Who is your current employer?")
    ]
  },
  {
    key: "church_spiritual",
    label: "Church / Spiritual",
    fields: [
      field("churchName", "Church Name"),
      field("churchAddress", "Church Address", "textarea"),
      field("pastorName", "Pastor's Name"),
      field("pastorEmail", "Pastor's Email Address", "email"),
      field("membershipLength", "How long have you been a member or attendee?"),
      field("bornAgain", "Have you been born again according to John 3:3-5?", "select", { options: yesNo }),
      field("waterBaptized", "Have you been baptized in water in the name of the Father, Son, and Holy Spirit according to Matthew 28:19?", "select", { options: yesNo }),
      field("spiritBaptized", "Have you received the Baptism of the Holy Spirit?", "select", { options: yesNo }),
      field("prayInTongues", "Do you pray in tongues?", "select", { options: yesNo }),
      field("licenseImportance", "Why is a ministerial license important to the fulfillment of the call of God on your life at this time?", "textarea"),
      field("spiritBaptismCommitment", "If you have not received the baptism in the Holy Spirit and/or do not pray in tongues, indicate whether you affirm Open Bible's Statement of Faith regarding the baptism in the Holy Spirit and speaking in tongues.", "textarea", {
        showWhen: { any: [{ key: "spiritBaptized", value: "no" }, { key: "prayInTongues", value: "no" }] }
      })
    ]
  },
  {
    key: "ministry_credentials",
    label: "Ministry Experience & Credentials",
    fields: [
      field("religiousDiscipline", "Have you ever been (or are currently being) subjected to discipline (or dismissal or forced resignation) by a religious body?", "select", { options: yesNo }),
      field("religiousDisciplineExplanation", "If yes, identify each case, when and where each incident transpired, name and address of the religious body or office that handled the matter, and the outcome.", "textarea", { showWhen: { key: "religiousDiscipline", value: "yes" } }),
      field("currentCredential", "Do you currently hold a ministerial credential with another denomination or ministerial credentialing body?", "select", { options: yesNo }),
      field("currentCredentialBody", "Current Denomination or Credentialing Body:", "text", { showWhen: { key: "currentCredential", value: "yes" } }),
      field("currentCredentialYears", "Number of Years Credentialed:", "number", { showWhen: { key: "currentCredential", value: "yes" } }),
      field("formerCredential", "Have you in the past held a ministerial credential with another denomination or ministerial credentialing body?", "select", { options: yesNo }),
      field("formerCredentialBody", "Former Denomination or Credentialing Body:", "text", { showWhen: { key: "formerCredential", value: "yes" } }),
      field("formerCredentialYears", "Number of Years you formerly held credentials:", "number", { showWhen: { key: "formerCredential", value: "yes" } }),
      field("otherTrainingPreparation", "Please list and explain what other training and preparation, in your view, should qualify you for a Ministerial Credential.", "textarea")
    ]
  },
  {
    key: "education",
    label: "Education",
    fields: [
      field("collegeEducation1", "First college education", "textarea"),
      field("collegeEducation2", "Second college education (cont.)", "textarea"),
      field("collegeEducation3", "Third college education (cont.)", "textarea"),
      field("collegeEducation4", "Fourth college education (cont.)", "textarea"),
      field("collegeEducation5", "Fifth college education (cont.)", "textarea"),
      field("certificateProgram1", "First certificate or non-accredited programs (INSTE, etc.).", "textarea"),
      field("certificateProgram2", "Second certificate or non-accredited programs (INSTE, etc.).", "textarea"),
      field("certificateProgram3", "Third certificate or non-accredited programs (INSTE, etc.).", "textarea"),
      field("certificateProgram4", "Four certificate or non-accredited programs (INSTE, etc.).", "textarea")
    ]
  },
  {
    key: "family",
    label: "Personal / Family",
    fields: [
      field("spouseName", "Spouse's Name"),
      field("spouseEmail", "Spouse's Email", "email"),
      field("spouseDateOfBirth", "Spouse's Date of Birth", "date"),
      field("spouseAttitude", "What is the attitude of your spouse toward the ministry?", "textarea"),
      field("spouseMinistryRole", "What will be your spouse's role in your ministry?", "textarea"),
      field("hasChildrenDependents", "Do you have children or dependents?", "select", { options: yesNo }),
      field("childrenDependents", "List their name and age.", "textarea", { showWhen: { key: "hasChildrenDependents", value: "yes" } }),
      field("applicantPreviousMarriages", "Do you have any previous marriages?", "select", { options: yesNo }),
      field("applicantDivorces", "# of Divorces, Applicant", "number", { showWhen: { key: "applicantPreviousMarriages", value: "yes" } }),
      field("applicantAnnulments", "# of Annulments, Applicant", "number", { showWhen: { key: "applicantPreviousMarriages", value: "yes" } }),
      field("applicantPreviousMarriageCircumstances", "Circumstance(s) of divorce(s) or annulments, Applicant", "textarea", { showWhen: { key: "applicantPreviousMarriages", value: "yes" } }),
      field("spousePreviousMarriages", "Does your spouse have any previous marriages?", "select", { options: yesNo }),
      field("spouseDivorces", "# of Divorces, Spouse", "number", { showWhen: { key: "spousePreviousMarriages", value: "yes" } }),
      field("spouseAnnulments", "# of Annulments, Spouse", "number", { showWhen: { key: "spousePreviousMarriages", value: "yes" } }),
      field("spousePreviousMarriageCircumstances", "Circumstance(s) of divorce(s) or annulments, Spouse", "textarea", { showWhen: { key: "spousePreviousMarriages", value: "yes" } }),
      field("childSupportObligation", "Are you obligated to pay child support for any minor child?", "select", { options: yesNo }),
      field("childSupportExplanation", "Please explain your child support obligation.", "textarea", { showWhen: { key: "childSupportObligation", value: "yes" } }),
      field("childSupportCurrent", "Are you current on all child support obligations?", "select", { options: yesNo, showWhen: { key: "childSupportObligation", value: "yes" } }),
      field("minorChildrenWithoutSupport", "Do you have any living minor children who do not reside with you and for whom you are not paying child support?", "select", { options: yesNo }),
      field("healthConcerns", "Do you or any of your family members have any health concerns that would affect your ministry?", "select", { options: yesNo }),
      field("healthConcernsExplanation", "If yes, please explain.", "textarea", { showWhen: { key: "healthConcerns", value: "yes" } })
    ]
  },
  {
    key: "criminal_civil",
    label: "Previous Criminal or Civil Liability",
    fields: [
      field("criminalConviction", "Have you ever been convicted of, pled guilty or “no contest” to any felony or misdemeanor (excluding minor traffic offenses)?", "select", { options: yesNo }),
      field("criminalConvictionExplanation", "If yes, please explain.", "textarea", { showWhen: { key: "criminalConviction", value: "yes" } }),
      field("sexualMisconduct", "Have you ever been accused of, engaged in or investigated for any sexual misconduct involving a minor or adult?", "select", { options: yesNo }),
      field("sexualMisconductExplanation", "If yes, please explain.", "textarea", { showWhen: { key: "sexualMisconduct", value: "yes" } }),
      field("civilLiability", "Have you ever been found liable or participated in an out-of-court settlement as a defendant for any offense in a civil lawsuit?", "select", { options: yesNo }),
      field("civilLiabilityExplanation", "If yes, please explain.", "textarea", { showWhen: { key: "civilLiability", value: "yes" } }),
      field("employerSued", "Has any employer with whom you have been employed at any time in the past ever been sued as a result of your conduct?", "select", { options: yesNo }),
      field("employerSuedExplanation", "If yes, please explain.", "textarea", { showWhen: { key: "employerSued", value: "yes" } })
    ]
  },
  {
    key: "statements_standards",
    label: "Statements / Standards",
    fields: [
      field("humanSexualityStandard", "I do NOT engage in or endorse behavior inconsistent with Open Bible's Official Statement About Human Sexuality.", "checkbox"),
      field("statementsOfFaith", "I subscribe to the Statements of Faith of Open Bible Churches.", "checkbox"),
      field("ministerialCovenantEthics", "I subscribe to the Ministerial Covenant of Ethics.", "checkbox"),
      field("officialStatements", "I subscribe to the Official Statements of Open Bible Churches.", "checkbox"),
      field("substanceStandard", "I do NOT use or endorse the use of tobacco, recreational use of drugs or narcotics, including abuse of prescription drugs, of any kind or degree.", "checkbox")
    ]
  },
  {
    key: "approvals",
    label: "Approvals",
    intro: "Review each authorization carefully. These acknowledgements replace the manual save/signature page in the Jotform version; your application saves automatically as you work.",
    fields: [
      field("agreementAccepted", "I agree to adhere to the Open Bible Manual, including ministerial tithe and Mission Venture Plan, and I certify that the information in this application is correct to the best of my knowledge.", "checkbox"),
      field("authorizationAccepted", "I authorize references, schools, employers, supervisors, churches, denominational agencies, and other relevant persons or organizations to provide information regarding my character and fitness for credentials, and I acknowledge the release contained in the current application.", "checkbox"),
      field("backgroundCheckAccepted", "I consent to the criminal records, confidential credit, and driving record checks described in the current application and acknowledge that this is a legal authorization.", "checkbox"),
      field("certificationName", "Name"),
      field("initials", "Initials"),
      field("approvalDate", "Date", "date")
    ]
  }
]);

export const MINISTERIAL_APPLICATION_SENSITIVE_KEYS = Object.freeze([
  "religiousDiscipline",
  "religiousDisciplineExplanation",
  "applicantPreviousMarriages",
  "applicantDivorces",
  "applicantAnnulments",
  "applicantPreviousMarriageCircumstances",
  "spousePreviousMarriages",
  "spouseDivorces",
  "spouseAnnulments",
  "spousePreviousMarriageCircumstances",
  "childSupportObligation",
  "childSupportExplanation",
  "childSupportCurrent",
  "minorChildrenWithoutSupport",
  "healthConcerns",
  "healthConcernsExplanation",
  "criminalConviction",
  "criminalConvictionExplanation",
  "sexualMisconduct",
  "sexualMisconductExplanation",
  "civilLiability",
  "civilLiabilityExplanation",
  "employerSued",
  "employerSuedExplanation"
]);

export function visibleApplicationField(fieldDef, answers) {
  const rule = fieldDef.showWhen;
  if (!rule) return true;
  if (rule.any) return rule.any.some((item) => answers[item.key] === item.value);
  return answers[rule.key] === rule.value;
}

import { isCompleteUsPhone } from "./phone.js";

export function validateMinisterialApplication(answers) {
  const errors = [];
  if (!String(answers.fullName || "").trim()) errors.push("Full Name is required.");
  if (!String(answers.email || "").trim()) errors.push("Email is required.");
  if (!isCompleteUsPhone(answers.phoneNumber)) errors.push("Phone number must have all 10 digits.");

  const explainIfYes = [
    ["religiousDiscipline", "religiousDisciplineExplanation", "religious discipline"],
    ["applicantPreviousMarriages", "applicantPreviousMarriageCircumstances", "previous marriages"],
    ["spousePreviousMarriages", "spousePreviousMarriageCircumstances", "your spouse's previous marriages"],
    ["childSupportObligation", "childSupportExplanation", "child support"],
    ["healthConcerns", "healthConcernsExplanation", "health concerns"],
    ["criminalConviction", "criminalConvictionExplanation", "criminal history"],
    ["sexualMisconduct", "sexualMisconductExplanation", "sexual misconduct history"],
    ["civilLiability", "civilLiabilityExplanation", "civil liability"],
    ["employerSued", "employerSuedExplanation", "employer lawsuit history"]
  ];
  for (const [flag, detail, label] of explainIfYes) {
    if (answers[flag] === "yes" && !String(answers[detail] || "").trim()) {
      errors.push(`Please explain ${label}.`);
    }
  }

  if ((answers.spiritBaptized === "no" || answers.prayInTongues === "no") && !String(answers.spiritBaptismCommitment || "").trim()) {
    errors.push("Please respond to the Holy Spirit commitment question.");
  }

  for (const [key, label] of [
    ["humanSexualityStandard", "Official Statement About Human Sexuality"],
    ["statementsOfFaith", "Statements of Faith"],
    ["ministerialCovenantEthics", "Ministerial Covenant of Ethics"],
    ["officialStatements", "Official Statements"],
    ["substanceStandard", "substance-use standard"],
    ["agreementAccepted", "Agreement"],
    ["authorizationAccepted", "Authorization"],
    ["backgroundCheckAccepted", "Background Check authorization"]
  ]) {
    if (answers[key] !== true) errors.push(`You must acknowledge the ${label}.`);
  }

  if (!String(answers.certificationName || "").trim()) errors.push("Name is required in Approvals.");
  if (!String(answers.initials || "").trim()) errors.push("Initials are required in Approvals.");
  if (!String(answers.approvalDate || "").trim()) errors.push("Date is required in Approvals.");
  return errors;
}
