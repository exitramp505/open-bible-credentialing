import { requireSupabase } from "./supabase";

export type SitWaiverStatus =
  | "not_started"
  | "draft"
  | "not_applicable"
  | "submitted"
  | "national_pending"
  | "red_not_approved"
  | "national_approved"
  | "national_not_approved";

export type SitScreening = {
  hasSecularIncome?: boolean;
  ministryOtherThanLeadPastor?: boolean;
  attendsAffiliatedOpenBibleChurch?: boolean;
};

export type SitWaiverAnswers = {
  mailingAddress?: string;
  primaryPhone?: string;
  secondaryPhone?: string;
  email?: string;
  affiliatedChurchName?: string;
  affiliatedChurchAddress?: string;
  leadPastorName?: string;
  leadPastorEmail?: string;
  secularOccupation?: string;
  secularHoursWeekly?: string;
  churchStaff?: boolean;
  churchHoursWeekly?: string;
  churchCompensated?: boolean;
  tithesMinistryIncomeToNational?: boolean;
  churchInFullCooperation?: boolean;
  signatureName?: string;
  signedDate?: string;
  feeAcknowledged?: boolean;
};

export type SitWaiverContext = {
  applicationId: string;
  caseId?: string;
  status: SitWaiverStatus;
  qualifies: boolean;
  screening: SitScreening;
  answers: SitWaiverAnswers;
  submittedAt?: string | null;
  redDecision?: "approved" | "not_approved" | null;
  redDecidedAt?: string | null;
  redNote?: string | null;
  nationalDecision?: "approved" | "not_approved" | null;
  nationalDecidedAt?: string | null;
  nationalNote?: string | null;
  applicantName?: string;
  email?: string | null;
  phone?: string | null;
  mailingAddress?: Record<string, unknown>;
};

export function screeningQualifies(screening: SitScreening) {
  return screening.hasSecularIncome === true
    && screening.ministryOtherThanLeadPastor === true
    && screening.attendsAffiliatedOpenBibleChurch === true;
}

export async function getApplicantSitWaiver() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_applicant_sit_waiver_context");
  if (error) throw error;
  return (data || null) as SitWaiverContext | null;
}

export async function saveApplicantSitWaiver(screening: SitScreening, answers: SitWaiverAnswers, submit = false) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("save_applicant_sit_waiver", {
    p_screening: screening,
    p_answers: answers,
    p_submit: submit
  });
  if (error) throw error;
  return data as SitWaiverContext;
}

export async function getStaffSitWaiver(applicationId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_sit_waiver", { p_application_id: applicationId });
  if (error) throw error;
  return data as SitWaiverContext;
}

export async function staffSitWaiverAction(applicationId: string, action: "national_approve" | "national_not_approve", note?: string | null) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("staff_sit_waiver_action", {
    p_application_id: applicationId,
    p_action: action,
    p_note: note || null
  });
  if (error) throw error;
  return data as SitWaiverContext;
}
