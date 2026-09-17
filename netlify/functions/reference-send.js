import { json, referenceEmailReady, referenceRequestMessage, requireUser, sendEmail, siteOrigin } from "./_reference-server.js";

export default async (request) => {
  if (request.method !== "POST") return json(405, { error: "POST only" });
  if (!referenceEmailReady()) return json(409, { error: "Reference email delivery is not enabled yet. Your contacts can be saved, but requests cannot be sent until email setup is complete." });
  try {
    const { supabase, user } = await requireUser(request);
    const { applicationId } = await request.json();
    if (!applicationId) return json(400, { error: "applicationId is required." });
    const { data, error } = await supabase.rpc("server_prepare_reference_send", { p_application_id: applicationId, p_user_id: user.id });
    if (error) throw error;
    const origin = siteOrigin(request);
    const results = [];
    for (const item of data.items || []) {
      let messageId = "";
      let failure = "";
      try {
        const link = `${origin}/reference/${item.token}`;
        const message = referenceRequestMessage({ applicantName: data.applicantName, recipientName: item.recipientName, referenceType: item.referenceType, url: link });
        messageId = await sendEmail({ to: item.recipientEmail, ...message, tags: [{ name: "purpose", value: "ministerial-reference" }], idempotencyKey: `reference-${item.requestId}` });
        await supabase.rpc("server_mark_reference_email_result", { p_request_id: item.requestId, p_provider_message_id: messageId, p_success: true, p_error: null, p_is_reminder: false });
      } catch (err) {
        failure = err instanceof Error ? err.message : "Email failed";
        await supabase.rpc("server_mark_reference_email_result", { p_request_id: item.requestId, p_provider_message_id: messageId || null, p_success: false, p_error: failure, p_is_reminder: false });
      }
      results.push({ requestId: item.requestId, sent: !failure, error: failure || undefined });
    }
    return json(results.every((row) => row.sent) ? 200 : 207, { sent: results.filter((row) => row.sent).length, total: results.length, results });
  } catch (err) {
    if (err instanceof Error && err.message === "AUTH_REQUIRED") return json(401, { error: "Sign in again to continue." });
    return json(400, { error: err instanceof Error ? err.message : "Could not send reference requests." });
  }
};

export const config = { path: "/api/reference-send" };
