export const REFERENCE_SOURCE = Object.freeze({
  request: { formId: "240047815765157", title: "3.0 Request Reference Form" },
  pastor: { formId: "240047922053045", title: "3.1 Reference Form - Lead Pastor" },
  employer: { formId: "240047901138046", title: "3.2 Reference Form - Employer" },
  individual: [
    { formId: "240047739466059", title: "3.3 Reference Form - Individual 1" },
    { formId: "240047114167044", title: "3.4 Reference Form - Individual 2" }
  ],
  denomination: { formId: "240047155881052", title: "3.5 Reference Form - Denomination" }
});

const yesNo = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" }
];

const recommendationOptions = [
  { value: "strongly_recommend", label: "Strongly recommend" },
  { value: "recommend", label: "Recommend" },
  { value: "recommend_with_reservations", label: "Recommend with reservations" },
  { value: "do_not_recommend", label: "Do not recommend" },
  { value: "unable_to_evaluate", label: "Unable to evaluate" }
];

const rating = (key, label) => ({ key, label, type: "rating", min: 1, max: 10, required: false });
const field = (key, label, type = "text", extra = {}) => ({ key, label, type, ...extra });

const commonIntro = [
  field("relationshipCapacity", "In what capacity do you know the applicant?", "text", { required: true }),
  field("yearsKnown", "How long have you known the applicant?", "text", { required: true }),
  field("restrictionConcern", "Are you aware of any facts which demonstrate the applicant’s ministry should be restricted or not considered?", "select", { required: true, options: yesNo }),
  field("restrictionExplanation", "Please explain any concern or restriction you identified.", "textarea", { showWhen: { key: "restrictionConcern", value: "yes" }, required: true }),
  field("recommendation", "Based on your knowledge of the applicant, how would you evaluate their suitability for a ministerial credential?", "select", { required: true, options: recommendationOptions })
];

const ministryRatings = [
  rating("ministryOneOnOne", "Ability to minister one-on-one"),
  rating("worshipLeadership", "Ability as a worship leader"),
  rating("preaching", "Ability as a preacher"),
  rating("scriptureInPreaching", "Ability to use Scripture in preaching"),
  rating("teaching", "Ability as a teacher"),
  rating("pastoralCare", "Ability as a provider of pastoral care"),
  rating("administration", "Ability as an administrator"),
  rating("worksWithOthers", "Ability to work well with others"),
  rating("initiativeLeadership", "Initiative and leadership ability"),
  rating("emotionalStability", "Emotional stability and consistency"),
  rating("judgmentDiscretion", "Good judgment and discretion"),
  rating("appearanceHabits", "Neat and clean appearance in habits and dress"),
  rating("devotionToMinistry", "Earnest devotion to Christian ministry"),
  rating("reliabilityIntegrity", "Reliability and integrity"),
  rating("cheerfulDisposition", "Cheerful and optimistic disposition"),
  rating("scriptureUnderstanding", "Understanding of Scripture"),
  rating("positiveInfluence", "Ability to influence others for good"),
  rating("vocationalCall", "Evidence of a vocational call to ministry")
];

const commonClose = [
  field("additionalComments", "Please include any additional comments concerning the applicant’s suitability for a ministerial credential.", "textarea"),
  field("respondentTitle", "Your title or role", "text"),
  field("certificationName", "Your full name", "text", { required: true }),
  field("initials", "Initials", "text", { required: true })
];

const pastorQuestions = [
  ...commonIntro,
  ...ministryRatings,
  field("successfulMinistry", "In what type of ministry has the applicant been successful?", "textarea"),
  field("relatedToApplicant", "Are you related to the applicant?", "select", { required: true, options: yesNo }),
  field("relationshipToApplicant", "In what way are you related?", "text", { showWhen: { key: "relatedToApplicant", value: "yes" }, required: true }),
  field("familyConcerns", "Have there been any family concerns that may adversely affect the ministry?", "select", { required: true, options: yesNo }),
  field("familyConcernsExplanation", "Please explain the family concerns.", "textarea", { showWhen: { key: "familyConcerns", value: "yes" }, required: true }),
  field("spiritualMaturity", "Does the applicant lead a consistent Christian life of spiritual maturity?", "select", { required: true, options: yesNo }),
  field("churchFinancialResponsibility", "Does the applicant exhibit a satisfactory attitude and responsibility toward financial obligations through the church?", "select", { required: true, options: yesNo }),
  field("personalFinancialResponsibility", "Does the applicant exhibit a satisfactory attitude and responsibility toward personal financial obligations?", "select", { required: true, options: yesNo }),
  field("moralEthicalConduct", "Does the applicant display moral and ethical conduct becoming to a minister?", "select", { required: true, options: yesNo }),
  field("physicalHealth", "Is the applicant in reasonably good physical health, to your knowledge?", "select", { required: true, options: yesNo }),
  field("emotionalHealth", "Is the applicant in reasonably good emotional health, to your knowledge?", "select", { required: true, options: yesNo }),
  field("pastorExplanation", "Please explain any “No” response above that needs context.", "textarea"),
  ...commonClose
];

const individualQuestions = [...commonIntro, ...ministryRatings, ...commonClose];

