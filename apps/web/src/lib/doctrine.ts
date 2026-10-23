import { requireSupabase } from "./supabase";

export type DoctrineAttemptStatus =
  | "in_progress"
  | "awaiting_grading"
  | "grading_in_progress"
  | "referred_to_red"
  | "retake_authorized"
  | "completed"
  | "cancelled";

export type DoctrineResultCode =
  | "pending"
  | "met_requirement"
  | "red_review_required"
  | "manual_threshold_review"
  | "clarification_required"
  | "resolved_after_red"
  | "retake_authorized"
  | "doctrinal_alignment_not_resolved"
  | "cancelled";

export type DoctrineOption = {
  key: string;
  text: string;
  sortOrder: number;
};

export type DoctrineResponse = {
  selectedOptionKeys: string[];
  essayOptionKey: string | null;
  essayText: string;
  savedAt: string | null;
};

export type DoctrineQuestion = {
  id: string;
  questionKey: string;
  topicKey: string;
  topicLabel: string;
  sortOrder: number;
  questionType: "objective" | "essay";
  prompt: string;
  expectedSelectionCount: number | null;
  selectionLimit: number | null;
  maxPoints: number;
  options: DoctrineOption[];
  response: DoctrineResponse | null;
};

export type ApplicantDoctrineAttempt = {
  id: string;
  attemptNumber: number;
  mode: "written" | "oral";
  status: DoctrineAttemptStatus;
  startedAt: string;
  expiresAt: string | null;
  submittedAt: string | null;
  resultCode: DoctrineResultCode;
};

export type ApplicantDoctrineContext = {
  applicationId: string;
  canStart: boolean;
  referencesStatus: string;
  attempt: ApplicantDoctrineAttempt | null;
  history: ApplicantDoctrineAttempt[];
  assessment: null | {
    versionKey: string;
    title: string;
    instructions: string;
    honorStatement: string;
    timeLimitMinutes: number;
    allowBible: boolean;
    questions: DoctrineQuestion[];
  };
};

export type StaffDoctrineQueueRow = {
  applicationId: string;
  displayId: string;
  applicantName: string;
  credentialType: string;
  attemptId: string | null;
  attemptNumber: number | null;
  mode: "written" | "oral" | null;
  status: DoctrineAttemptStatus | "not_started";
  submittedAt: string | null;
  objectiveScore: number | null;
  essayScore: number | null;
  finalScore: number | null;
  finalPercentage: number | null;
  resultCode: DoctrineResultCode;
  gradedEssayCount: number;
  essayCount: number;
  concernCount: number;
};

export type StaffDoctrineQuestion = DoctrineQuestion & {
  correctOptionKeys: string[] | null;
  objectiveScore: null | {
    pointsAwarded: number;
    correctSelectedCount: number;
    selectedCount: number;
    extraSelectionCount: number;
  };
  rubric: string | null;
  review: null | {
    score: number;
    graderNote: string;
    doctrinalConcern: boolean;
    concernNote: string;
    graderUserId: string;
    gradedAt: string;
  };
};

export type StaffDoctrineAttempt = {
  attemptId: string;
  applicationId: string;
  displayId: string;
  applicantName: string;
  credentialType: string;
  attemptNumber: number;
  mode: "written" | "oral";
  status: DoctrineAttemptStatus;
  startedAt: string;
  expiresAt: string | null;
  submittedAt: string | null;
  objectiveScore: number | null;
  essayScore: number | null;
  finalScore: number | null;
  finalPercentage: number | null;
  thresholdPercent: number | null;
  thresholdPoints: number | null;
  thresholdPolicyLabel: string | null;
  resultCode: DoctrineResultCode;
  questions: StaffDoctrineQuestion[];
  redReviews: Array<{ outcome: string; notes: string; reviewedAt: string; redUserId: string }>;
};

