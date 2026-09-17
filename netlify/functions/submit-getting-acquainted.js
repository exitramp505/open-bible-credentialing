import { suggestRegionCode } from "../../packages/shared/regions.js";
import {
  buildGettingAcquaintedAnswers,
  validateGettingAcquainted
} from "../../packages/shared/getting-acquainted.js";

function json(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" }
  });
}

async function actorKey(ip, secret) {
  const bytes = new TextEncoder().encode(`${secret}:${ip || "unknown"}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return `ip:${Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

async function rpc({ url, secret, name, body }) {
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: secret,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  const text = await response.text();
  let result = null;
  if (text) {
    try {
      result = JSON.parse(text);
    } catch {
      result = text;
    }
  }

  if (!response.ok) {
    const code = result && typeof result === "object" ? result.code || result.error_code || "unknown" : "unknown";
    console.error(`Supabase RPC ${name} failed`, response.status, code);
    throw new Error("Credentialing database request failed.");
  }

  return result;
}

export default async (request, context) => {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const errors = validateGettingAcquainted(payload);
  if (errors.length) return json({ errors }, 422);

  const supabaseUrl = Netlify.env.get("SUPABASE_URL");
  const supabaseSecret =
    Netlify.env.get("SUPABASE_SECRET_KEY") || Netlify.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseSecret) {
    console.error("Supabase server environment is incomplete.");
    return json({ error: "Credentialing service is not configured." }, 503);
  }

  const answers = buildGettingAcquaintedAnswers(payload);
  const suggestedRegionCode = suggestRegionCode(answers.address.state);

  try {
    const allowed = await rpc({
      url: supabaseUrl,
      secret: supabaseSecret,
      name: "server_consume_rate_limit",
      body: {
        p_actor_key: await actorKey(context.ip, supabaseSecret),
        p_action: "submit_getting_acquainted",
        p_limit: 10,
        p_window_seconds: 3600
      }
    });

    if (allowed !== true) {
      return json(
        { error: "Too many submissions were received from this connection. Please try again later." },
        429
      );
    }

    const record = await rpc({
      url: supabaseUrl,
      secret: supabaseSecret,
      name: "server_create_getting_acquainted",
      body: {
        p_answers: answers,
        p_suggested_region_code: suggestedRegionCode
      }
    });

    return json(record, 201);
  } catch (error) {
    console.error("Getting Acquainted submission failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "We could not submit your form. Please try again." }, 500);
  }
};

export const config = {
  path: "/api/submit-getting-acquainted"
};
