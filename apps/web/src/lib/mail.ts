import { REGION_NAMES } from "@shared/regions.js";
import { pathwayInviteMessage } from "@shared/invites.js";
import { personDisplayName } from "@shared/getting-acquainted.js";
import { getRegionContact } from "./regionContacts";
import type { LocalApplication } from "./store";

export function inviteUrlFor(token: string) {
  return `${window.location.origin}/invite/${token}`;
}

export async function sendPathwayInvite(row: LocalApplication) {
  if (!row.inviteToken) throw new Error("This file has no invite yet.");
  const email = String(row.invitedEmail || (row.answers as { email?: string }).email || "").trim().toLowerCase();
  if (!email) throw new Error("This file has no applicant email.");
  const contact = getRegionContact(row.regionCode);
  const firstName = String((row.answers as { firstName?: string }).firstName || personDisplayName(row.answers).split(" ")[0] || "");
  const inviteUrl = inviteUrlFor(row.inviteToken);
  const message = pathwayInviteMessage({
    firstName,
    regionName: contact?.displayName || (row.regionCode ? REGION_NAMES[row.regionCode as keyof typeof REGION_NAMES] : "Open Bible Churches"),
    inviteUrl,
    replyEmail: contact?.email
  });

  let sent = false;
  let reason = "";
  try {
    const response = await fetch("/api/send-invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: email,
        fromEmail: contact?.email || undefined,
        fromName: contact?.displayName || "Open Bible Churches",
        subject: message.subject,
        text: message.text
      })
    });
    if (response.ok) {
      const body = (await response.json()) as { sent?: boolean; reason?: string };
      sent = Boolean(body.sent);
      reason = body.reason || "";
    } else {
      reason = `HTTP ${response.status}`;
    }
  } catch {
    reason = "Email service is not available on this machine yet.";
  }

  return { sent, reason, email, inviteUrl, subject: message.subject, text: message.text };
}
