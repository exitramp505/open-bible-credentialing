import type { LocalApplication } from "./store";

const KEY = "obe-divorce-remarriage-v1";

export type DRStatus =
  | "awaiting_assignment"
  | "interview_assigned"
  | "interview_in_progress"
  | "awaiting_red_review"
  | "clarification_requested"
  | "board_ready"
  | "board_scheduled"
  | "resolved_approved"
  | "resolved_not_approved"
  | "cancelled";

export type DRMarriage = {
  id: string;
  sequenceNumber: number;
  formerSpouseName: string;
  marriedAt: string;
  endedAt: string;
  endedBy: string;
  counselingSought: string;
  circumstances: string;
  basisCode: string;
  basisLabel: string;
  policyVersion: string;
  basisExplanation: string;
};

export type DRReview = {
  id: string;
  recommendation: string;
  determinationCode: string;
  determinationLabel: string;
  policyVersion: string;
  notes: string;
  reviewedBy: string;
  reviewedAt: string;
};

export type DRBoardAction = {
  id: string;
  meetingDate: string;
  eligibleVoters: number | null;
  membersPresent: number | null;
  yesVotes: number | null;
  noVotes: number | null;
  abstentions: number | null;
  result: "approved" | "not_approved" | "tabled";
  notes: string;
  recordedBy: string;
  recordedAt: string;
};

export type DRHistory = {
  at: string;
  actor: string;
  action: string;
  note?: string;
};

export type DRCase = {
  id: string;
  applicationId: string;
  subjectType: "applicant" | "spouse";
  subjectName: string;
  status: DRStatus;
  ownerRedEmail: string | null;
  assignedInterviewerEmail: string | null;
  assignedAt: string | null;
  interviewScheduledAt: string | null;
  interviewStartedAt: string | null;
  interviewCompletedAt: string | null;
  interviewPayload: {
    currentSpouseName: string;
    presentMarriageDate: string;
    livingWithPresentSpouse: string;
    summary: string;
    unresolvedQuestions: string;
    documentsNeeded: string;
    recommendationToRed: string;
  };
  marriages: DRMarriage[];
  reviews: DRReview[];
  boardActions: DRBoardAction[];
  createdAt: string;
  updatedAt: string;
  history: DRHistory[];
};

type Db = { cases: DRCase[] };

function load(): Db {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '{"cases":[]}') as Db;
    return { cases: Array.isArray(parsed.cases) ? parsed.cases : [] };
  } catch {
    return { cases: [] };
  }
}

function save(db: Db) {
  localStorage.setItem(KEY, JSON.stringify(db));
  window.dispatchEvent(new Event("obe-store-changed"));
}

function now() {
  return new Date().toISOString();
}

function emptyMarriage(sequenceNumber: number): DRMarriage {
  return {
    id: crypto.randomUUID(),
    sequenceNumber,
    formerSpouseName: "",
    marriedAt: "",
    endedAt: "",
    endedBy: "",
    counselingSought: "",
    circumstances: "",
    basisCode: "",
    basisLabel: "",
    policyVersion: "",
    basisExplanation: ""
  };
}

function personName(row: LocalApplication) {
  const first = String(row.answers.firstName || "").trim();
  const last = String(row.answers.lastName || "").trim();
  return (
    String(row.answers.preferredName || "").trim() ||
    String(row.answers.legalName || "").trim() ||
    [first, last].filter(Boolean).join(" ") ||
    "Applicant"
  );
}

function shouldCreateApplicant(row: LocalApplication, formAnswers?: Record<string, unknown>) {
  const marital = (row.answers.marital || {}) as Record<string, unknown>;
  return (
    marital.previousMarriages === true ||
    String(formAnswers?.applicantPreviousMarriages || "").toLowerCase() === "yes"
  );
}

function shouldCreateSpouse(formAnswers?: Record<string, unknown>) {
  return String(formAnswers?.spousePreviousMarriages || "").toLowerCase() === "yes";
}

