import { requireSupabase } from "./supabase";

export type ApplicantBackgroundCheckContext = {
  applicationId: string;
  status: "not_requested" | "requested" | "applicant_reported_complete" | "report_received" | "complete" | "follow_up_required" | "cancelled";
  providerName: string | null;
  instructions: string | null;
  supportText: string | null;
  requestedAt: string | null;
  applicantReportedCompleteAt: string | null;
  reportReceivedAt: string | null;
  completedAt: string | null;
  canReportComplete: boolean;
};

export type StaffBackgroundCheckStatus = {
  applicationId: string;
  status: "not_requested" | "requested" | "applicant_reported_complete" | "under_review" | "complete" | "cancelled";
  complete: boolean;
};

export type BackgroundProvider = {
  enabled: boolean;
  providerName: string;
  adminUrl: string;
  applicantFacingName: string;
  applicantInstructions: string;
  supportText: string;
  requestMethod: "provider_portal" | "email" | "manual" | "api";
  invitationBehavior: "provider_emails_applicant" | "staff_sends_instructions" | "no_applicant_action";
};

export type StaffBackgroundCheckContext = {
  applicationId: string;
  applicantName: string;
  email: string;
  regionId: string;
  regionName: string;
  provider: BackgroundProvider;
  case: null | {
    caseId: string;
    caseNumber: number;
    status: ApplicantBackgroundCheckContext["status"];
    providerSnapshot: Record<string, unknown>;
    externalReferenceId: string | null;
    requestedAt: string | null;
    applicantReportedCompleteAt: string | null;
    reportReceivedAt: string | null;
    completedAt: string | null;
    followUpNote: string | null;
    createdAt: string;
  };
  report: null | {
    reportId: string;
    filename: string;
    mimeType: string;
    byteSize: number | null;
    uploadedAt: string;
  };
  events: Array<{ type: string; at: string; details?: Record<string, unknown> }>;
};

export type BackgroundQueueRow = {
  applicationId: string;
  displayId: string;
  applicantName: string;
  email: string;
  regionName: string | null;
  status: ApplicantBackgroundCheckContext["status"];
  requestedAt: string | null;
  applicantReportedCompleteAt: string | null;
  reportReceivedAt: string | null;
  completedAt: string | null;
};

export type RegionSettings = {
  regionId: string;
  regionCode: string;
  regionName: string;
  displayName: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  backgroundProviderName: string;
  backgroundProviderAdminUrl: string;
  backgroundApplicantFacingName: string;
  backgroundApplicantInstructions: string;
  backgroundSupportText: string;
  backgroundRequestMethod: BackgroundProvider["requestMethod"];
  backgroundInvitationBehavior: BackgroundProvider["invitationBehavior"];
  backgroundEnabled: boolean;
  updatedAt: string;
};

export async function getApplicantBackgroundCheck() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_applicant_background_check_context");
  if (error) throw error;
  return (data || null) as ApplicantBackgroundCheckContext | null;
}

export async function reportApplicantBackgroundCheckComplete() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("applicant_report_background_check_complete");
  if (error) throw error;
  return data as ApplicantBackgroundCheckContext;
}

export async function getStaffBackgroundCheck(applicationId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_background_check", { p_application_id: applicationId });
  if (error) throw error;
  return data as StaffBackgroundCheckContext;
}

export async function getStaffBackgroundCheckStatus(applicationId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_background_check_status", { p_application_id: applicationId });
  if (error) throw error;
  return data as StaffBackgroundCheckStatus;
}

export async function getStaffBackgroundCheckQueue() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_background_check_queue");
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as BackgroundQueueRow[];
}

export async function staffBackgroundCheckAction(input: {
  applicationId: string;
  action: "mark_requested" | "complete" | "follow_up_required" | "cancel_and_replace";
  note?: string | null;
  externalReferenceId?: string | null;
}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("staff_background_check_action", {
    p_application_id: input.applicationId,
    p_action: input.action,
    p_note: input.note || null,
    p_external_reference_id: input.externalReferenceId || null
  });
  if (error) throw error;
  return data as StaffBackgroundCheckContext;
}

export async function getStaffRegionSettings() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_region_settings");
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as RegionSettings[];
}

export async function saveStaffRegionSettings(settings: RegionSettings) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("save_staff_region_settings", {
    p_region_id: settings.regionId,
    p_display_name: settings.displayName,
    p_address: settings.address,
    p_phone: settings.phone,
    p_email: settings.email,
    p_website: settings.website,
    p_background_provider_name: settings.backgroundProviderName,
    p_background_provider_admin_url: settings.backgroundProviderAdminUrl,
    p_background_applicant_facing_name: settings.backgroundApplicantFacingName,
    p_background_applicant_instructions: settings.backgroundApplicantInstructions,
    p_background_support_text: settings.backgroundSupportText,
    p_background_request_method: settings.backgroundRequestMethod,
    p_background_invitation_behavior: settings.backgroundInvitationBehavior,
    p_background_enabled: settings.backgroundEnabled
  });
  if (error) throw error;
  return data;
}

async function bearerToken() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) throw new Error("Your session has expired. Sign in again.");
  return token;
}

export async function uploadBackgroundCheckReport(caseId: string, file: File) {
  if (!file.name.toLowerCase().endsWith(".pdf")) throw new Error("Background check reports must be PDF files.");
  if (file.type && file.type !== "application/pdf") throw new Error("Background check reports must be PDF files.");
  if (file.size > 12 * 1024 * 1024) throw new Error("Background check reports must be 12 MB or smaller.");
  const token = await bearerToken();
  const body = new FormData();
  body.set("caseId", caseId);
  body.set("file", file);
  const response = await fetch("/api/background-report", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || `Upload failed (${response.status})`));
  return payload as { ok: true; status: string };
}

export async function getBackgroundCheckReportUrl(caseId: string) {
  const token = await bearerToken();
  const response = await fetch(`/api/background-report?caseId=${encodeURIComponent(caseId)}`, { headers: { Authorization: `Bearer ${token}` } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || `Could not open report (${response.status})`));
  return String(payload.url || "");
}
