export const PIPELINE_COLUMNS = [
  { id: "intake", label: "Intake", states: ["draft_intake", "awaiting_routing"] },
  { id: "district", label: "District", states: ["awaiting_district_review"] },
  { id: "red", label: "RED", states: ["awaiting_red_review", "red_exception_review"] },
  { id: "pathway", label: "Pathway", states: ["invited", "active_pathway"] },
  { id: "review", label: "Staff review", states: ["awaiting_staff_review"] },
  { id: "background", label: "Background", states: ["background_check"] },
  { id: "interview", label: "Interview", states: ["ready_for_interview", "interview_scheduled"] },
  { id: "board", label: "Board", states: ["awaiting_regional_board"] },
  { id: "national", label: "National", states: ["awaiting_national", "approved"] },
  { id: "credentialed", label: "Credentialed", states: ["credentialed"] }
];

export const HOLD_STATES = ["on_hold", "withdrawn", "declined", "archived"];

export const STATE_LABELS = {
  draft_intake: "Draft",
  awaiting_routing: "Needs routing",
  awaiting_district_review: "Waiting on District Director",
  awaiting_red_review: "Waiting on RED",
  red_exception_review: "Additional RED review",
  invited: "Invited to pathway",
  active_pathway: "Completing pathway",
  awaiting_staff_review: "Staff compiling packet",
  background_check: "Background check",
  ready_for_interview: "Ready for interview",
  interview_scheduled: "Interview scheduled",
  awaiting_regional_board: "Regional board",
  awaiting_national: "National committee",
  approved: "Approved — issue credential",
  credentialed: "Credentialed",
  on_hold: "On hold",
  withdrawn: "Withdrawn",
  declined: "Declined",
  archived: "Archived"
};

/** Short marks for the pipeline card — not the full manage-page list. */
export const CARD_GROUPS = [
  { key: "intake", short: "GA" },
  { key: "orientation", short: "Orient" },
  { key: "application", short: "App" },
  { key: "documents", short: "Docs" },
  { key: "references", short: "Refs" },
  { key: "assessments", short: "Doctrine" },
  { key: "background", short: "BG" },
  { key: "interview", short: "Interview" }
];

export const GROUPS = [
  { key: "intake", label: "Getting Acquainted" },
  { key: "orientation", label: "Orientation" },
  { key: "application", label: "Application" },
  { key: "documents", label: "Uploads" },
  { key: "education", label: "Education" },
  { key: "references", label: "References" },
  { key: "assessments", label: "Assessments" },
  { key: "background", label: "Background" },
  { key: "interview", label: "Interview" },
  { key: "approvals", label: "Approvals" }
];

/**
 * Staff/applicant journey cards. Pathway begins Application → Uploads → References,
 * followed by Open Bible orientation, education, doctrine, and remaining forms.
 * Workflow stages stay for DD/RED/board. Do not invent Pathwright steps
 * we do not already track (Life Beneficiary, Our Statements, regional test content).
 */
