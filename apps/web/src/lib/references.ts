import { requireSupabase } from "./supabase";

export type ReferenceType = "pastor" | "pastor_substitute" | "employer" | "individual" | "denominational_leader" | "denomination";
export type ReferenceRequestStatus = "draft" | "queued" | "sent" | "delivered" | "opened" | "submitted" | "expired" | "replaced" | "cancelled" | "delivery_failed";

export type ApplicantReferenceRequest = {
  id: string;
  slotNumber: number | null;
  isSupplemental: boolean;
  referenceType: ReferenceType;
  recipientName: string;
  recipientEmail: string;
  recipientPhone: string;
  relationshipCapacity: string;
  organizationName: string;
  status: ReferenceRequestStatus;
  sentAt: string | null;
  deliveredAt: string | null;
  openedAt: string | null;
  submittedAt: string | null;
  reminderCount: number;
  lastReminderAt: string | null;
  reminderReservedAt: string | null;
  reminderSending: boolean;
};

export type ApplicantReferenceContext = {
  applicationId: string;
  referenceSetId: string | null;
  pastorAvailable: boolean | null;
  pastorUnavailableExplanation: string;
  denominationRequired: boolean;
  status: "not_started" | "draft" | "in_progress" | "completed" | "cancelled";
  requiredCoreCount: number;
  submittedCoreCount: number;
  denominationSubmitted: boolean;
  requests: ApplicantReferenceRequest[];
};

export type ReferenceContactInput = {
  slotNumber: number | null;
  referenceType: ReferenceType;
  recipientName: string;
  recipientEmail: string;
  recipientPhone?: string;
  relationshipCapacity?: string;
  organizationName?: string;
};

/** In-progress contact details, separate from real/sent reference requests. */
export type ApplicantReferenceDraftContact = Omit<ReferenceContactInput, "referenceType"> & {
  key: string;
  referenceType: ReferenceType | "";
};
export type ApplicantReferenceDraft = {
  pastorAvailable: boolean | null;
  pastorExplanation: string;
  contacts: ApplicantReferenceDraftContact[];
};

export async function getApplicantReferenceDraft(applicationId: string): Promise<ApplicantReferenceDraft | null> {
  const { data, error } = await requireSupabase()
    .from("applicant_reference_drafts")
    .select("pastor_available,pastor_unavailable_explanation,contacts")
    .eq("application_id", applicationId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    pastorAvailable: data.pastor_available === true ? true : data.pastor_available === false ? false : null,
    pastorExplanation: String(data.pastor_unavailable_explanation || ""),
    contacts: Array.isArray(data.contacts) ? data.contacts as ApplicantReferenceDraftContact[] : []
  };
}

export async function saveApplicantReferenceDraft(applicationId: string, draft: ApplicantReferenceDraft): Promise<void> {
  const { error } = await requireSupabase().from("applicant_reference_drafts").upsert({
    application_id: applicationId,
    pastor_available: draft.pastorAvailable,
    pastor_unavailable_explanation: draft.pastorExplanation,
    contacts: draft.contacts,
    updated_at: new Date().toISOString()
  }, { onConflict: "application_id" });
  if (error) throw error;
}

export type LiveStaffContext = {
  userId: string;
  email: string;
  roles: Array<{ role: string; regionId: string | null; districtId: string | null }>;
  mustSetPassword: boolean;
  canManageAccounts: boolean;
};

export type StaffReferenceReview = {
  requestId: string;
  disposition: "follow_up_required" | "reviewed_no_follow_up";
  note: string;
  recordedAt: string;
  recordedBy: string;
};

export type StaffReferenceRow = {
  requestId: string;
  applicationId: string;
  displayId: string;
  applicantName: string;
  referenceType: ReferenceType;
  recipientName: string;
  recipientEmail: string;
  status: ReferenceRequestStatus;
  sentAt: string | null;
  submittedAt: string | null;
  answers: Record<string, unknown> | null;
  flags: Record<string, unknown> | null;
  review: StaffReferenceReview | null;
};