function createCase(row: LocalApplication, subjectType: "applicant" | "spouse", subjectName: string, actor: string) {
  const stamp = now();
  const item: DRCase = {
    id: crypto.randomUUID(),
    applicationId: row.id,
    subjectType,
    subjectName: subjectName.trim() || (subjectType === "applicant" ? personName(row) : "Spouse"),
    status: "awaiting_assignment",
    ownerRedEmail: null,
    assignedInterviewerEmail: null,
    assignedAt: null,
    interviewScheduledAt: null,
    interviewStartedAt: null,
    interviewCompletedAt: null,
    interviewPayload: {
      currentSpouseName: subjectType === "applicant" ? String(row.answers.spouseName || "") : "",
      presentMarriageDate: "",
      livingWithPresentSpouse: "",
      summary: "",
      unresolvedQuestions: "",
      documentsNeeded: "",
      recommendationToRed: ""
    },
    marriages: [emptyMarriage(1)],
    reviews: [],
    boardActions: [],
    createdAt: stamp,
    updatedAt: stamp,
    history: [{ at: stamp, actor, action: "case_created", note: `${subjectType} divorce history detected` }]
  };
  return item;
}

export function ensureDivorceRemarriageCases(
  row: LocalApplication,
  formAnswers?: Record<string, unknown>,
  actor = "system"
): DRCase[] {
  const db = load();
  let changed = false;
  if (shouldCreateApplicant(row, formAnswers) && !db.cases.some((item) => item.applicationId === row.id && item.subjectType === "applicant")) {
    db.cases.push(createCase(row, "applicant", personName(row), actor));
    changed = true;
  }
  if (shouldCreateSpouse(formAnswers) && !db.cases.some((item) => item.applicationId === row.id && item.subjectType === "spouse")) {
    db.cases.push(createCase(row, "spouse", String(formAnswers?.spouseName || row.answers.spouseName || "Spouse"), actor));
    changed = true;
  }
  if (changed) save(db);
  return db.cases.filter((item) => item.applicationId === row.id).sort((a, b) => a.subjectType.localeCompare(b.subjectType));
}

export function listDivorceRemarriageCases(applicationId: string) {
  return load().cases.filter((item) => item.applicationId === applicationId).sort((a, b) => a.subjectType.localeCompare(b.subjectType));
}

function mutate(caseId: string, actor: string, action: string, updater: (item: DRCase) => void, note?: string) {
  const db = load();
  const item = db.cases.find((row) => row.id === caseId);
  if (!item) throw new Error("Divorce & Remarriage case not found.");
  updater(item);
  item.updatedAt = now();
  item.history.push({ at: item.updatedAt, actor, action, note });
  save(db);
  return item;
}

export function assignDRInterviewer(caseId: string, interviewerEmail: string, actor: string, ownerRedEmail?: string | null) {
  if (!interviewerEmail.trim()) throw new Error("Choose an interviewer.");
  return mutate(caseId, actor, "interviewer_assigned", (item) => {
    item.assignedInterviewerEmail = interviewerEmail.trim().toLowerCase();
    item.ownerRedEmail = ownerRedEmail?.trim().toLowerCase() || item.ownerRedEmail;
    item.assignedAt = now();
    item.status = "interview_assigned";
  }, interviewerEmail);
}

export function autosaveDRInterview(
  caseId: string,
  actor: string,
  input: Pick<DRCase, "interviewPayload" | "marriages" | "interviewScheduledAt">
) {
  const db = load();
  const item = db.cases.find((row) => row.id === caseId);
  if (!item) throw new Error("Divorce & Remarriage case not found.");
  item.interviewPayload = input.interviewPayload;
  item.marriages = input.marriages.map((marriage, index) => ({ ...marriage, sequenceNumber: index + 1 }));
  item.interviewScheduledAt = input.interviewScheduledAt;
  if (!item.interviewStartedAt) item.interviewStartedAt = now();
  if (item.status === "interview_assigned" || item.status === "clarification_requested") item.status = "interview_in_progress";
  item.updatedAt = now();
  save(db);
  return item;
}

