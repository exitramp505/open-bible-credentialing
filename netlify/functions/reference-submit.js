import { referenceConcernFlags, validateReferenceAnswers } from "../../packages/shared/references.js";
import { adminClient, applicantCompletionMessage, json, referenceEmailReady, sendEmail } from "./_reference-server.js";

export default async (request) => {
  if (request.method !== "POST") return json(405, { error: "POST only" });
  try {
    const payload = await request.json();
    const token = String(payload.token || "");
    if (!token || token.length < 32) return json(404, { error: "This reference link is unavailable." });
    const supabase = adminClient();
    const { data: context, error: contextError } = await supabase.rpc("server_reference_public_context", { p_token: token });
    if (contextError) throw contextError;
    if (!context) return json(404, { error: "This reference link may have expired, been replaced, or already been completed." });
    const answers = payload.answers && typeof payload.answers === "object" ? payload.answers : {};
    const errors = validateReferenceAnswers(context.templateKey, answers);
    if (errors.length) return json(400, { error: errors.join(" ") });
    const flags = referenceConcernFlags(context.templateKey, answers);
    const { data, error } = await supabase.rpc("server_submit_reference", { p_token: token, p_answers: answers, p_flags: flags });
    if (error) throw error;

    if (referenceEmailReady() && data.applicantEmail) {
      try {
        const message = applicantCompletionMessage({ applicantName: data.applicantName, referenceName: data.referenceName, submittedCount: data.submittedCount, requiredCount: data.requiredCount, complete: data.referenceSetComplete });
        await sendEmail({ to: data.applicantEmail, ...message, tags: [{ name: "purpose", value: "reference-completed" }], idempotencyKey: `reference-completed-${data.requestId}` });
      } catch {
        // The reference is safely submitted even if the applicant notification cannot be delivered.
      }
    }
    return json(200, { submitted: true, referenceSetComplete: Boolean(data.referenceSetComplete) });
  } catch (err) {
    return json(400, { error: err instanceof Error ? err.message : "Could not submit this reference." });
  }
};

export const config = { path: "/api/reference-submit" };
