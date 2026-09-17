import { createHmac, timingSafeEqual } from "node:crypto";
import { adminClient, json } from "./_reference-server.js";

function verifySvix(payload, request) {
  const secret = Netlify.env.get("RESEND_WEBHOOK_SECRET") || "";
  if (!secret.startsWith("whsec_")) return false;
  const id = request.headers.get("svix-id") || "";
  const timestamp = request.headers.get("svix-timestamp") || "";
  const signatures = request.headers.get("svix-signature") || "";
  if (!id || !timestamp || !signatures) return false;
  const seconds = Number(timestamp);
  if (!Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > 300) return false;
  const key = Buffer.from(secret.slice(6), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${payload}`).digest();
  for (const part of signatures.trim().split(/\s+/)) {
    const [version, encoded] = part.split(",");
    if (version !== "v1" || !encoded) continue;
    try {
      const candidate = Buffer.from(encoded, "base64");
      if (candidate.length === expected.length && timingSafeEqual(candidate, expected)) return true;
    } catch { /* ignore malformed signature */ }
  }
  return false;
}

export default async (request) => {
  if (request.method !== "POST") return json(405, { error: "POST only" });
  const raw = await request.text();
  if (!verifySvix(raw, request)) return json(401, { error: "Invalid webhook signature." });
  try {
    const event = JSON.parse(raw);
    const messageId = String(event?.data?.email_id || "");
    if (!messageId) return json(200, { received: true });
    const supabase = adminClient();
    const { error } = await supabase.rpc("server_process_resend_reference_event", {
      p_provider_event_id: request.headers.get("svix-id"),
      p_provider_message_id: messageId,
      p_event_type: String(event.type || ""),
      p_occurred_at: event.created_at || new Date().toISOString(),
      p_payload_summary: { subject: event?.data?.subject || null, to: Array.isArray(event?.data?.to) ? event.data.to.slice(0, 1) : [] }
    });
    if (error) throw error;
    return json(200, { received: true });
  } catch (err) {
    return json(500, { error: err instanceof Error ? err.message : "Webhook processing failed." });
  }
};

export const config = { path: "/api/reference-webhook" };