const employerQuestions = [
  field("relationshipCapacity", "In what capacity do you know the applicant?", "text", { required: true }),
  field("positionHeld", "What position did or does the applicant hold at your place of employment?", "text", { required: true }),
  field("stillEmployed", "Is the applicant still employed by your organization?", "select", { required: true, options: yesNo }),
  field("involuntaryEnding", "If the applicant left for any reason other than voluntary resignation, please explain the circumstances.", "textarea"),
  field("wouldRehire", "Would you consider rehiring the applicant?", "select", { required: true, options: yesNo }),
  field("rehireExplanation", "Please explain your answer about rehiring the applicant.", "textarea", { required: true }),
  field("restrictionConcern", "Are you aware of any facts which demonstrate that the applicant’s ministry should be restricted?", "select", { required: true, options: yesNo }),
  field("restrictionExplanation", "If yes, please relate those facts.", "textarea", { showWhen: { key: "restrictionConcern", value: "yes" }, required: true }),
  field("emotionalStability", "Does the applicant seem emotionally stable and consistent?", "select", { required: true, options: yesNo }),
  field("worksWithOthers", "Does the applicant work well with others?", "select", { required: true, options: yesNo }),
  field("judgmentDiscretion", "Does the applicant exercise good judgment and discretion?", "select", { required: true, options: yesNo }),
  field("appearanceHabits", "Does the applicant appear neat and clean in habits and dress?", "select", { required: true, options: yesNo }),
  field("initiativeLeadership", "Does the applicant exhibit initiative and leadership ability?", "select", { required: true, options: yesNo }),
  field("reliabilityIntegrity", "Does the applicant have a reputation for reliability and integrity?", "select", { required: true, options: yesNo }),
  field("cheerfulDisposition", "Does the applicant have a cheerful and optimistic disposition?", "select", { required: true, options: yesNo }),
  field("positiveInfluence", "Does the applicant have a marked influence for good over others?", "select", { required: true, options: yesNo }),
  field("employerConcernExplanation", "Please explain any concern or “No” response that needs context.", "textarea"),
  field("recommendation", "What is your personal, overall opinion of the applicant’s suitability for ministerial leadership?", "select", { required: true, options: recommendationOptions }),
  ...commonClose
];

const denominationQuestions = [
  field("credentialTypeAndDate", "Please indicate the type of credential currently held by the applicant and the date it was granted.", "textarea"),
  field("otherCredentialHistory", "Has the applicant held any other type of credential with your organization?", "select", { required: true, options: yesNo }),
  field("otherCredentialExplanation", "Please provide the credential type and date granted.", "textarea", { showWhen: { key: "otherCredentialHistory", value: "yes" } }),
  field("goodStanding", "Is the applicant in good standing as a minister with your organization?", "select", { required: true, options: yesNo }),
  field("goodStandingExplanation", "If no, please explain.", "textarea", { showWhen: { key: "goodStanding", value: "no" }, required: true }),
  field("disciplineRestoration", "Has the applicant ever been through a process of discipline and restoration with your organization?", "select", { required: true, options: yesNo }),
  field("disciplineExplanation", "If yes, please explain the circumstances.", "textarea", { showWhen: { key: "disciplineRestoration", value: "yes" }, required: true }),
  field("restrictionConcern", "Are you aware of any facts which demonstrate that the applicant’s ministry should be restricted?", "select", { required: true, options: yesNo }),
  field("restrictionExplanation", "If yes, please relate those facts.", "textarea", { showWhen: { key: "restrictionConcern", value: "yes" }, required: true }),
  field("vocationalCall", "Is there evidence in the applicant’s life and ministry of a vocational call to ministry?", "select", { required: true, options: yesNo }),
  field("accountability", "Describe the applicant’s acceptance of accountability and responsiveness to leadership.", "textarea", { required: true }),
  field("recommendation", "Based on your knowledge of the applicant, how would you recommend the applicant for a ministerial credential?", "select", { required: true, options: recommendationOptions }),
  ...commonClose
];

export const REFERENCE_TEMPLATES = Object.freeze({
  reference_pastor: Object.freeze({ key: "reference_pastor", label: "Lead Pastor Reference", questions: pastorQuestions }),
  reference_individual: Object.freeze({ key: "reference_individual", label: "Personal / Ministry Reference", questions: individualQuestions }),
  reference_employer: Object.freeze({ key: "reference_employer", label: "Employer Reference", questions: employerQuestions }),
  reference_denomination: Object.freeze({ key: "reference_denomination", label: "Denomination / Credentialing Body Reference", questions: denominationQuestions })
});

export function referenceTemplate(key) {
  return REFERENCE_TEMPLATES[key] || REFERENCE_TEMPLATES.reference_individual;
}

export function visibleReferenceQuestion(question, answers) {
  const rule = question.showWhen;
  if (!rule) return true;
  return answers?.[rule.key] === rule.value;
}

export function validateReferenceAnswers(templateKey, answers) {
  const template = referenceTemplate(templateKey);
  const errors = [];
  for (const question of template.questions) {
    if (!visibleReferenceQuestion(question, answers)) continue;
    const value = answers?.[question.key];
    if (question.required && (value === null || value === undefined || String(value).trim() === "")) {
      errors.push(`${question.label} is required.`);
    }
    if (question.type === "rating" && value !== "" && value !== null && value !== undefined) {
      const ratingValue = Number(value);
      if (!Number.isFinite(ratingValue) || ratingValue < 1 || ratingValue > 10) errors.push(`${question.label} must be rated from 1 to 10.`);
    }
  }
  return errors;
}

export function referenceConcernFlags(templateKey, answers) {
  const flags = {};
  if (answers?.restrictionConcern === "yes") flags.restrictionConcern = true;
  if (answers?.recommendation === "do_not_recommend" || answers?.recommendation === "recommend_with_reservations") flags.recommendationConcern = true;
  if (templateKey === "reference_denomination") {
    if (answers?.goodStanding === "no") flags.notInGoodStanding = true;
    if (answers?.disciplineRestoration === "yes") flags.disciplineRestoration = true;
    if (answers?.vocationalCall === "no") flags.vocationalCallConcern = true;
  }
  if (templateKey === "reference_employer" && answers?.wouldRehire === "no") flags.rehireConcern = true;
  return flags;
}
