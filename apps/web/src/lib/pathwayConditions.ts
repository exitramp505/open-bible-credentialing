export type PathwayConditionSource = "getting_acquainted" | "ministerial_application" | "region";
export type PathwayConditionOperator =
  | "equals"
  | "not_equals"
  | "is_true"
  | "is_false"
  | "is_set"
  | "is_not_set";

export type PathwayConditionField = {
  source: PathwayConditionSource;
  key: string;
  label: string;
  valueType: "boolean" | "yes_no" | "text" | "enum";
  options?: Array<{ value: string; label: string }>;
};

export const PATHWAY_CONDITION_FIELDS: PathwayConditionField[] = [
  {
    source: "region",
    key: "code",
    label: "Assigned Open Bible region",
    valueType: "enum",
    options: [
      { value: "east", label: "Open Bible East" },
      { value: "central", label: "Open Bible Central" },
      { value: "pacific", label: "Open Bible Pacific" },
      { value: "mountain_plains", label: "Open Bible Mountain Plains" },
      { value: "southeast", label: "Open Bible Southeast" }
    ]
  },
  {
    source: "getting_acquainted",
    key: "marital.previousMarriages",
    label: "Getting Acquainted · Previous marriages",
    valueType: "boolean"
  },
  {
    source: "getting_acquainted",
    key: "marital.status",
    label: "Getting Acquainted · Marital status",
    valueType: "enum",
    options: [
      { value: "single", label: "Single" },
      { value: "married", label: "Married" },
      { value: "widowed", label: "Widowed" },
      { value: "divorced", label: "Divorced" },
      { value: "other", label: "Other" }
    ]
  },
  {
    source: "getting_acquainted",
    key: "address.state",
    label: "Getting Acquainted · Mailing state",
    valueType: "text"
  },
  {
    source: "getting_acquainted",
    key: "countryOfBirth",
    label: "Getting Acquainted · Country of birth",
    valueType: "text"
  },
  {
    source: "ministerial_application",
    key: "applicantPreviousMarriages",
    label: "Application · Applicant previous marriages",
    valueType: "yes_no"
  },
  {
    source: "ministerial_application",
    key: "spousePreviousMarriages",
    label: "Application · Spouse previous marriages",
    valueType: "yes_no"
  },
  {
    source: "ministerial_application",
    key: "religiousDiscipline",
    label: "Application · Previous/current religious discipline",
    valueType: "yes_no"
  },
  {
    source: "ministerial_application",
    key: "childSupportObligation",
    label: "Application · Child-support obligation",
    valueType: "yes_no"
  },
  {
    source: "ministerial_application",
    key: "minorChildrenWithoutSupport",
    label: "Application · Minor children without support",
    valueType: "yes_no"
  },
  {
    source: "ministerial_application",
    key: "healthConcerns",
    label: "Application · Health concerns affecting ministry",
    valueType: "yes_no"
  },
  {
    source: "ministerial_application",
    key: "criminalConviction",
    label: "Application · Criminal conviction",
    valueType: "yes_no"
  },
  {
    source: "ministerial_application",
    key: "sexualMisconduct",
    label: "Application · Sexual misconduct disclosure",
    valueType: "yes_no"
  },
  {
    source: "ministerial_application",
    key: "civilLiability",
    label: "Application · Civil liability",
    valueType: "yes_no"
  },
  {
    source: "ministerial_application",
    key: "employerSued",
    label: "Application · Employer sued because of conduct",
    valueType: "yes_no"
  },
  {
    source: "ministerial_application",
    key: "spiritBaptized",
    label: "Application · Baptism in the Holy Spirit",
    valueType: "yes_no"
  },
  {
    source: "ministerial_application",
    key: "prayInTongues",
    label: "Application · Prays in tongues",
    valueType: "yes_no"
  },
  {
    source: "ministerial_application",
    key: "countryOfCurrentCitizenship",
    label: "Application · Current citizenship",
    valueType: "text"
  },
  {
    source: "ministerial_application",
    key: "currentEmployer",
    label: "Application · Current employer",
    valueType: "text"
  }
];

export const PATHWAY_CONDITION_SOURCE_LABELS: Record<PathwayConditionSource, string> = {
  getting_acquainted: "Getting Acquainted",
  ministerial_application: "Ministerial application",
  region: "Assigned region"
};

export function fieldsForConditionSource(source: PathwayConditionSource) {
  return PATHWAY_CONDITION_FIELDS.filter((field) => field.source === source);
}

export function conditionField(source: PathwayConditionSource, key: string) {
  return PATHWAY_CONDITION_FIELDS.find((field) => field.source === source && field.key === key) || null;
}
