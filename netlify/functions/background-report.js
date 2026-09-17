import { adminClient, json, requireUser } from "./_reference-server.js";

const BUCKET = "credentialing-restricted";
const MAX_BYTES = 12 * 1024 * 1024;

function safeName(name) {
  return String(name || "background-check.pdf")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120) || "background-check.pdf";
}

async function caseContext(supabase, caseId, actorUserId) {
  const { data, error } = await supabase.rpc("server_background_check_case_context", {
    p_case_id: caseId,
    p_actor_user_id: actorUserId
  });
  if (error) throw error;
  return data;
}

export default async (request) => {
  try {
    const { supabase, user } = await requireUser(request);
    const url = new URL(request.url);

    if (request.method === "GET") {
      const caseId = url.searchParams.get("caseId") || "";
      if (!caseId) return json(400, { error: "Background check case is required." });
      await caseContext(supabase, caseId, user.id);
      const { data: report, error: reportError } = await supabase.rpc("server_background_check_report_path", {
        p_case_id: caseId,
        p_actor_user_id: user.id
      });
      if (reportError) throw reportError;
      if (!report?.storagePath) return json(404, { error: "No background check report has been uploaded." });
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(report.storagePath, 300, { download: report.filename || true });
      if (error || !data?.signedUrl) throw error || new Error("Could not create a secure report link.");
      return json(200, { url: data.signedUrl, expiresIn: 300 });
    }

    if (request.method !== "POST") return json(405, { error: "Method not allowed." });

    const form = await request.formData();
    const caseId = String(form.get("caseId") || "");
    const file = form.get("file");
    if (!caseId) return json(400, { error: "Background check case is required." });
    if (!(file instanceof File)) return json(400, { error: "Choose a PDF background check report." });
    if (file.size <= 0) return json(400, { error: "The selected report is empty." });
    if (file.size > MAX_BYTES) return json(413, { error: "Background check reports must be 12 MB or smaller." });
    if (!file.name.toLowerCase().endsWith(".pdf")) return json(400, { error: "Background check reports must be PDF files." });
    if (file.type && file.type !== "application/pdf") return json(400, { error: "Background check reports must be PDF files." });

    const bytes = await file.arrayBuffer();
    const prefix = new TextDecoder("ascii").decode(new Uint8Array(bytes, 0, Math.min(5, bytes.byteLength)));
    if (prefix !== "%PDF-") return json(400, { error: "The selected file is not a valid PDF report." });

    const context = await caseContext(supabase, caseId, user.id);
    const filename = safeName(file.name);
    const storagePath = `background/${context.applicationId}/${caseId}/${crypto.randomUUID()}-${filename}`;
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, bytes, {
      contentType: "application/pdf",
      cacheControl: "0",
      upsert: false
    });
    if (uploadError) throw uploadError;

    const { error: registerError } = await supabase.rpc("server_register_background_check_report", {
      p_case_id: caseId,
      p_storage_path: storagePath,
      p_filename: filename,
      p_mime_type: "application/pdf",
      p_byte_size: file.size,
      p_actor_user_id: user.id
    });
    if (registerError) {
      await supabase.storage.from(BUCKET).remove([storagePath]).catch(() => undefined);
      throw registerError;
    }

    return json(200, { ok: true, status: "report_received" });
  } catch (error) {
    if (String(error?.message || error) === "AUTH_REQUIRED") return json(401, { error: "Sign in is required." });
    console.error("background-report", error);
    return json(400, { error: String(error?.message || "Could not process the background check report.") });
  }
};