export const JOURNEY_STAGES = [
  {
    id: "intake",
    label: "Intake",
    phase: "staff_pre",
    owner: "Regional staff",
    copy: "Getting Acquainted is in. District is assigned from mailing state when the mapping is clear. Regional staff confirm and send it to the District Director."
  },
  {
    id: "district",
    label: "District",
    phase: "staff_pre",
    owner: "District Director",
    copy: "The District Director reads Getting Acquainted and approves or declines."
  },
  {
    id: "red",
    label: "RED",
    phase: "staff_pre",
    owner: "RED",
    copy: "The RED approves after the District Director. Previous-marriage files stay here as Additional RED Review."
  },
  {
    id: "application",
    label: "Application",
    phase: "pathway",
    owner: "Applicant",
    subtitle: "Complete the Application for Ministerial Credentials. Answers save automatically while the applicant works.",
    groups: ["application"]
  },
  {
    id: "uploads",
    label: "Uploads",
    phase: "pathway",
    owner: "Applicant",
    subtitle: "Upload the documents required for the credential file after the application is submitted.",
    groups: ["documents"]
  },
  {
    id: "references",
    label: "References",
    phase: "pathway",
    owner: "Applicant & references",
    subtitle: "Submit and follow up with references.",
    groups: ["references"]
  },
  {
    id: "who_we_are",
    label: "Who We Are",
    phase: "pathway",
    owner: "Applicant",
    subtitle: "Part 1: Find out more about Open Bible Churches.",
    keys: ["heritage_and_horizons", "we_believe"]
  },
  {
    id: "how_we_function",
    label: "How We Function",
    phase: "pathway",
    owner: "Applicant",
    subtitle: "Part 2: How Open Bible Churches function as an organization.",
    keys: ["governance", "partnership_1", "partnership_2"]
  },
  {
    id: "how_we_minister",
    label: "How We Minister",
    phase: "pathway",
    owner: "Applicant",
    subtitle: "Part 3: How we do what we do.",
    keys: ["mission_venture_plan", "global_missions", "connections"]
  },
  {
    id: "education",
    label: "Education",
    phase: "pathway",
    owner: "Staff",
    subtitle: "Discipleship equivalents and additional studies staff confirm.",
    groups: ["education"]
  },
  {
    id: "doctrine",
    label: "Doctrinal Assessment",
    phase: "pathway",
    owner: "Applicant",
    subtitle: "Prepare for and take the doctrinal assessment.",
    keys: ["doctrinal_assessment", "doctrine_graded", "uniquely_you"]
  },
  {
    id: "info_forms",
    label: "Information & Forms",
    phase: "pathway",
    owner: "Staff",
    subtitle: "Additional forms before interview and approval.",
    keys: ["sit_waiver", "red_directed"]
  },
  {
    id: "review",
    label: "Staff review",
    phase: "staff_post",
    owner: "Regional staff",
    copy: "Staff compile the credentialing packet while pathway requirements, including the background check, are completed."
  },
  {
    id: "background",
    label: "Background",
    phase: "staff_post",
    owner: "Regional staff",
    copy: "Regional staff initiate the check through the region's approved provider. The platform tracks applicant completion, the protected report, review, and final clearance."
  },
  {
    id: "interview",
    label: "Interview",
    phase: "staff_post",
    owner: "Regional staff",
    copy: "Schedule the interview, then record that it is done."
  },
  {
    id: "board",
    label: "Board",
    phase: "staff_post",
    owner: "RED / board",
    copy: "Regional board vote."
  },
  {
    id: "national",
    label: "National",
    phase: "staff_post",
    owner: "National",
    copy: "National committee decision, then issue the credential."
  },
  {
    id: "credentialed",
    label: "Credentialed",
    phase: "staff_post",
    owner: "",
    copy: "Credential has been issued."
  }
];

const DONE = new Set(["complete", "waived", "not_applicable"]);

function req(partial) {
  return {
    isRequired: true,
    blocksProgress: true,
    owner: "applicant",
    fulfillmentKind: "task",
    status: "not_started",
    ...partial
  };
}

