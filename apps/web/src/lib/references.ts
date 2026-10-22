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

export type LiveStaffContext = {
  userId: string;
  email: string;
  roles: Array<{ role: string; regionId: string | null; districtId: string | null }>;
  mustSetPassword: boolean;
  canManageAccounts: boolean;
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

export async function sendApplicantReferenceRequests(applicationId: string) {
  return api("/api/reference-send", { applicationId });
}

export async function sendApplicantReferenceReminder(requestId: string) {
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

export async function getStaffReferenceQueue() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_reference_queue");
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as StaffReferenceRow[];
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
