import { json, referenceSendingError, referenceRequestMessage, requireUser, sendEmail, siteOrigin } from "./_reference-server.js";

export default async (request, context) => {
  if (request.method !== "POST") return json(405, { error: "POST only" });
  const unavailable = referenceSendingError(context);
  if (unavailable) return json(409, { error: unavailable });
  try {
    const { supabase, user } = await requireUser(request);
    const payload = await request.json();
    const { data, error } = await supabase.rpc("server_replace_reference", {
      p_request_id: payload.requestId,
      p_user_id: user.id,
      p_reference_type: payload.referenceType,
      p_recipient_name: payload.recipientName,
      p_recipient_email: payload.recipientEmail,
      p_recipient_phone: payload.recipientPhone || null,
      p_relationship_capacity: payload.relationshipCapacity || null,
      p_organization_name: payload.organizationName || null
    });
    if (error) throw error;
    const link = `${siteOrigin(request)}/reference/${data.token}`;
    const message = referenceRequestMessage({ applicantName: data.applicantName, recipientName: data.recipientName, referenceType: data.referenceType, url: link });
    try {
      const messageId = await sendEmail({ to: data.recipientEmail, ...message, tags: [{ name: "purpose", value: "ministerial-reference" }], idempotencyKey: `reference-${data.requestId}` });
      await supabase.rpc("server_mark_reference_email_result", { p_request_id: data.requestId, p_provider_message_id: messageId, p_success: true, p_error: null, p_is_reminder: false });
      return json(200, { sent: true });
    } catch (err) {
      const failure = err instanceof Error ? err.message : "Email failed";
      await supabase.rpc("server_mark_reference_email_result", { p_request_id: data.requestId, p_provider_message_id: null, p_success: false, p_error: failure, p_is_reminder: false });
      return json(502, { error: failure });
    }
  } catch (err) {
    if (err instanceof Error && err.message === "AUTH_REQUIRED") return json(401, { error: "Sign in again to continue." });
    return json(400, { error: err instanceof Error ? err.message : "Could not replace reference." });
  }
};

export const config = { path: "/api/reference-replace" };