export function requirementCatalog(credentialType = "ministerial_license") {
  const rows = [
    req({ key: "getting_acquainted", label: "Getting Acquainted", group: "intake", gate: "intake", owner: "applicant", fulfillmentKind: "form_submission" }),
    req({ key: "heritage_and_horizons", label: "Heritage & Horizons", group: "orientation", gate: "pathway", fulfillmentKind: "module" }),
    req({ key: "we_believe", label: "We Believe", group: "orientation", gate: "pathway", fulfillmentKind: "module" }),
    req({ key: "governance", label: "Governance", group: "orientation", gate: "pathway", fulfillmentKind: "module" }),
    req({ key: "partnership_1", label: "Partnership 1", group: "orientation", gate: "pathway", fulfillmentKind: "module" }),
    req({ key: "partnership_2", label: "Partnership 2", group: "orientation", gate: "pathway", fulfillmentKind: "module" }),
    req({ key: "mission_venture_plan", label: "Mission Venture Plan", group: "orientation", gate: "pathway", fulfillmentKind: "module" }),
    req({ key: "global_missions", label: "Global Missions", group: "orientation", gate: "pathway", fulfillmentKind: "module" }),
    req({ key: "connections", label: "Connections", group: "orientation", gate: "pathway", fulfillmentKind: "module" }),
    req({ key: "application_form", label: "Credential application", group: "application", gate: "pathway", fulfillmentKind: "form_submission" }),
    req({ key: "application_fee", label: "Application fee", group: "application", gate: "pathway", owner: "staff", fulfillmentKind: "payment" }),
    req({ key: "photo", label: "Personal photo", group: "documents", gate: "pathway", fulfillmentKind: "document_upload" }),
    req({ key: "resume", label: "Ministerial résumé", group: "documents", gate: "pathway", fulfillmentKind: "document_upload" }),
    req({ key: "transcripts", label: "Educational transcripts", group: "documents", gate: "pathway", fulfillmentKind: "document_upload" }),
    req({ key: "immigration_docs", label: "Immigration / Green Card (if applicable)", group: "documents", gate: "pathway", isRequired: false, blocksProgress: false, fulfillmentKind: "document_upload" }),
    req({ key: "discipleship_1", label: "Discipleship 1 equivalent", group: "education", gate: "pathway", owner: "staff", fulfillmentKind: "staff_review" }),
    req({ key: "discipleship_2", label: "Discipleship 2 equivalent", group: "education", gate: "pathway", owner: "staff", fulfillmentKind: "staff_review" }),
    req({ key: "pastoral_reference", label: "Pastoral reference", group: "references", gate: "pathway", owner: "third_party", fulfillmentKind: "reference" }),
    req({ key: "employer_reference", label: "Employer reference", group: "references", gate: "pathway", owner: "third_party", fulfillmentKind: "reference" }),
    req({ key: "individual_reference_1", label: "Individual reference 1", group: "references", gate: "pathway", owner: "third_party", fulfillmentKind: "reference" }),
    req({ key: "individual_reference_2", label: "Individual reference 2", group: "references", gate: "pathway", owner: "third_party", fulfillmentKind: "reference" }),
    req({ key: "denominational_reference", label: "Denominational reference", group: "references", gate: "pathway", isRequired: false, blocksProgress: false, owner: "third_party", fulfillmentKind: "reference" }),
    req({ key: "doctrinal_assessment", label: "Doctrinal assessment", group: "assessments", gate: "pathway", fulfillmentKind: "assessment" }),
    req({ key: "doctrine_graded", label: "Doctrine graded", group: "assessments", gate: "pathway", owner: "staff", fulfillmentKind: "staff_review" }),
    req({ key: "uniquely_you", label: "Uniquely You profile", group: "assessments", gate: "pathway", fulfillmentKind: "external_status" }),
    req({ key: "sit_waiver", label: "Secular Income Tithe Waiver", group: "application", gate: "pathway", isRequired: false, blocksProgress: false, owner: "staff", fulfillmentKind: "form_submission" }),
    req({ key: "staff_packet", label: "Compile credentialing packet", group: "approvals", gate: "pre_interview", owner: "staff", fulfillmentKind: "staff_review" }),
    req({ key: "background_check", label: "Regional background check", group: "background", gate: "pre_interview", owner: "staff", fulfillmentKind: "background_check" }),
    req({ key: "interview", label: "Credentialing interview", group: "interview", gate: "pre_interview", owner: "staff", fulfillmentKind: "interview" }),
    req({ key: "regional_board", label: "Regional board vote", group: "approvals", gate: "issuance", owner: "staff", fulfillmentKind: "approval" }),
    req({ key: "national_committee", label: "National committee", group: "approvals", gate: "issuance", owner: "staff", fulfillmentKind: "approval" })
  ];

  if (credentialType === "certified_ministerial_license") {
    rows.push(
      req({ key: "nt_studies", label: "New Testament studies", group: "education", gate: "pathway", owner: "staff", fulfillmentKind: "staff_review" }),
      req({ key: "ot_studies", label: "Old Testament studies", group: "education", gate: "pathway", owner: "staff", fulfillmentKind: "staff_review" }),
      req({ key: "hermeneutics", label: "Hermeneutics", group: "education", gate: "pathway", owner: "staff", fulfillmentKind: "staff_review" }),
      req({ key: "homiletics", label: "Homiletics", group: "education", gate: "pathway", owner: "staff", fulfillmentKind: "staff_review" }),
      req({ key: "church_admin", label: "Church administration", group: "education", gate: "pathway", owner: "staff", fulfillmentKind: "staff_review" })
    );
  }

  if (credentialType === "specialized_ministerial_license") {
    return [
      req({ key: "getting_acquainted", label: "Getting Acquainted", group: "intake", gate: "intake", fulfillmentKind: "form_submission" }),
      req({ key: "red_directed", label: "RED-directed requirements", group: "application", gate: "pathway", owner: "staff", fulfillmentKind: "red_directed" })
    ];
  }

  return rows;
}

export function snapshotRequirements(credentialType) {
  const type = !credentialType || credentialType === "unassigned" ? "ministerial_license" : credentialType;
  return requirementCatalog(type).map((row) => ({ ...row }));
}

export function isSatisfied(row) {
  if (DONE.has(row.status)) return true;
  if (row.status === "submitted" && (row.fulfillmentKind === "form_submission" || row.fulfillmentKind === "assessment")) {
    return row.key !== "doctrinal_assessment";
  }
  return false;
}

export function groupStatus(requirements, groupKey) {
  const items = requirements.filter((row) => row.group === groupKey);
  if (!items.length) return "empty";
  const required = items.filter((row) => row.isRequired);
  if (required.length && required.every(isSatisfied)) return "complete";
  if (items.some((row) => row.status !== "not_started")) return "current";
  return "todo";
}

export function progress(requirements) {
  const required = requirements.filter((row) => row.isRequired);
  const done = required.filter(isSatisfied);
  const remaining = required.filter((row) => !isSatisfied(row));
  const percent = required.length ? Math.round((done.length / required.length) * 100) : 0;
  return { done: done.length, total: required.length, remaining, percent };
}

export function columnForState(state) {
  if (HOLD_STATES.includes(state)) return state;
  return PIPELINE_COLUMNS.find((col) => col.states.includes(state))?.id || "intake";
}

