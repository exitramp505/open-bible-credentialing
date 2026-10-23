import { adminClient, referenceEmailReady, referenceRequestMessage, sendEmail } from "./_reference-server.js";

export default async () => {
  // Automatic reminder batches remain opt-in; enabling applicant-initiated
  // reference emails must not unexpectedly trigger past-due reminder batches.
  if (!referenceEmailReady() || Netlify.env.get("REFERENCE_AUTO_REMINDERS") !== "live") {
    return new Response("Automatic reference reminders not enabled", { status: 200 });
  }
  const supabase = adminClient();
  const { data, error } = await supabase.rpc("server_due_reference_reminders", { p_limit: 50 });
  if (error) return new Response(error.message, { status: 500 });
  const origin = (Netlify.env.get("SITE_URL") || Netlify.env.get("URL") || "https://open-bible-credentialing.netlify.app").replace(/\/$/, "");
  let sent = 0;
  for (const item of data || []) {
    try {
      const message = referenceRequestMessage({ applicantName: item.applicantName, recipientName: item.recipientName, referenceType: item.referenceType, url: `${origin}/reference/${item.token}`, reminder: true });
      const messageId = await sendEmail({ to: item.recipientEmail, ...message, tags: [{ name: "purpose", value: "reference-reminder" }], idempotencyKey: `reference-reminder-${item.claimId}` });
      const { error: logError } = await supabase.rpc("server_mark_reference_email_result", {
        p_request_id: item.requestId, p_provider_message_id: messageId,
        p_success: true, p_error: null, p_is_reminder: true
      });
      if (logError) throw new Error("Could not finalize reminder delivery");
      sent += 1;
    } catch (err) {
      // Do not mark a provider-accepted reminder as failed if only its
      // database finalization failed; keep the reservation as a safety lock.
      if (!(err instanceof Error && err.message === "Could not finalize reminder delivery")) {
        await supabase.rpc("server_mark_reference_email_result", {
          p_request_id: item.requestId, p_provider_message_id: null,
          p_success: false, p_error: err instanceof Error ? err.message : "Email failed",
          p_is_reminder: true
        });
      }
    }
  }
  return new Response(`Processed ${data?.length || 0}; sent ${sent}`, { status: 200 });
};

export const config = { schedule: "0 13 * * *" };
