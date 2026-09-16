import { json, clientIp } from "./_http.js";
import { suggestRegionCode } from "../../packages/shared/regions.js";
import {
  buildGettingAcquaintedAnswers,
  validateGettingAcquainted,
  GA_SENSITIVE_PATHS
} from "../../packages/shared/getting-acquainted.js";
import { copySensitivePayload } from "../../packages/shared/redact.js";
import { applyTransition } from "../../packages/shared/transitions.js";

export async function handler(event) {
  if (event.httpMethod === "OPTIONS") return json(204, {});
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Invalid JSON" });
  }

  const errors = validateGettingAcquainted(payload);
  if (errors.length) return json(422, { errors });

  const answers = buildGettingAcquaintedAnswers(payload);
  const suggestedRegionCode = suggestRegionCode(answers.address.state);
  const transition = applyTransition({
    action: "submit_getting_acquainted",
    fromState: "draft_intake"
  });

  const exception =
    answers.marital.previousMarriages === true
      ? {
          status: "additional_red_review_required",
          payload: copySensitivePayload(answers, GA_SENSITIVE_PATHS)
        }
      : null;

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const year = new Date().toLocaleString("en-US", { timeZone: "America/New_York", year: "numeric" });
    const demoId = `OBE-${year}-DEMO`;
    return json(201, {
      demo: true,
      displayId: demoId,
      workflowState: transition.toState,
      suggestedRegionCode,
      additionalRedReviewRequired: Boolean(exception),
      message:
        "Form is valid. Connect Supabase (SUPABASE_SERVICE_ROLE_KEY) to persist applicants. Nothing was written to a database."
    });
  }

  return json(501, {
    error: "Persistence against Supabase lands in the next intake PR. Schema is in supabase/migrations.",
    suggestedRegionCode,
    workflowState: transition.toState
  });
}

export const _test = { clientIp };