async function authHeaders() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error("Sign in again to continue.");
  return { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` };
}

async function api(path: string, body: unknown) {
  const response = await fetch(path, { method: "POST", headers: await authHeaders(), body: JSON.stringify(body) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || payload.reason || `Request failed (${response.status})`));
  return payload;
}

export async function getApplicantReferenceContext() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_applicant_reference_context");
  if (error) throw error;
  return (data || null) as ApplicantReferenceContext | null;
}

export async function saveApplicantReferenceContacts(
  applicationId: string,
  pastorAvailable: boolean,
  pastorUnavailableExplanation: string,
  contacts: ReferenceContactInput[]
) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("save_applicant_reference_contacts", {
    p_application_id: applicationId,
    p_pastor_available: pastorAvailable,
    p_pastor_unavailable_explanation: pastorUnavailableExplanation,
    p_contacts: contacts
  });
  if (error) throw error;
  return data as ApplicantReferenceContext;
}

export type ApplicantReferenceSendResult = {
  sent: number;
  total: number;
  results: Array<{ requestId: string; sent: boolean; error?: string }>;
};

export async function sendApplicantReferenceRequests(applicationId: string): Promise<ApplicantReferenceSendResult> {
  return api("/api/reference-send", { applicationId }) as Promise<ApplicantReferenceSendResult>;
}

export type ApplicantReferenceReminderHistoryEntry = {
  requestId: string;
  sentAt: string;
};

export async function getApplicantReferenceReminderHistory(): Promise<ApplicantReferenceReminderHistoryEntry[]> {
  const {data,error} = await requireSupabase().rpc("current_applicant_reference_reminder_history");
  if (error) throw error;
  return Array.isArray(data) ? data as ApplicantReferenceReminderHistoryEntry[] : [];
}

export async function sendApplicantReferenceReminder(requestId: string): Promise<{
  sent: boolean;
  requestId: string;
  recipientName: string;
  nextReminderAfterHours: number;
}> {
  return api("/api/reference-remind", { requestId });
}

export async function replaceApplicantReference(
  requestId: string,
  replacement: Omit<ReferenceContactInput, "slotNumber">
) {
  return api("/api/reference-replace", { requestId, ...replacement });
}

export async function getLiveStaffContext() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_context");
  if (error) throw error;
  return (data || null) as LiveStaffContext | null;
}

async function staffReferenceRows(queueRpc:"current_staff_reference_queue"|"current_staff_applicant_references",applicationId?:string):Promise<StaffReferenceRow[]> {
  const client=requireSupabase();
  const [queue,reviews]=await Promise.all([
    queueRpc==="current_staff_applicant_references"
      ?client.rpc(queueRpc,{p_application_id:applicationId})
      :client.rpc(queueRpc),
    client.rpc("current_staff_reference_attention_reviews",{p_application_id:applicationId||null})
  ]);
  if(queue.error)throw queue.error;
  if(reviews.error)throw reviews.error;
  const byRequest=new Map<string,StaffReferenceReview>(
    (Array.isArray(reviews.data)?reviews.data:[]).map((review:StaffReferenceReview)=>[review.requestId,review])
  );
  return (Array.isArray(queue.data)?queue.data:[]).map((row:StaffReferenceRow)=>({
    ...row,
    review:byRequest.get(row.requestId)||null
  }));
}

export async function getStaffReferenceQueue() {
  return staffReferenceRows("current_staff_reference_queue");
}

/** Scoped in SQL to this applicant and the existing reference staff visibility. */
export async function getStaffApplicantReferences(applicationId: string) {
  return staffReferenceRows("current_staff_applicant_references",applicationId);
}

export async function recordStaffReferenceAttentionReview(
  requestId:string,
  disposition:StaffReferenceReview["disposition"],
  note:string
):Promise<StaffReferenceReview> {
  const {data,error}=await requireSupabase().rpc("record_staff_reference_attention_review",{
    p_request_id:requestId,
    p_disposition:disposition,
    p_note:note
  });
  if(error)throw error;
  return data as StaffReferenceReview;
}

export async function getPublicReferenceContext(token: string) {
  const response = await fetch(`/api/reference-public?token=${encodeURIComponent(token)}`);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || "This reference link is unavailable."));
  return payload as { requestId: string; applicantName: string; recipientName: string; referenceType: ReferenceType; templateKey: string; expiresAt: string };
}

export async function submitPublicReference(token: string, answers: Record<string, unknown>, flags: Record<string, unknown>) {
  const response = await fetch("/api/reference-submit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, answers, flags })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || "Could not submit this reference."));
  return payload as { submitted: boolean };
}
