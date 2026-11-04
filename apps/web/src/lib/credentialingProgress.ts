import type { LiveStaffApplicantRow } from "./staffApplicants";

export const CREDENTIALING_PHASES = [
  { key: "entry", label: "Entry & approval", shortLabel: "Entry" },
  { key: "requirements", label: "Applicant requirements", shortLabel: "Requirements" },
  { key: "interview_ready", label: "Interview readiness", shortLabel: "Interview" },
  { key: "regional", label: "Regional decision", shortLabel: "Regional" },
  { key: "national", label: "National & completion", shortLabel: "National" }
] as const;

const PHASE_BY_STATE: Record<string, number> = {
  draft_intake: 0,
  awaiting_routing: 0,
  awaiting_district_review: 0,
  awaiting_red_review: 0,
  red_exception_review: 0,
  invited: 0,
  active_pathway: 1,
  awaiting_staff_review: 1,
  background_check: 1,
  ready_for_interview: 2,
  interview_scheduled: 2,
  awaiting_regional_board: 3,
  awaiting_national: 4,
  approved: 4,
  credentialed: 4
};

export function credentialingPhaseIndex(state: string) {
  return PHASE_BY_STATE[state] ?? 1;
}

export type CredentialingPhaseState = "complete" | "current" | "upcoming";

export type CredentialingProgressModel = {
  phaseIndex: number;
  phaseNumber: number;
  phaseLabel: string;
  phaseStates: CredentialingPhaseState[];
  segments: boolean[];
  completed: boolean;
};

export function credentialingProgress(row: Pick<LiveStaffApplicantRow,"workflowState">): CredentialingProgressModel {
  const phaseIndex = credentialingPhaseIndex(row.workflowState);
  const completed = row.workflowState === "credentialed";
  return {
    phaseIndex,
    phaseNumber: phaseIndex + 1,
    phaseLabel: CREDENTIALING_PHASES[phaseIndex].label,
    phaseStates: CREDENTIALING_PHASES.map((_, index) =>
      completed || index < phaseIndex ? "complete" : index === phaseIndex ? "current" : "upcoming"
    ),
    segments: CREDENTIALING_PHASES.map((_, index) => completed || index <= phaseIndex),
    completed
  };
}

export type ApplicantStepKey =
  | "ga"
  | "routing"
  | "district-review"
  | "red-intake"
  | "account"
  | "application"
  | "references"
  | "doctrine"
  | "dr"
  | "sit"
  | "packet"
  | "background"
  | "schedule"
  | "interview"
  | "interview-report"
  | "regional-board"
  | "national-review"
  | "credential-issued"
  | "notes";

export type ApplicantActionAttention = "staff" | "applicant" | "shared" | "complete" | "closed";

export type NextApplicantAction = {
  label: string;
  owner: string;
  step: ApplicantStepKey;
  attention: ApplicantActionAttention;
};

export function actionAttentionLabel(attention: ApplicantActionAttention) {
  if (attention === "staff") return "Waiting on us";
  if (attention === "applicant") return "Waiting on applicant";
  if (attention === "shared") return "Shared next step";
  if (attention === "complete") return "Complete";
  return null;
}

export function nextApplicantAction(row: LiveStaffApplicantRow): NextApplicantAction {
  if(row.workflowState==="on_hold")return {label:"Applicant on hold",owner:"Credentialing team",step:"notes",attention:"closed"};
  if(["archived","declined","withdrawn"].includes(row.workflowState))return {label:"Review closed file",owner:"Closed file",step:"notes",attention:"closed"};
  if (row.workflowState === "awaiting_routing") return { label: "Route Getting Acquainted", owner: "Regional staff", step: "routing", attention: "staff" };
  if (row.workflowState === "awaiting_district_review") return { label: "District Director review", owner: "District Director", step: "district-review", attention: "staff" };
  if (row.workflowState === "awaiting_red_review" || row.workflowState === "red_exception_review") return { label: "RED review", owner: "Regional Executive Director", step: "red-intake", attention: "staff" };
  if (row.workflowState === "invited") return { label: "Create credentialing account", owner: "Applicant", step: "account", attention: "applicant" };

  if (["awaiting_grading","grading_in_progress"].includes(row.doctrineStatus || "")) return { label: "Grade doctrinal assessment", owner: "Doctrine reviewer", step: "doctrine", attention: "staff" };
  if (row.doctrineStatus === "referred_to_red") return { label: "Review doctrine result", owner: "RED", step: "doctrine", attention: "staff" };
  if (row.sitWaiverStatus === "submitted") return { label: "Review SIT waiver", owner: "RED", step: "sit", attention: "staff" };
  if (["report_received","follow_up_required","applicant_reported_complete","under_review"].includes(row.backgroundStatus || "")) return { label: "Review background check", owner: "Regional staff", step: "background", attention: "staff" };

  if (row.workflowState === "awaiting_staff_review" && row.packetStatus !== "frozen") return { label: "Compile interview-ready file", owner: "Regional staff", step: "packet", attention: "staff" };
  if (["ready_for_interview","interview_scheduled"].includes(row.workflowState) || ["draft","ready","in_progress"].includes(row.committeeStatus || "") || ["scheduled","in_progress","discussion_complete"].includes(row.interviewStatus || "")) {
    if (row.interviewStatus === "discussion_complete") return { label: "Complete interview report", owner: "Interview team", step: "interview-report", attention: "staff" };
    if (row.workflowState === "ready_for_interview" || row.committeeStatus === "ready") return { label: "Schedule credential interview", owner: "Interview team", step: "schedule", attention: "staff" };
    return { label: "Prepare credential interview", owner: "Interview team", step: "interview", attention: "staff" };
  }
  if (row.workflowState === "awaiting_regional_board") return { label: "Regional Board action", owner: "RED / Regional Board", step: "regional-board", attention: "staff" };
  if (row.workflowState === "awaiting_national") return { label: "National Committee processing", owner: "National", step: "national-review", attention: "staff" };
  if (row.workflowState === "approved") return { label: "Issue credential", owner: "Credentialing staff", step: "credential-issued", attention: "staff" };
  if (row.workflowState === "credentialed") return { label: "Credentialing complete", owner: "Complete", step: "credential-issued", attention: "complete" };

  if (row.workflowState === "active_pathway") {
    if (!row.referencesStatus || row.referencesStatus !== "completed") return { label: "Complete credentialing requirements", owner: "Applicant", step: "application", attention: "applicant" };
    if (!row.doctrineStatus || row.doctrineStatus !== "completed") return { label: "Doctrine in progress", owner: "Applicant / staff", step: "doctrine", attention: "shared" };
  }
  if (["declined","withdrawn","archived"].includes(row.workflowState)) return { label: "Review closed file", owner: "Closed file", step: "notes", attention: "closed" };
  return { label: "Continue credentialing pathway", owner: "Applicant / staff", step: "application", attention: "shared" };
}

export function prettyWorkflow(value: string | null | undefined) {
  return String(value || "Not started").replaceAll("_"," ").replace(/\b\w/g,(letter)=>letter.toUpperCase());
}
