import { requireSupabase } from "./supabase";
import type { CommitteeMember, CommitteeSummary } from "./interviewCommittees";

export type InterviewSessionStatus =
  | "draft"
  | "scheduled"
  | "in_progress"
  | "discussion_complete"
  | "cancelled";

export type InterviewMode = "zoom" | "in_person" | "hybrid" | "other";

export type ApplicantInterviewPrep = {
  dressExplained: boolean;
  durationExplained: boolean;
  participantsExplained: boolean;
  spouseInvited: boolean;
  expectationsExplained: boolean;
  nextStepsExplained: boolean;
  questionsEncouraged: boolean;
  prayedWithApplicant: boolean;
};

export type InterviewWorkspaceChecklist = {
  trainingReviewed: boolean;
  packetReviewed: boolean;
  questionsAssigned: boolean;
  openBibleEventsCovered: boolean;
  ministerialTithingSitCovered: boolean;
  mvpGivingCovered: boolean;
  churchFivePercentCovered: boolean;
  applicantQuestionsInvited: boolean;
  closedInPrayer: boolean;
  committeeDeliberationCompleted: boolean;
};

export type InterviewSession = {
  sessionId: string;
  status: InterviewSessionStatus;
  scheduledAt: string | null;
  prepStartsAt: string | null;
  timezone: string;
  durationMinutes: number;
  prepMinutes: number;
  mode: InterviewMode;
  meetingUrl: string | null;
  meetingId: string | null;
  passcode: string | null;
  location: string | null;
  waitingRoom: boolean;
  joinInstructions: string | null;
  applicantPrep: ApplicantInterviewPrep | null;
  workspaceChecklist: InterviewWorkspaceChecklist;
  startedAt: string | null;
  discussionCompletedAt: string | null;
  reportPending: boolean;
};

export type InterviewQuestion = {
  questionKey: string;
  categoryKey: string;
  categoryLabel: string;
  audience: "applicant" | "spouse";
  categoryOrder: number;
  questionOrder: number;
  prompt: string;
};

export type InterviewQuestionAssignment = {
  assignmentId?: string;
  questionKey: string | null;
  customPrompt: string | null;
  prompt: string;
  categoryKey: string;
  categoryLabel: string;
  audience: "applicant" | "spouse";
  assignedMemberId: string | null;
  assignedMemberName: string | null;
  sortOrder: number;
};

export type InterviewQuestionAssignmentInput = {
  questionKey?: string | null;
  customPrompt?: string | null;
  assignedMemberId?: string | null;
};

export type InterviewCategoryCoverage = {
  categoryKey: string;
  categoryLabel: string;
  selectedCount: number;
};

export type InterviewWorkspaceGuidance = {
  resourceKitUrl: string;
  preInterview: string[];
  duringInterview: string[];
  afterInterview: string[];
  applicantPrep: string[];
};

export type InterviewReadinessItem = {
  key: string;
  label: string;
  complete: boolean;
  blocking?: boolean;
};

export type InterviewWorkspace = {
  session: InterviewSession | null;
  questionBank: InterviewQuestion[];
  assignments: InterviewQuestionAssignment[];
  categoryCoverage: InterviewCategoryCoverage[];
  guidance: InterviewWorkspaceGuidance;
  readiness: InterviewReadinessItem[];
  canStart: boolean;
  officialReportAvailable: boolean;
};

export type StaffInterviewWorkspaceContext = {
  canManage: boolean;
  canUpdateApplicantPrep: boolean;
  committee: Pick<CommitteeSummary, "committeeId" | "status" | "readyAt"> | null;
  members: CommitteeMember[];
  workspace: InterviewWorkspace | null;
};

export type InterviewScheduleInput = {
  scheduledAt: string | null;
  timezone: string;
  durationMinutes: number;
  prepMinutes: number;
  mode: InterviewMode;
  meetingUrl?: string | null;
  meetingId?: string | null;
  passcode?: string | null;
  location?: string | null;
  waitingRoom: boolean;
  joinInstructions?: string | null;
};

export async function getStaffInterviewWorkspace(applicationId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_interview_workspace", {
    p_application_id: applicationId
  });
  if (error) throw error;
  return data as StaffInterviewWorkspaceContext;
}

export async function saveStaffInterviewSchedule(applicationId: string, payload: InterviewScheduleInput) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("save_staff_interview_schedule", {
    p_application_id: applicationId,
    p_payload: payload
  });
  if (error) throw error;
  return data as InterviewWorkspace;
}

export async function saveStaffInterviewApplicantPrep(applicationId: string, payload: Partial<ApplicantInterviewPrep>) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("save_staff_interview_applicant_prep", {
    p_application_id: applicationId,
    p_payload: payload
  });
  if (error) throw error;
  return data as InterviewWorkspace;
}

export async function saveStaffInterviewQuestionPlan(applicationId: string, assignments: InterviewQuestionAssignmentInput[]) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("save_staff_interview_question_plan", {
    p_application_id: applicationId,
    p_assignments: assignments
  });
  if (error) throw error;
  return data as InterviewWorkspace;
}

export async function updateStaffInterviewChecklist(applicationId: string, key: keyof InterviewWorkspaceChecklist, value: boolean) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("update_staff_interview_checklist", {
    p_application_id: applicationId,
    p_key: key,
    p_value: value
  });
  if (error) throw error;
  return data as InterviewWorkspace;
}

export async function startStaffInterview(applicationId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("start_staff_interview", {
    p_application_id: applicationId
  });
  if (error) throw error;
  return data as InterviewWorkspace;
}

export async function completeStaffInterviewDiscussion(applicationId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("complete_staff_interview_discussion", {
    p_application_id: applicationId
  });
  if (error) throw error;
  return data as InterviewWorkspace;
}

async function portalRequest<T>(body: Record<string, unknown>) {
  const response = await fetch("/api/interview-committee", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(data.error || "Could not update the interview workspace."));
  return data as T;
}

export async function savePortalInterviewSchedule(token: string, payload: InterviewScheduleInput) {
  return portalRequest<InterviewWorkspace>({ action: "saveSchedule", token, payload });
}

export async function savePortalInterviewQuestionPlan(token: string, assignments: InterviewQuestionAssignmentInput[]) {
  return portalRequest<InterviewWorkspace>({ action: "saveQuestionPlan", token, assignments });
}

export async function updatePortalInterviewChecklist(token: string, key: keyof InterviewWorkspaceChecklist, value: boolean) {
  return portalRequest<InterviewWorkspace>({ action: "updateChecklist", token, key, value });
}

export async function startPortalInterview(token: string) {
  return portalRequest<InterviewWorkspace>({ action: "startInterview", token });
}

export async function completePortalInterviewDiscussion(token: string) {
  return portalRequest<InterviewWorkspace>({ action: "completeDiscussion", token });
}
