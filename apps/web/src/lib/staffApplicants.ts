import { requireSupabase } from "./supabase";

export type LiveStaffApplicantRow = {
  applicationId: string;
  displayId: string;
  applicantName: string;
  email: string;
  workflowState: string;
  credentialTypeCode: string | null;
  credentialTypeName: string | null;
  regionId: string | null;
  regionCode: string | null;
  regionName: string | null;
  districtId: string | null;
  districtCode: string | null;
  districtName: string | null;
  pathwayVersionId: string | null;
  pathwayVersionLabel: string | null;
  submittedAt: string | null;
  updatedAt: string;
  needsDistrict: boolean;
  hasOpenException: boolean;
  referencesStatus: string | null;
  doctrineStatus: string | null;
  backgroundStatus: string | null;
  sitWaiverStatus: string | null;
  packetStatus: string | null;
  committeeStatus: string | null;
  interviewStatus: string | null;
  drOpenCount: number;
  noteCount: number;
};

export type StaffOption = { id: string; code: string; name: string };

export type LiveStaffApplicant = {
  applicationId: string;
  displayId: string;
  applicantName: string;
  email: string;
  phone: string;
  workflowState: string;
  priorWorkflowState: string | null;
  submittedAt: string | null;
  updatedAt: string;
  credentialTypeId: string | null;
  credentialTypeCode: string | null;
  credentialTypeName: string | null;
  regionId: string | null;
  regionCode: string | null;
  regionName: string | null;
  districtId: string | null;
  districtCode: string | null;
  districtName: string | null;
  pathwayVersionId: string | null;
  pathwayVersionLabel: string | null;
  gettingAcquaintedAnswers: Record<string, unknown>;
  hasOpenException: boolean;
  exceptionKinds: Array<{ kind: string; status: string; triggerSource: string }>;
  districtOptions: StaffOption[];
  credentialTypeOptions: StaffOption[];
  referencesStatus: string | null;
  doctrineStatus: string | null;
  history: Array<{ action: string; at: string; details?: Record<string, unknown> }>;
};

export type IntakeTransitionResult = {
  applicationId: string;
  workflowState: string;
  inviteToken: string | null;
  inviteEmail: string | null;
  inviteExpiresAt?: string | null;
};

export async function getStaffApplicantQueue() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_applicant_queue");
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as LiveStaffApplicantRow[];
}

export async function getStaffApplicant(applicationId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_applicant", { p_application_id: applicationId });
  if (error) throw error;
  return (data || null) as LiveStaffApplicant | null;
}

export async function transitionStaffIntake(input: {
  applicationId: string;
  action: string;
  districtId?: string | null;
  credentialTypeCode?: string | null;
  note?: string | null;
}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("staff_transition_intake", {
    p_application_id: input.applicationId,
    p_action: input.action,
    p_district_id: input.districtId || null,
    p_credential_type_code: input.credentialTypeCode || null,
    p_note: input.note || null
  });
  if (error) throw error;
  return data as IntakeTransitionResult;
}

export async function resendStaffInvite(applicationId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("staff_resend_application_invite", { p_application_id: applicationId });
  if (error) throw error;
  return data as { applicationId: string; inviteToken: string; inviteEmail: string; expiresAt: string };
}

export function inviteUrlForToken(token: string) {
  return `${window.location.origin}/invite/${token}`;
}

export async function sendLiveApplicantInvite(input: {
  email: string;
  applicantName: string;
  token: string;
  regionName?: string | null;
}) {
  const inviteUrl = inviteUrlForToken(input.token);
  const firstName = input.applicantName.trim().split(/\s+/)[0] || "there";
  const regionName = input.regionName || "Open Bible Churches";
  const subject = "Your Open Bible credentialing pathway is ready";
  const text = [
    `Hi ${firstName},`,
    "",
    `${regionName} has approved your Getting Acquainted step and opened your credentialing pathway.`,
    "",
    "Use the secure link below to create your credentialing account and continue:",
    inviteUrl,
    "",
    "If you did not expect this invitation, contact your regional credentialing office."
  ].join("\n");

  try {
    const response = await fetch("/api/send-invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: input.email,
        fromName: regionName,
        subject,
        text
      })
    });
    const payload = await response.json().catch(() => ({}));
    return {
      sent: Boolean(response.ok && payload.sent),
      reason: String(payload.reason || (!response.ok ? `HTTP ${response.status}` : "")),
      inviteUrl
    };
  } catch {
    return { sent: false, reason: "Email service is unavailable. Copy the invitation link instead.", inviteUrl };
  }
}
