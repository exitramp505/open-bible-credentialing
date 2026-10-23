// Shared presentation logic for applicant reference reminders.
// The actual two-day limit is independently enforced with a Postgres row lock.
export const REFERENCE_REMINDER_COOLDOWN_HOURS = 48;
const ELIGIBLE_STATUSES = new Set(["sent", "delivered", "opened", "delivery_failed"]);

export function nextReferenceReminderAt(request) {
  const timestamps = [request?.lastReminderAt, request?.reminderReservedAt]
    .map((value) => value ? Date.parse(value) : NaN)
    .filter(Number.isFinite);
  if (!timestamps.length) return null;
  return new Date(Math.max(...timestamps) + REFERENCE_REMINDER_COOLDOWN_HOURS * 60 * 60 * 1000).toISOString();
}

export function referenceReminderAvailability(request, now = Date.now()) {
  if (!request || !ELIGIBLE_STATUSES.has(request.status)) {
    return {allowed:false,reason:"not_eligible",nextAllowedAt:null};
  }
  if (request.reminderSending) {
    return {allowed:false,reason:"processing",nextAllowedAt:nextReferenceReminderAt(request)};
  }
  const nextAllowedAt = nextReferenceReminderAt(request);
  if (nextAllowedAt && Date.parse(nextAllowedAt) > now) {
    return {allowed:false,reason:"cooldown",nextAllowedAt};
  }
  return {allowed:true,reason:null,nextAllowedAt:null};
}

export function referenceReminderHistoryForRequest(history, requestId) {
  return (Array.isArray(history) ? history : [])
    .filter((event) => event?.requestId === requestId && !Number.isNaN(Date.parse(event?.sentAt || "")))
    .sort((a,b) => Date.parse(b.sentAt) - Date.parse(a.sentAt));
}

export function referenceStatusDisplay(status) {
  switch(status) {
    case "submitted": return {label:"Completed",tone:"complete"};
    case "opened": return {label:"Link opened",tone:"active"};
    case "delivered": return {label:"Email delivered",tone:"active"};
    case "sent": return {label:"Awaiting response",tone:"waiting"};
    case "queued": return {label:"Preparing email",tone:"waiting"};
    case "delivery_failed": return {label:"Delivery needs attention",tone:"attention"};
    case "expired": return {label:"Link expired",tone:"attention"};
    case "replaced": return {label:"Replaced",tone:"muted"};
    case "cancelled": return {label:"Cancelled",tone:"muted"};
    default: return {label:"Not sent",tone:"muted"};
  }
}
