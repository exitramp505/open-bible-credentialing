import { createHash } from "node:crypto";
import { adminClient, json } from "./_reference-server.js";

function normalizedEmail(value) {
  return String(value || "").trim().toLowerCase();
}

async function findAuthUserByEmail(supabase, email) {
  const perPage = 1000;
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const users = data?.users || [];
    const found = users.find((user) => normalizedEmail(user.email) === email);
    if (found) return found;
    if (users.length < perPage) return null;
  }
  throw new Error("Could not safely check the existing account list.");
}

export default async (request) => {
  if (request.method !== "POST") return json(405, { error: "POST only" });

  let body = {};
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "Invalid JSON" });
  }

  const email = normalizedEmail(body.email);
  const password = String(body.password || "");
  const token = String(body.token || "").trim();

  if (!email || !email.includes("@")) return json(400, { error: "Enter a valid email address." });
  if (password.length < 8) return json(400, { error: "Password must be at least 8 characters." });
  if (!token) return json(400, { error: "Invitation token is required." });

  try {
    const supabase = adminClient();
    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");

    const { data: invite, error: inviteError } = await supabase
      .from("application_invites")
      .select("id,application_id,email,expires_at,consumed_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (inviteError) throw inviteError;
    if (!invite || invite.consumed_at || new Date(invite.expires_at).getTime() <= Date.now()) {
      return json(400, { error: "Invitation is invalid, expired, or already used." });
    }
    if (normalizedEmail(invite.email) !== email) {
      return json(403, { error: "Use the same email address that received this invitation." });
    }

    const { data: application, error: applicationError } = await supabase
      .from("credential_applications")
      .select("workflow_state")
      .eq("id", invite.application_id)
      .maybeSingle();

    if (applicationError) throw applicationError;
    if (!application || application.workflow_state !== "invited") {
      return json(400, { error: "This credentialing invitation is no longer active." });
    }

    const existing = await findAuthUserByEmail(supabase, email);

    if (existing?.email_confirmed_at) {
      return json(409, {
        code: "ACCOUNT_EXISTS",
        error: "An account already exists for this email. Use “I already have an account” to sign in."
      });
    }

    if (existing) {
      const { error: updateError } = await supabase.auth.admin.updateUserById(existing.id, {
        password,
        email_confirm: true
      });
      if (updateError) throw updateError;
    } else {
      const { error: createError } = await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true
      });
      if (createError) throw createError;
    }

    return json(200, { ready: true });
  } catch (error) {
    return json(400, {
      error: error instanceof Error ? error.message : "Could not create the credentialing account."
    });
  }
};
