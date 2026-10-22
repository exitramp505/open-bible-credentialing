import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { pathwayInviteMessage } from "../../packages/shared/invites.js";
import { adminClient, requireUser, siteOrigin, json } from "./_reference-server.js";

// The applicant invitation is an authorized credentialing action, NOT a public
// email-sending endpoint. Never trust a browser-supplied address, sender, or body.
function emailConfiguration() {
  const apiKey = Netlify.env.get("RESEND_API_KEY");
  const from = Netlify.env.get("RESEND_FROM");
  return { apiKey, from, ready: Boolean(apiKey && from) };
}

async function scopedStaffClient(request) {
  const url = Netlify.env.get("SUPABASE_URL");
  const publishableKey = Netlify.env.get("VITE_SUPABASE_PUBLISHABLE_KEY");
  if (!url || !publishableKey) throw new Error("Credentialing is not configured for staff access.");
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new Error("AUTH_REQUIRED");
  return createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
}

function allowedToInvite(context, file) {
  if (!context || !file) return false;
  return (context.roles || []).some((role) =>
    role.role === "national_administrator" ||
    ((role.role === "red" || role.role === "credentialing_manager") && role.regionId === file.regionId)
  );
}

export default async function handler(request) {
  if (request.method !== "GET" && request.method !== "POST") {
    return json(405, { error: "GET or POST only." });
  }

  try {
    const { user } = await requireUser(request);
    const viewer = await scopedStaffClient(request);
    const { data: context, error: contextError } = await viewer.rpc("current_staff_context");
    if (contextError || !context) return json(403, { error: "A credentialing staff account is required." });

    const email = emailConfiguration();
    if (request.method === "GET") {
      // A readiness check prevents replacing a valid invitation when email isn't configured.
      return json(200, {
        ready: email.ready,
        reason: email.ready ? "" : "Invitations cannot be emailed yet. The email service needs to be configured by an administrator."
      });
    }

    if (!email.ready) {
      return json(503, { sent: false, error: "Invitations cannot be emailed yet. The email service needs to be configured by an administrator." });
    }

    const body = await request.json().catch(() => null);
    const applicationId = String(body?.applicationId || "").trim();
    const token = String(body?.token || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(applicationId) || !/^[0-9a-f]{64}$/i.test(token)) {
      return json(400, { sent: false, error: "Valid application and invitation details are required." });
    }

    const { data: file, error: fileError } = await viewer.rpc("current_staff_applicant", { p_application_id: applicationId });
    if (fileError || !allowedToInvite(context, file)) {
      return json(403, { sent: false, error: "You cannot send invitations for this applicant." });
    }
    if (file.workflowState !== "invited") {
      return json(409, { sent: false, error: "This applicant is not waiting for an invitation." });
    }

    const supabase = adminClient();
    const hash = createHash("sha256").update(token).digest("hex");
    const { data: invite, error: inviteError } = await supabase
      .from("application_invites")
      .select("email,expires_at")
      .eq("application_id", applicationId)
      .eq("token_hash", hash)
      .is("consumed_at", null)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (inviteError) throw inviteError;
    if (!invite || invite.email.toLowerCase() !== String(file.email || "").toLowerCase()) {
      return json(409, { sent: false, error: "This invitation is no longer valid. Create a new invitation." });
    }

    const { data: regionalContact, error: contactError } = await supabase.rpc("server_public_region_contact", {
      p_region_code: file.regionCode
    });
    if (contactError) throw contactError;
    const replyTo = String(regionalContact?.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(replyTo)) {
      return json(503, { sent: false, error: "The regional credentialing reply address is not configured." });
    }

    // A Region can edit only its own applicant invitation wording. The email
    // design and its secure invitation link remain server-controlled.
    const { data: customTemplate, error: templateError } = await supabase
      .from("region_email_templates")
      .select("subject,body")
      .eq("region_id", file.regionId)
      .eq("template_key", "applicant_invitation")
      .maybeSingle();
    if (templateError) throw templateError;

    const inviteUrl = `${siteOrigin(request)}/invite/${token}`;
    const message = pathwayInviteMessage({
      firstName: String(file.applicantName || "friend").trim().split(/\s+/)[0],
      regionName: regionalContact?.displayName || file.regionName,
      inviteUrl,
      replyEmail: replyTo,
      ...(customTemplate ? { subjectTemplate: customTemplate.subject, bodyTemplate: customTemplate.body } : {})
    });

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${email.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `applicant-invite-${hash}`
      },
      body: JSON.stringify({
        from: email.from,
        to: [invite.email],
        reply_to: [replyTo],
        subject: message.subject,
        text: message.text,
        html: message.html,
        tags: [{ name: "purpose", value: "credentialing-invitation" }]
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("Credentialing invitation email failed", response.status);
      return json(502, { sent: false, error: "The invitation could not be emailed. Verify the sender domain and email configuration, then try again." });
    }

    const { error: auditError } = await supabase.from("audit_events").insert({
      application_id: applicationId,
      actor_user_id: user.id,
      action: "credentialing_invitation_emailed",
      details: { recipient: invite.email, replyTo, providerMessageId: String(payload.id || "") }
    });
    if (auditError) console.error("Credentialing invitation delivery audit failed", auditError.code);

    return json(200, { sent: true, message: "Invitation sent to the applicant. They can reply to the regional credentialing office." });
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_REQUIRED") {
      return json(401, { sent: false, error: "Sign in again to send invitations." });
    }
    console.error("Credentialing invitation failed", error instanceof Error ? error.message : "unknown");
    return json(500, { sent: false, error: "The invitation could not be sent. Please try again or contact the system administrator." });
  }
}

export const config = { path: "/api/send-invite" };