export function addDRMarriage(caseId: string, actor: string) {
  return mutate(caseId, actor, "marriage_added", (item) => {
    item.marriages.push(emptyMarriage(item.marriages.length + 1));
  });
}

export function removeDRMarriage(caseId: string, marriageId: string, actor: string) {
  return mutate(caseId, actor, "marriage_removed", (item) => {
    if (item.marriages.length <= 1) throw new Error("Keep at least one previous-marriage record.");
    item.marriages = item.marriages.filter((row) => row.id !== marriageId).map((row, index) => ({ ...row, sequenceNumber: index + 1 }));
  }, marriageId);
}

export function completeDRInterview(caseId: string, actor: string) {
  return mutate(caseId, actor, "interview_completed", (item) => {
    if (!item.assignedInterviewerEmail) throw new Error("Assign an interviewer before completing the interview.");
    if (!item.marriages.some((marriage) => marriage.circumstances.trim())) {
      throw new Error("Add the circumstances for at least one previous marriage before completing the interview.");
    }
    item.interviewCompletedAt = now();
    item.status = "awaiting_red_review";
  });
}

export function requestDRClarification(caseId: string, note: string, actor: string) {
  if (!note.trim()) throw new Error("Add a clarification note.");
  return mutate(caseId, actor, "clarification_requested", (item) => {
    item.status = "clarification_requested";
    item.interviewCompletedAt = null;
  }, note.trim());
}

export function recordDRReview(
  caseId: string,
  actor: string,
  review: Omit<DRReview, "id" | "reviewedBy" | "reviewedAt">
) {
  return mutate(caseId, actor, "red_review_recorded", (item) => {
    const entry: DRReview = {
      ...review,
      id: crypto.randomUUID(),
      reviewedBy: actor,
      reviewedAt: now()
    };
    item.reviews.push(entry);
    item.status = "board_ready";
  });
}

export function recordDRBoardAction(
  caseId: string,
  actor: string,
  action: Omit<DRBoardAction, "id" | "recordedBy" | "recordedAt">
) {
  return mutate(caseId, actor, "board_action_recorded", (item) => {
    const votes = (action.yesVotes || 0) + (action.noVotes || 0) + (action.abstentions || 0);
    if (action.membersPresent !== null && votes > action.membersPresent) {
      throw new Error("Vote totals cannot exceed members present.");
    }
    item.boardActions.push({
      ...action,
      id: crypto.randomUUID(),
      recordedBy: actor,
      recordedAt: now()
    });
    if (action.result === "approved") item.status = "resolved_approved";
    else if (action.result === "not_approved") item.status = "resolved_not_approved";
    else item.status = "board_ready";
  }, action.result);
}

export function canFinalizeCredentialVote(applicationId: string) {
  const cases = listDivorceRemarriageCases(applicationId);
  return cases.every((item) => item.status === "resolved_approved" || item.status === "cancelled");
}

export function unresolvedDRCases(applicationId: string) {
  return listDivorceRemarriageCases(applicationId).filter(
    (item) => item.status !== "resolved_approved" && item.status !== "cancelled"
  );
}

export function drStatusLabel(status: DRStatus) {
  const labels: Record<DRStatus, string> = {
    awaiting_assignment: "Needs assignment",
    interview_assigned: "Interview assigned",
    interview_in_progress: "Interview in progress",
    awaiting_red_review: "Awaiting RED review",
    clarification_requested: "Clarification requested",
    board_ready: "Board ready",
    board_scheduled: "Board scheduled",
    resolved_approved: "Approved",
    resolved_not_approved: "Not approved",
    cancelled: "Cancelled"
  };
  return labels[status];
}
