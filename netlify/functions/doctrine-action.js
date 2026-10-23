import { json, requireUser } from "./_reference-server.js";

function required(body, key) {
  const value = body[key];
  if (value === undefined || value === null || value === "") throw new Error(`${key} is required.`);
  return value;
}

export default async (request, context) => {
  if (request.method !== "POST") return json(405, { error: "POST only" });
  // Production secrets are intentionally unavailable to preview deployments.
  // Never grant a preview privileged access to live assessment records.
  if (context?.deploy?.context && context.deploy.context !== "production") {
    return json(409, { error: "Doctrinal assessments are available only on the live Credentialing Pathway. Sign in at https://open-bible-credentialing.netlify.app/me/doctrine to continue." });
  }
  try {
    const { supabase, user } = await requireUser(request);
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "");
    let result;

    if (action === "start") {
      result = await supabase.rpc("server_start_doctrine_attempt", { p_user_id: user.id });
    } else if (action === "submit") {
      result = await supabase.rpc("server_submit_doctrine_attempt", {
        p_attempt_id: required(body, "attemptId"),
        p_user_id: user.id,
        p_actor_user_id: null,
        p_submission_reason: "applicant"
      });
    } else if (action === "expire") {
      result = await supabase.rpc("server_submit_doctrine_attempt", {
        p_attempt_id: required(body, "attemptId"),
        p_user_id: user.id,
        p_actor_user_id: null,
        p_submission_reason: "timeout"
      });
    } else if (action === "grade_essay") {
      result = await supabase.rpc("server_save_doctrine_essay_review", {
        p_attempt_id: required(body, "attemptId"),
        p_question_id: required(body, "questionId"),
        p_actor_user_id: user.id,
        p_score: Number(required(body, "score")),
        p_grader_note: String(body.graderNote || ""),
        p_doctrinal_concern: Boolean(body.doctrinalConcern),
        p_concern_note: String(body.concernNote || "")
      });
    } else if (action === "finalize_grading") {
      result = await supabase.rpc("server_finalize_doctrine_grading", {
        p_attempt_id: required(body, "attemptId"),
        p_actor_user_id: user.id
      });
    } else if (action === "resolve_red") {
      result = await supabase.rpc("server_resolve_doctrine_red_review", {
        p_attempt_id: required(body, "attemptId"),
        p_actor_user_id: user.id,
        p_outcome: required(body, "outcome"),
        p_notes: String(body.notes || ""),
        p_required_essay_topics: Array.isArray(body.requiredEssayTopics) ? body.requiredEssayTopics : []
      });
    } else if (action === "create_oral") {
      result = await supabase.rpc("server_create_oral_doctrine_attempt", {
        p_application_id: required(body, "applicationId"),
        p_actor_user_id: user.id
      });
    } else if (action === "save_oral") {
      result = await supabase.rpc("server_save_oral_doctrine_response", {
        p_attempt_id: required(body, "attemptId"),
        p_question_id: required(body, "questionId"),
        p_actor_user_id: user.id,
        p_selected_option_keys: Array.isArray(body.selectedOptionKeys) ? body.selectedOptionKeys : [],
        p_essay_option_key: body.essayOptionKey || null,
        p_essay_text: body.essayText || null
      });
    } else if (action === "submit_oral") {
      result = await supabase.rpc("server_submit_doctrine_attempt", {
        p_attempt_id: required(body, "attemptId"),
        p_user_id: null,
        p_actor_user_id: user.id,
        p_submission_reason: "staff_oral"
      });
    } else {
      return json(400, { error: "Unknown doctrine action." });
    }

    if (result.error) throw result.error;
    return json(200, result.data || {});
  } catch (err) {
    if (err instanceof Error && err.message === "AUTH_REQUIRED") return json(401, { error: "Sign in again to continue." });
    if (err instanceof Error && err.message === "Supabase server configuration is missing.") return json(503, { error: "The assessment is temporarily unavailable. Please contact your regional credentialing office." });
    return json(400, { error: err instanceof Error ? err.message : "Doctrine request failed." });
  }
};

export const config = { path: "/api/doctrine-action" };
