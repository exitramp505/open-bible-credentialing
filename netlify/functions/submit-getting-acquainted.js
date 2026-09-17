import { createClient } from "@supabase/supabase-js";
import { createHash, createHmac } from "node:crypto";
import { json } from "./_http.js";
import { suggestRegionCode } from "../../packages/shared/regions.js";
import { buildGettingAcquaintedAnswers, validateGettingAcquainted } from "../../packages/shared/getting-acquainted.js";

// Dependencies are injectable so endpoint failure paths can be tested without live PII.
export function createHandler({ env = process.env, clientFactory = createClient } = {}) {
  return async (event) => {
    if (event.httpMethod !== "POST") return json(405, { error: "POST only" });
    if (env.INTAKE_ENABLED !== "true" || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || (env.INTAKE_HASH_SECRET || "").length < 32) {
      return json(503, { error: "Online intake is not available yet. Please contact regional staff." });
    }
    if (event.isBase64Encoded || Buffer.byteLength(event.body || "", "utf8") > 65536) {
      return json(413, { error: "Submission is too large." });
    }
    let payload;
    try { payload = JSON.parse(event.body || "{}"); }
    catch { return json(400, { error: "Invalid JSON" }); }
    const errors = validateGettingAcquainted(payload);
    if (errors.length) return json(422, { errors });
    if (payload.website) return json(422, { error: "Submission could not be accepted." });
    const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    const key = headers["idempotency-key"];
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key || "")) {
      return json(400, { error: "A valid submission key is required." });
    }
    // Netlify overwrites this header; never trust caller-supplied x-forwarded-for.
    const ip = headers["x-nf-client-connection-ip"];
    if (!ip) return json(503, { error: "Could not verify the connection. Please try again later." });
    const answers = buildGettingAcquaintedAnswers(payload);
    const hmac = (value) => createHmac("sha256", env.INTAKE_HASH_SECRET).update(value).digest("hex");
    try {
      const db = clientFactory(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      const { data, error } = await db.rpc("submit_getting_acquainted", {
        p_key: createHash("sha256").update(`ga:${key}`).digest("hex"),
        p_request_hash: hmac(JSON.stringify(answers)),
        p_actor_key: hmac(ip),
        p_answers: answers,
        p_region_code: suggestRegionCode(answers.address.state)
      });
      if (error) {
        const failures = {
          idempotency_conflict: [409, "This submission key was already used. Reload to start a new submission."],
          rate_limited: [429, "Too many submissions. Please try again later."],
          region_unavailable: [422, "Online intake is not open for this mailing state. Please contact your region."]
        };
        const failure = failures[error.message];
        return failure ? json(failure[0], { error: failure[1] }) : json(503, { error: "Could not save your form. Please retry." });
      }
      if (!data?.displayId || data.workflowState !== "awaiting_routing") throw new Error("Invalid receipt");
      return json(data.replayed ? 200 : 201, {
        displayId: data.displayId, workflowState: data.workflowState,
        replayed: Boolean(data.replayed),
        message: "Your form has been saved for regional staff to confirm routing."
      });
    } catch {
      // Never return database errors or log answers, IPs, tokens, or secrets.
      return json(503, { error: "Could not save your form. Please retry." });
    }
  };
}
export const handler = createHandler();
