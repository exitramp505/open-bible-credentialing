import { json } from "./_http.js";

export async function handler(event) {
  if (event.httpMethod === "OPTIONS") return json(204, {});
  if (event.httpMethod !== "POST") return json(405, { error: "POST only" });

  let payload = {};
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Invalid JSON" });
  }

  const to = String(payload.to || "").trim();
  const subject = String(payload.subject || "").trim();
  const text = String(payload.text || "").trim();
  if (!to || !subject || !text) return json(400, { error: "to, subject, and text are required." });

  const key = process.env.RESEND_API_KEY;
  if (!key) {
    return json(200, {
      sent: false,
      reason: "RESEND_API_KEY is not set. The invite link is still valid; copy it from the file."
    });
  }

  const fromEmail = String(payload.fromEmail || process.env.RESEND_FROM || "credentials@openbibleeast.org").trim();
  const fromName = String(payload.fromName || "Open Bible Churches").trim();

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: `${fromName} <${fromEmail}>`,
      to: [to],
      subject,
      text
    })
  });

  if (!response.ok) {
    const detail = await response.text();
    return json(502, { sent: false, reason: detail.slice(0, 400) });
  }

  return json(200, { sent: true });
}
