import { createHash } from "node:crypto";
import { adminClient, json } from "./_reference-server.js";

// Only holders of a current, unclaimed, high-entropy invitation token can
// retrieve the email that was assigned to that invitation. Never expose staff
// notes or application details in this endpoint.
export default async function handler(request) {
  if (request.method !== "POST") return json(405, { error: "POST only." });
  const body = await request.json().catch(() => null);
  const token = String(body?.token || "").trim();
  if (!/^[0-9a-f]{40,128}$/i.test(token)) {
    return json(400, { error: "This invitation link is invalid." });
  }

  try {
    const client = adminClient();
    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const { data: invite, error: inviteError } = await client
      .from("application_invites")
      .select("application_id,email,expires_at,consumed_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();
    if (inviteError) throw inviteError;
    if (!invite || invite.consumed_at || Date.parse(invite.expires_at) <= Date.now()) {
      return json(404, { error: "This invitation has expired or has already been used. Contact your regional credentialing office if you need a new invitation." });
    }

    const { data: application, error: applicationError } = await client
      .from("credential_applications")
      .select("workflow_state")
      .eq("id", invite.application_id)
      .maybeSingle();
    if (applicationError) throw applicationError;
    if (application?.workflow_state !== "invited") {
      return json(404, { error: "This invitation is no longer available." });
    }

    return Response.json(
      { email: String(invite.email || "").trim().toLowerCase() },
      { headers: { "Cache-Control": "no-store", "Pragma": "no-cache" } }
    );
  } catch (error) {
    console.error("Could not load applicant invitation address", error instanceof Error ? error.message : "unknown");
    return json(500, { error: "We couldn't load the email linked to this invitation. Please try again." });
  }
}

export const config = { path: "/api/applicant-invite-details" };
