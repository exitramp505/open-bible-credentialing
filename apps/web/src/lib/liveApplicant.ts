import { requireSupabase } from "./supabase";

export type DivorceRemarriageApplicantStatus = {
  caseId: string;
  subjectType: "applicant" | "spouse";
  status: string;
};

export type LiveApplicantContext = {
  applicationId: string;
  personId: string;
  displayId: string;
  workflowState: string;
  regionCode: string | null;
  districtName: string | null;
  name: string;
  email: string;
  gettingAcquaintedAnswers: Record<string, unknown>;
  applicationFormStatus: string | null;
  applicationFormAnswers: Record<string, unknown>;
  applicationFormSavedAt: string | null;
  applicationFormSubmittedAt: string | null;
  divorceRemarriage: DivorceRemarriageApplicantStatus[];
};

export type ApplicantUploadKind = "photo" | "resume" | "transcripts" | "immigration" | "uniquely_you";

export type ApplicantUpload = {
  name: string;
  kind: ApplicantUploadKind | "other";
  createdAt: string | null;
  updatedAt: string | null;
};

function asContext(value: unknown): LiveApplicantContext | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (!row.applicationId || !row.personId) return null;
  return {
    ...(row as unknown as LiveApplicantContext),
    divorceRemarriage: Array.isArray(row.divorceRemarriage)
      ? (row.divorceRemarriage as DivorceRemarriageApplicantStatus[])
      : []
  };
}

export async function getLiveApplicantContext() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_applicant_context");
  if (error) throw error;
  return asContext(data);
}

export async function getLiveAuthSession() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return data.session;
}

export async function signInLiveApplicant(email: string, password: string) {
  const client = requireSupabase();
  const { error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password
  });
  if (error) throw error;

  const context = await getLiveApplicantContext();
  if (!context) {
    await client.auth.signOut();
    throw new Error("This account is not attached to an active credentialing file.");
  }
  return context;
}

export async function signUpFromInvite(email: string, password: string, token: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const response = await fetch("/api/applicant-invite-signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: normalizedEmail, password, token })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || "Could not create the credentialing account."));

  const client = requireSupabase();
  const { error } = await client.auth.signInWithPassword({
    email: normalizedEmail,
    password
  });
  if (error) throw error;

  const context = await claimLiveInvite(token);
  return { confirmationRequired: false as const, context };
}

export async function signInAndClaimLiveInvite(email: string, password: string, token: string) {
  const client = requireSupabase();
  const { error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password
  });
  if (error) throw error;
  return claimLiveInvite(token);
}

export async function claimLiveInvite(token: string) {
  const client = requireSupabase();
  const { data: authData, error: authError } = await client.auth.getSession();
  if (authError) throw authError;
  if (!authData.session) return null;

  const { error } = await client.rpc("claim_application_invite", { p_token: token });
  if (error) {
    const existing = await getLiveApplicantContext();
    if (existing) return existing;
    throw error;
  }
  return getLiveApplicantContext();
}

export async function signOutLiveApplicant() {
  const client = requireSupabase();
  const { error } = await client.auth.signOut();
  if (error) throw error;
}

export async function autosaveLiveApplication(
  applicationId: string,
  answers: Record<string, unknown>
) {
  const client = requireSupabase();
  const { error } = await client.rpc("autosave_applicant_form", {
    p_application_id: applicationId,
    p_form_key: "ministerial_credentials_application",
    p_answers: answers
  });
  if (error) throw error;
  return new Date().toISOString();
}

export async function submitLiveApplication(
  applicationId: string,
  answers: Record<string, unknown>
) {
  const client = requireSupabase();
  const { error } = await client.rpc("submit_applicant_form", {
    p_application_id: applicationId,
    p_form_key: "ministerial_credentials_application",
    p_answers: answers
  });
  if (error) throw error;
  return getLiveApplicantContext();
}

function uploadKind(name: string): ApplicantUpload["kind"] {
  const prefix = name.split("__", 1)[0];
  if (prefix === "photo" || prefix === "resume" || prefix === "transcripts" || prefix === "immigration" || prefix === "uniquely_you") {
    return prefix;
  }
  return "other";
}

function safeFilename(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(-140) || "upload";
}

async function uploadRoot(context: LiveApplicantContext) {
  const client = requireSupabase();
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Sign in again before uploading documents.");
  return `${data.user.id}/${context.personId}/${context.applicationId}`;
}

export async function listLiveUploads(context: LiveApplicantContext) {
  const client = requireSupabase();
  const root = await uploadRoot(context);
  const { data, error } = await client.storage
    .from("credentialing-uploads")
    .list(root, { limit: 100, sortBy: { column: "created_at", order: "asc" } });
  if (error) throw error;
  return (data || []).map(
    (row): ApplicantUpload => ({
      name: row.name,
      kind: uploadKind(row.name),
      createdAt: row.created_at || null,
      updatedAt: row.updated_at || null
    })
  );
}

export async function uploadLiveDocument(
  context: LiveApplicantContext,
  kind: ApplicantUploadKind,
  file: File
) {
  const client = requireSupabase();
  const root = await uploadRoot(context);
  // A stable private path lets the applicant replace the profiler PDF without
  // creating duplicate reports that staff must reconcile.
  if (kind === "uniquely_you" && !/\.pdf$/i.test(file.name)) throw new Error("Please upload the full report as a PDF.");
  const name = kind === "uniquely_you" ? "uniquely_you__full-report.pdf" : `${kind}__${safeFilename(file.name)}`;
  const { error } = await client.storage
    .from("credentialing-uploads")
    .upload(`${root}/${name}`, file, { upsert: true, cacheControl: "3600" });
  if (error) throw error;
  return listLiveUploads(context);
}

export async function deleteLiveDocument(context: LiveApplicantContext, name: string) {
  const client = requireSupabase();
  const root = await uploadRoot(context);
  const { error } = await client.storage.from("credentialing-uploads").remove([`${root}/${name}`]);
  if (error) throw error;
  return listLiveUploads(context);
}
