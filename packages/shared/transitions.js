export const WORKFLOW_STATES = Object.freeze([
  "draft_intake",
  "awaiting_routing",
  "awaiting_district_review",
  "awaiting_red_review",
  "red_exception_review",
  "invited",
  "active_pathway",
  "awaiting_staff_review",
  "background_check",
  "ready_for_interview",
  "interview_scheduled",
  "awaiting_regional_board",
  "awaiting_national",
  "approved",
  "credentialed",
  "on_hold",
  "withdrawn",
  "declined",
  "archived"
]);

/** Unique (action, from) → to. Framework sample for M1 plus named intake/routing actions. */
export const TRANSITIONS = Object.freeze([
  { action: "start_getting_acquainted", from: null, to: "draft_intake", actor: "public" },
  { action: "submit_getting_acquainted", from: "draft_intake", to: "awaiting_routing", actor: "public" },
  { action: "confirm_routing_to_district", from: "awaiting_routing", to: "awaiting_district_review", actor: "credentialing_manager" },
  { action: "confirm_routing_with_exception", from: "awaiting_routing", to: "red_exception_review", actor: "credentialing_manager" },
  { action: "cm_decline_intake", from: "awaiting_routing", to: "declined", actor: "credentialing_manager" },
  { action: "dd_approve_intake", from: "awaiting_district_review", to: "awaiting_red_review", actor: "district_director" },
  { action: "dd_decline_intake", from: "awaiting_district_review", to: "declined", actor: "district_director" },
  { action: "red_approve_intake", from: "awaiting_red_review", to: "invited", actor: "red" },
  { action: "red_decline_intake", from: "awaiting_red_review", to: "declined", actor: "red" },
  { action: "red_approve_intake", from: "red_exception_review", to: "invited", actor: "red" },
  { action: "red_decline_intake", from: "red_exception_review", to: "declined", actor: "red" },
  { action: "claim_invite", from: "invited", to: "active_pathway", actor: "applicant" },
  { action: "submit_pathway_for_review", from: "active_pathway", to: "awaiting_staff_review", actor: "credentialing_manager" },
  { action: "packet_ready_for_background", from: "awaiting_staff_review", to: "background_check", actor: "credentialing_manager" },
  { action: "background_complete", from: "background_check", to: "ready_for_interview", actor: "credentialing_manager" },
  { action: "schedule_interview", from: "ready_for_interview", to: "interview_scheduled", actor: "interview_coordinator" },
  { action: "complete_interview", from: "interview_scheduled", to: "awaiting_regional_board", actor: "credentialing_manager" },
  { action: "board_approve", from: "awaiting_regional_board", to: "awaiting_national", actor: "red" },
  { action: "board_deny", from: "awaiting_regional_board", to: "declined", actor: "red" },
  { action: "national_approve", from: "awaiting_national", to: "approved", actor: "credentialing_manager" },
  { action: "national_more_info", from: "awaiting_national", to: "awaiting_staff_review", actor: "credentialing_manager" },
  { action: "issue_credential", from: "approved", to: "credentialed", actor: "credentialing_manager" },
  { action: "place_on_hold", from: "active_pathway", to: "on_hold", actor: "credentialing_manager" },
  { action: "resume_from_hold", from: "on_hold", to: "active_pathway", actor: "credentialing_manager" }
]);

export function resolveTransition(action, fromState) {
  return TRANSITIONS.find((row) => row.action === action && row.from === fromState) || null;
}

export function applyTransition({ action, fromState, idempotencyStore, key }) {
  if (idempotencyStore && key && idempotencyStore[key]) {
    return { ...idempotencyStore[key], replayed: true };
  }
  const row = resolveTransition(action, fromState);
  if (!row) {
    return { ok: false, error: "illegal_transition", action, fromState };
  }
  const result = { ok: true, replayed: false, action, fromState, toState: row.to, actor: row.actor };
  if (idempotencyStore && key) idempotencyStore[key] = result;
  return result;
}
