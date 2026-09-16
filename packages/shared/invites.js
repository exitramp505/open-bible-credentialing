export const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export function makeInviteToken() {
  const a = crypto.randomUUID().replaceAll("-", "");
  const b = crypto.randomUUID().replaceAll("-", "").slice(0, 8);
  return `${a}${b}`;
}

export function inviteExpiry(from = Date.now()) {
  return new Date(from + INVITE_TTL_MS).toISOString();
}

export function inviteStatus(row) {
  if (row?.applicantUserId) return "claimed";
  if (!row?.inviteToken) return "none";
  if (row.inviteExpiresAt && Date.parse(row.inviteExpiresAt) < Date.now()) return "expired";
  return "open";
}

export function pathwayInviteMessage({ firstName, regionName, inviteUrl, replyEmail }) {
  const who = firstName || "friend";
  const region = regionName || "Open Bible Churches";
  const subject = "You're invited to the Open Bible Credentialing Pathway";
  const text = [
    `Hello ${who},`,
    "",
    `Your Getting Acquainted form has been approved. ${region} invites you to begin the credentialing pathway.`,
    "",
    "Create your account with this link. It is already attached to the file you submitted — do not start a new Getting Acquainted form.",
    "",
    inviteUrl,
    "",
    "This link expires in 14 days. If it expires, ask your regional office to send it again.",
    "",
    replyEmail ? `Questions? Write ${replyEmail}.` : "Questions? Contact your regional office.",
    "",
    "Open Bible Churches"
  ].join("\n");
  return { subject, text };
}
