import { json } from "./_http.js";

/** Hourly. Skips Sat/Sun for DD SLA. Persistence lands with review_assignments.due_at. */
export async function handler() {
  return json(200, { ok: true, processed: 0, note: "SLA worker scaffold. No due_at rows yet." });
}
