import { json, referenceSendingError, referenceRequestMessage, requireUser, sendEmail, siteOrigin } from "./_reference-server.js";

export default async (request, context) => {
  if (request.method !== "POST") return json(405, { error: "POST only" });
  const unavailable = referenceSendingError(context);
  if (unavailable) return json(409, { error: unavailable });

  try {
    const { supabase, user } = await requireUser(request);
    const { requestId } = await request.json();
    if (!requestId) return json(400, { error: "Choose a reference to remind." });

    // Locked in Postgres: another click, browser tab, or automated job cannot
    // reserve this reference again until 48 hours have passed.
    const { data, error } = await supabase.rpc("server_prepare_reference_reminder", {
      p_request_id: requestId, p_user_id: user.id
    });
    if (error) {
      const reason = String(error.message || "");
      const cooldown = /another reminder can be sent after|already being processed/i.test(reason);
      return json(cooldown ? 429 : 400, { error: reason || "Could not prepare your reminder.", cooldown });
    }

    const link = `${siteOrigin(request)}/reference/${data.token}`;
    const message = referenceRequestMessage({
      applicantName: data.applicantName,
      recipientName: data.recipientName,
      referenceType: data.referenceType,
      url: link,
      reminder: true
    });
    let messageId;
    try {
      messageId = await sendEmail({
        to: data.recipientEmail,
        ...message,
        tags: [{ name: "purpose", value: "reference-reminder" }],
        // A stable per-claim key makes provider-level retries idempotent too.
        idempotencyKey: `reference-reminder-${data.claimId}`
      });
    } catch (err) {
      const failure = err instanceof Error ? err.message : "Email delivery could not be confirmed.";
      const { error: logError } = await supabase.rpc("server_mark_reference_email_result", {
        p_request_id: data.requestId,
        p_provider_message_id: null,
        p_success: false,
        p_error: failure,
        p_is_reminder: true
      });
      if (logError) {
        return json(503, { error: "The reminder result could not be recorded. Please contact the regional credentialing office; do not try repeatedly." });
      }
      // Reservation deliberately remains for 48h on an uncertain failure.
      return json(502, { error: "The reminder email was not confirmed. To avoid duplicate emails, another attempt is paused for 48 hours. Contact your credentialing office if needed." });
    }

    const { error: logError } = await supabase.rpc("server_mark_reference_email_result", {
      p_request_id: data.requestId,
      p_provider_message_id: messageId,
      p_success: true,
      p_error: null,
      p_is_reminder: true
    });
    if (logError) {
      // Resend accepted the email; never pretend it was safe to try again.
      return json(503, { error: "The email provider accepted this reminder, but its history could not be updated. Please contact your credentialing office; do not resend." });
    }
    return json(200, {
      sent: true,
      requestId: data.requestId,
      recipientName: data.recipientName,
      nextReminderAfterHours: 48
    });
  } catch (err) {
    if (err instanceof Error && err.message === "AUTH_REQUIRED") return json(401, { error: "Sign in again to continue." });
    return json(400, { error: err instanceof Error ? err.message : "Could not send reminder." });
  }
};

export const config = { path: "/api/reference-remind" };