async function authHeaders() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error("Sign in again to continue.");
  return { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` };
}

async function action<T>(body: Record<string, unknown>) {
  const response = await fetch("/api/doctrine-action", {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify(body)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || `Doctrine request failed (${response.status})`));
  return payload as T;
}

export async function getApplicantDoctrineContext() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_applicant_doctrine_context");
  if (error) throw error;
  return (data || null) as ApplicantDoctrineContext | null;
}

export async function startDoctrineAttempt() {
  return action<{ attemptId: string; status: DoctrineAttemptStatus }>({ action: "start" });
}

export async function submitDoctrineAttempt(attemptId: string) {
  return action<{ attemptId: string; status: DoctrineAttemptStatus; objectiveScore: number }>({ action: "submit", attemptId });
}

export async function expireDoctrineAttempt(attemptId: string) {
  return action<{ attemptId: string; status: DoctrineAttemptStatus; objectiveScore: number }>({ action: "expire", attemptId });
}

export async function saveDoctrineResponse(
  attemptId: string,
  questionId: string,
  selectedOptionKeys: string[],
  essayOptionKey: string | null,
  essayText: string | null
) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("save_applicant_doctrine_response", {
    p_attempt_id: attemptId,
    p_question_id: questionId,
    p_selected_option_keys: selectedOptionKeys,
    p_essay_option_key: essayOptionKey,
    p_essay_text: essayText
  });
  if (error) throw error;
  return String(data || "");
}

export async function getStaffDoctrineQueue() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_doctrine_queue");
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as StaffDoctrineQueueRow[];
}

/** Review-role-scoped single-applicant queue record, no transfer of the full queue. */
export async function getStaffApplicantDoctrineQueue(applicationId:string) {
  const {data,error}=await requireSupabase().rpc("current_staff_applicant_doctrine_queue",{p_application_id:applicationId});
  if(error)throw error;
  return (Array.isArray(data)?data:[]) as StaffDoctrineQueueRow[];
}

export async function getStaffDoctrineAttempt(attemptId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_doctrine_attempt", { p_attempt_id: attemptId });
  if (error) throw error;
  return (data || null) as StaffDoctrineAttempt | null;
}

export async function saveDoctrineEssayReview(
  attemptId: string,
  questionId: string,
  score: number,
  graderNote: string,
  doctrinalConcern: boolean,
  concernNote: string
) {
  return action<{ saved: boolean; gradedCount: number }>({
    action: "grade_essay",
    attemptId,
    questionId,
    score,
    graderNote,
    doctrinalConcern,
    concernNote
  });
}

export async function finalizeDoctrineGrading(attemptId: string) {
  return action<{ status: DoctrineAttemptStatus; resultCode: DoctrineResultCode; finalScore: number; finalPercentage: number }>({
    action: "finalize_grading",
    attemptId
  });
}

export async function resolveDoctrineRedReview(
  attemptId: string,
  outcome: "cleared" | "retake_authorized" | "clarification_required" | "not_aligned",
  notes: string,
  requiredEssayTopics: string[] = []
) {
  return action<{ outcome: string; status: DoctrineAttemptStatus; resultCode: DoctrineResultCode }>({
    action: "resolve_red",
    attemptId,
    outcome,
    notes,
    requiredEssayTopics
  });
}

export async function createOralDoctrineAttempt(applicationId: string) {
  return action<{ attemptId: string; status: DoctrineAttemptStatus; mode: "oral" }>({ action: "create_oral", applicationId });
}

export async function saveOralDoctrineResponse(
  attemptId: string,
  questionId: string,
  selectedOptionKeys: string[],
  essayOptionKey: string | null,
  essayText: string | null
) {
  return action<{ saved: boolean }>({
    action: "save_oral",
    attemptId,
    questionId,
    selectedOptionKeys,
    essayOptionKey,
    essayText
  });
}

export async function submitOralDoctrineAttempt(attemptId: string) {
  return action<{ attemptId: string; status: DoctrineAttemptStatus; objectiveScore: number }>({ action: "submit_oral", attemptId });
}
