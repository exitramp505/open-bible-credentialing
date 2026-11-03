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

/** Archive preserves the full application and can later be restored.
 * Both actions are authorized by the application's region on the server. */
export async function setStaffApplicantArchive(applicationId:string,archive:boolean,note?:string){
  const {data,error}=await requireSupabase().rpc("staff_set_applicant_archive",{
    p_application_id:applicationId,
    p_archive:archive,
    p_note:note?.trim()||null
  });
  if(error)throw error;
  return data as {workflowState:string;unchanged?:boolean};
}

/** Pause or resume an applicant's workflow without clearing their record.
 * Authorized credentialing staff only; role and prior stage are checked in SQL. */
export async function setStaffApplicantHold(applicationId:string,hold:boolean,note?:string){
  const {data,error}=await requireSupabase().rpc("staff_set_applicant_hold",{
    p_application_id:applicationId,
    p_hold:hold,
    p_note:note?.trim()||null
  });
  if(error)throw error;
  return data as {workflowState:string;unchanged?:boolean};
}

/** Permanent removal is production-only and deletes private uploaded files
 * before the guarded server-side database deletion. The person's shared
 * authentication account is deliberately not deleted. */
export async function deleteArchivedStaffApplicant(applicationId:string,confirmName:string){
  const client=requireSupabase();
  const {data:sessionData,error:sessionError}=await client.auth.getSession();
  const token=sessionData.session?.access_token;
  if(sessionError||!token)throw new Error("Sign in again to delete an applicant file.");
  const response=await fetch("/api/staff-delete-applicant",{
    method:"POST",
    headers:{
      "Content-Type":"application/json",
      Authorization:`Bearer ${token}`
    },
    body:JSON.stringify({applicationId,confirmName})
  });
  const body=await response.json().catch(()=>({}));
  if(!response.ok||!body.deleted){
    throw new Error(String(body.error||"The archived applicant file could not be deleted."));
  }
  return true;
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

export async function checkLiveInviteDelivery(): Promise<{ ready: boolean; reason: string }> {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.access_token) throw new Error("Sign in again to send invitations.");
  const response = await fetch("/api/send-invite", {
    method: "GET",
    headers: { Authorization: `Bearer ${data.session.access_token}` }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || "Could not check email delivery."));
  return { ready: Boolean(payload.ready), reason: String(payload.reason || "") };
}

export async function sendLiveApplicantInvite(input: { applicationId: string; token: string }) {
  const inviteUrl = inviteUrlForToken(input.token);
  try {
    const client = requireSupabase();
    const { data, error } = await client.auth.getSession();
    if (error || !data.session?.access_token) {
      return { sent: false, reason: "Sign in again to send invitations.", inviteUrl };
    }
    const response = await fetch("/api/send-invite", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${data.session.access_token}`
      },
      body: JSON.stringify({ applicationId: input.applicationId, token: input.token })
    });
    const payload = await response.json().catch(() => ({}));
    return {
      sent: Boolean(response.ok && payload.sent),
      reason: String(payload.error || payload.reason || (!response.ok ? `HTTP ${response.status}` : "")),
      inviteUrl
    };
  } catch {
    return { sent: false, reason: "Email service is unavailable. Copy the invitation link and contact your administrator.", inviteUrl };
  }
}