export function itemsForJourneyStage(requirements, stageId) {
  const stage = JOURNEY_STAGES.find((row) => row.id === stageId);
  const rows = requirements || [];
  if (!stage) return [];
  if (stage.keys) return rows.filter((row) => stage.keys.includes(row.key));
  if (stage.groups) return rows.filter((row) => stage.groups.includes(row.group));
  if (stageId === "intake") return rows.filter((row) => row.group === "intake");
  if (stageId === "review") return rows.filter((row) => row.key === "staff_packet");
  if (stageId === "background") return rows.filter((row) => row.group === "background");
  if (stageId === "interview") return rows.filter((row) => row.group === "interview");
  if (stageId === "board") return rows.filter((row) => row.key === "regional_board");
  if (stageId === "national") return rows.filter((row) => row.key === "national_committee");
  return [];
}

export function firstOpenPathwayStage(requirements) {
  const pathway = JOURNEY_STAGES.filter((row) => row.phase === "pathway");
  for (const stage of pathway) {
    const items = itemsForJourneyStage(requirements, stage.id);
    if (!items.length) continue;
    const unfinished = items.filter((row) => row.isRequired && !DONE.has(row.status));
    if (unfinished.length) return stage.id;
  }
  const withItems = pathway.filter((stage) => itemsForJourneyStage(requirements, stage.id).length);
  return withItems.length ? withItems[withItems.length - 1].id : "application";
}

export function stageColumnFor(application) {
  const state = application.workflowState;
  if (state === "credentialed") return "credentialed";
  const liveState = HOLD_STATES.includes(state) ? application.priorWorkflowState || "active_pathway" : state;
  const column = columnForState(liveState);
  if (column === "pathway" || liveState === "invited" || liveState === "active_pathway") {
    return firstOpenPathwayStage(application.requirements);
  }
  return column;
}

export function stageForHistoryAction(action) {
  const key = String(action || "");
  if (key.startsWith("note:")) return key.slice(5);
  if (
    key === "assign_district" ||
    key === "submit_getting_acquainted" ||
    key.includes("routing") ||
    key === "cm_decline_intake"
  ) {
    return "intake";
  }
  if (key.startsWith("dd_")) return "district";
  if (key.startsWith("red_")) return "red";
  if (key === "claim_invite") return "application";
  if (key === "submit_application_form") return "application";
  if (key.startsWith("requirement:photo:") || key.startsWith("requirement:resume:") || key.startsWith("requirement:transcripts:") || key.startsWith("requirement:immigration_docs:")) return "uploads";
  if (key === "submit_pathway_for_review" || key === "place_on_hold") return "info_forms";
  if (key === "packet_ready_for_background") return "review";
  if (key.includes("background")) return "background";
  if (key.includes("interview")) return "interview";
  if (key.startsWith("board_")) return "board";
  if (key.startsWith("national_") || key === "issue_credential") return "national";
  return null;
}

export function nextOwner(application) {
  const state = application.workflowState;
  if (state === "awaiting_routing") {
    return application.districtName
      ? "Regional staff — send to District Director"
      : "Regional staff — assign district";
  }
  if (state === "awaiting_district_review") return "District Director — approve intake";
  if (state === "awaiting_red_review" || state === "red_exception_review") return "RED — approve and invite";
  if (state === "invited") return "Applicant — create account from invite email";
  if (state === "active_pathway") {
    const remaining = progress(application.requirements || []).remaining;
    const applicantItem = remaining.find((row) => row.owner === "applicant" || row.owner === "third_party");
    if (applicantItem) return `Applicant — ${applicantItem.label}`;
    const staffItem = remaining.find((row) => row.owner === "staff");
    if (staffItem) return `Staff — ${staffItem.label}`;
    return "Credentialing Manager — send to staff review";
  }
  if (state === "awaiting_staff_review") return "Credentialing Manager — compile packet";
  if (state === "background_check") return "Regional credentialing staff — background check";
  if (state === "ready_for_interview") return "Interview coordinator — schedule";
  if (state === "interview_scheduled") return "Interview committee — complete report";
  if (state === "awaiting_regional_board") return "RED / board — vote";
  if (state === "awaiting_national") return "Credentialing Manager — record National decision";
  if (state === "approved") return "Credentialing Manager — issue credential";
  if (state === "credentialed") return "Complete";
  if (state === "on_hold") return "On hold";
  if (state === "declined") return "Closed";
  return "Staff";
}

export function credentialTypeLabel(code) {
  return {
    unassigned: "Not set",
    ministerial_license: "Ministerial License",
    certified_ministerial_license: "Certified Ministerial License",
    specialized_ministerial_license: "Specialized Ministerial License",
    ordination: "Ordination"
  }[code] || code || "Not set";
}
