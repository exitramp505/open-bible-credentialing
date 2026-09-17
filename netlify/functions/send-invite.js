import { json } from "./_http.js";

// The prototype accepted arbitrary recipients and message bodies without authentication.
// Re-enable only with verified Supabase identity, scoped authorization, audited token
// creation, a server-selected template, and rate limiting (architecture PR-10).
export async function handler() {
  return json(503, { sent: false, error: "Invitations are not available until secure account access is connected." });
}
