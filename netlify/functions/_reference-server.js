import { createClient } from "@supabase/supabase-js";
import {isDirectWebClaims} from "../../packages/shared/command-center-mcp.js";

export function adminClient() {
  const url = Netlify.env.get("SUPABASE_URL");
  const key = Netlify.env.get("SUPABASE_SECRET_KEY");
  if (!url || !key) throw new Error("Supabase server configuration is missing.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export async function requireUser(request) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.toLowerCase().startsWith("bearer ") ? authorization.slice(7).trim() : "";
  if (!token) throw new Error("AUTH_REQUIRED");
  const supabase = adminClient();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) throw new Error("AUTH_REQUIRED");
  let claims;try{claims=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));}catch{throw new Error("AUTH_REQUIRED");}
  if(!isDirectWebClaims(claims)||claims.sub!==data.user.id)throw new Error("AUTH_REQUIRED");
  return { supabase, user: data.user };
}

// The prior explicit REFERENCE_EMAIL_MODE flag was never persisted in Netlify,
// leaving production reference delivery permanently disabled despite verified
// Resend settings. Treat absent mode as enabled, but retain an explicit
// 'disabled' override. Backend credentials are production-scoped.
export function referenceEmailReady() {
  const mode = Netlify.env.get("REFERENCE_EMAIL_MODE");
  return (!mode || mode === "live")
    && Boolean(Netlify.env.get("RESEND_API_KEY"))
    && Boolean(Netlify.env.get("RESEND_FROM"))
    && Boolean(Netlify.env.get("SUPABASE_URL"))
    && Boolean(Netlify.env.get("SUPABASE_SECRET_KEY"));
}

// Netlify runtime context is authoritative, not a browser-supplied header.
// Never send real references from a Deploy Preview or branch deployment:
// preview code may be unreviewed and production backend credentials are
// deliberately not available in those contexts.
export function referenceSendingError(context) {
  if (context?.deploy?.context !== "production") {
    return "Reference invitations can only be sent from the live Credentialing website. Your contacts are saved. Sign in at https://open-bible-credentialing.netlify.app/me/references and send the requests there.";
  }
  if (!referenceEmailReady()) {
    return "Reference email delivery is temporarily unavailable. Your contacts are saved. Please contact your regional credentialing office.";
  }
  return null;
}

export function siteOrigin(request) {
  const configured = Netlify.env.get("SITE_URL") || Netlify.env.get("URL");
  if (configured) return configured.replace(/\/$/, "");
  return new URL(request.url).origin;
}

export async function sendEmail({ to, subject, text, html, tags, idempotencyKey }) {
  if (!referenceEmailReady()) throw new Error("REFERENCE_EMAIL_DISABLED");
  const key = Netlify.env.get("RESEND_API_KEY");
  const from = Netlify.env.get("RESEND_FROM");
  const replyTo = Netlify.env.get("RESEND_REPLY_TO");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}) },
    body: JSON.stringify({ from, to: [to], subject, text, ...(html ? { html } : {}), ...(replyTo ? { reply_to: [replyTo] } : {}), ...(tags ? { tags } : {}) })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(body.message || body.error || `Resend failed (${response.status})`));
  return String(body.id || "");
}

export function referenceRequestMessage({ applicantName, recipientName, referenceType, url, reminder = false }) {
  const kind = referenceType === "pastor" ? "pastoral" : referenceType === "employer" ? "employer" : referenceType === "denomination" ? "denomination / credentialing body" : "ministerial";
  const subject = reminder ? `Reminder: ${applicantName}'s Open Bible reference` : `${applicantName} requested an Open Bible ministerial reference`;
  const text = `${recipientName},\n\n${applicantName} has applied for a ministerial credential with Open Bible Churches and listed you as a ${kind} reference. Please complete the confidential reference using the secure link below.\n\n${url}\n\nYour responses are confidential. The applicant will be able to see that you completed the request but will not see your answers.\n\nThank you,\nOpen Bible Credentialing`;
  return { subject, text };
}

export function applicantCompletionMessage({ applicantName, referenceName, submittedCount, requiredCount, complete }) {
  const subject = complete ? "Your required references are complete" : "A ministerial reference was completed";
  const text = `${applicantName},\n\nYour reference request to ${referenceName} has been completed. ${submittedCount} of ${requiredCount} required reference requests are now complete.${complete ? " All required references have now been received." : ""}\n\nReference responses are confidential, so their answers are not displayed in your applicant portal.\n\nOpen Bible Credentialing`;
  return { subject, text };
}

export function json(status, body) {
  return Response.json(body, { status });
}
