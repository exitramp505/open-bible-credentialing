import { applyTransition } from "@shared/transitions.js";
import {
  DISPLAY_PREFIX,
  REGION_NAMES,
  isOfficialDistrict,
  regionForState,
  suggestDistrict
} from "@shared/regions.js";
import { copySensitivePayload } from "@shared/redact.js";
import type { SessionUser } from "./session";
import { GA_SENSITIVE_PATHS, personDisplayName } from "@shared/getting-acquainted.js";
import { snapshotRequirements, progress, nextOwner, stageForHistoryAction } from "@shared/pathway.js";
import { inviteExpiry, inviteStatus, makeInviteToken } from "@shared/invites.js";
import { createApplicantAccount, findApplicantAccountByApplication } from "./applicantAccounts";

const KEY = "obe-credentialing-local-v2";
const LEGACY_KEY = "obe-credentialing-local-v1";

export type StaffRole =
  | "national_administrator"
  | "regional_administrator"
  | "credentialing_manager"
  | "red"
  | "district_director";

export type HistoryEvent = {
  at: string;
  action: string;
  actor: string;
  note?: string;
};

export type Requirement = {
  key: string;
  label: string;
  group: string;
  gate: string;
  owner: string;
  fulfillmentKind: string;
  isRequired: boolean;
  blocksProgress: boolean;
  status: string;
};

export type Note = {
  id: string;
  at: string;
  actor: string;
  stage?: string;
  visibility: "ordinary" | "advocate_visible";
  body: string;
};

export type LocalApplication = {
  id: string;
  displayId: string;
  credentialType: string;
  workflowState: string;
  priorWorkflowState: string | null;
  districtName: string | null;
  regionCode: string | null;
  suggestedRegionCode: string | null;
  answers: Record<string, unknown>;
  applicationForm: Record<string, string>;
  exceptionStatus: "none" | "additional_red_review_required" | "cleared";
  requirements: Requirement[];
  notes: Note[];
  history: HistoryEvent[];
  createdAt: string;
  updatedAt: string;
  invitedEmail: string | null;
  inviteToken: string | null;
  inviteExpiresAt: string | null;
  inviteSentAt: string | null;
  applicantUserId: string | null;
};

type Db = {
  sequence: number;
  sequencesByRegion: Record<string, number>;
  applications: LocalApplication[];
};

function emptyDb(): Db {
  return { sequence: 0, sequencesByRegion: {}, applications: [] };
}

function migrate(row: LocalApplication): LocalApplication {
  const credentialType = row.credentialType || "ministerial_license";
  const catalog = snapshotRequirements(credentialType) as Requirement[];
  const existing = new Map((row.requirements || []).map((item) => [item.key, item]));
  const requirements = catalog.map((item) => existing.get(item.key) || item);
  const ga = requirements.find((item) => item.key === "getting_acquainted");
  if (ga && row.workflowState !== "draft_intake") ga.status = "complete";
  const state = (row.answers as { address?: { state?: string } } | undefined)?.address?.state;
  const regionCode = row.regionCode || row.suggestedRegionCode || regionForState(state);
  let districtName = row.districtName || null;
  if (districtName && districtName.trim().toLowerCase() === "ohio") districtName = null;
  if (!districtName) districtName = suggestDistrict({ regionCode, state });
  return {
    ...row,
    credentialType,
    regionCode,
    districtName,
    suggestedRegionCode: row.suggestedRegionCode || regionCode,
    priorWorkflowState: row.priorWorkflowState ?? null,
    applicationForm: row.applicationForm || {},
    notes: row.notes || [],
    updatedAt: row.updatedAt || row.createdAt,
    requirements,
    inviteToken: row.inviteToken || null,
    inviteExpiresAt: row.inviteExpiresAt || null,
    inviteSentAt: row.inviteSentAt || null,
    applicantUserId: row.applicantUserId || null
  };
}

function load(): Db {
  try {
    const raw = localStorage.getItem(KEY) || localStorage.getItem(LEGACY_KEY);
    if (!raw) return emptyDb();
    const parsed = JSON.parse(raw) as Db;
    if (!parsed.applications) return emptyDb();
    parsed.applications = parsed.applications.map(migrate);
    parsed.sequencesByRegion = parsed.sequencesByRegion || {};
    return parsed;
  } catch {
    return emptyDb();
  }
}

function save(db: Db) {
  localStorage.setItem(KEY, JSON.stringify(db));
  window.dispatchEvent(new Event("obe-store-changed"));
}

function yearNow() {
  return new Date().toLocaleString("en-US", { timeZone: "America/New_York", year: "numeric" });
}

export function personName(row: LocalApplication) {
  return personDisplayName(row.answers);
}

export function listApplications(): LocalApplication[] {
  return load().applications.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function canViewApplicant(user: SessionUser | null, row: LocalApplication) {
  if (!user || user.role === "applicant") return false;
  if (user.role === "national_administrator") return true;
  if (row.regionCode !== user.regionCode) return false;
  if (user.role === "district_director") {
    return Boolean(
      row.districtName &&
        user.districtName &&
        row.districtName.trim().toLowerCase() === user.districtName.trim().toLowerCase()
    );
  }
  return true;
}

export function scopedApplications(user: SessionUser | null): LocalApplication[] {
  return listApplications().filter((row) => canViewApplicant(user, row));
}

export function getApplication(id: string, user?: SessionUser | null): LocalApplication | undefined {
  const row = load().applications.find((item) => item.id === id);
  if (!row) return undefined;
  if (user && !canViewApplicant(user, row)) return undefined;
  return row;
}

export function submitGettingAcquainted(
  answers: Record<string, unknown>,
  credentialType = "unassigned"
): LocalApplication {
  const db = load();
  const state = (answers.address as { state?: string } | undefined)?.state;
  const regionCode = regionForState(state);
  const bucket = regionCode || "unassigned";
  db.sequencesByRegion[bucket] = (db.sequencesByRegion[bucket] || 0) + 1;
  db.sequence += 1;
  const prefix = (regionCode && DISPLAY_PREFIX[regionCode as keyof typeof DISPLAY_PREFIX]) || "OBC";
  const displayId = `${prefix}-${yearNow()}-${String(db.sequencesByRegion[bucket]).padStart(4, "0")}`;
  const previous = Boolean(
    (answers.marital as { previousMarriages?: boolean } | undefined)?.previousMarriages
  );
  const requirements = snapshotRequirements(credentialType) as Requirement[];
  const ga = requirements.find((item) => item.key === "getting_acquainted");
  if (ga) ga.status = "complete";
  const districtName = suggestDistrict({ regionCode, state });
  const record: LocalApplication = {
    id: crypto.randomUUID(),
    displayId,
    credentialType,
    workflowState: "awaiting_routing",
    priorWorkflowState: null,
    districtName,
    regionCode,
    suggestedRegionCode: regionCode,
    answers: previous ? { ...answers, _exceptionPayload: copySensitivePayload(answers, GA_SENSITIVE_PATHS) } : answers,
    applicationForm: {},
    exceptionStatus: previous ? "additional_red_review_required" : "none",
    requirements,
    notes: [],
    history: [
      {
        at: new Date().toISOString(),
        action: "submit_getting_acquainted",
        actor: "applicant",
        note: [
          previous ? "Additional RED Review Required." : "",
          districtName
            ? `District auto-assigned from mailing state: ${districtName}.`
            : "District needs staff assignment (state is split or not auto-mapped)."
        ]
          .filter(Boolean)
          .join(" ")
      }
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    invitedEmail: null,
    inviteToken: null,
    inviteExpiresAt: null,
    inviteSentAt: null,
    applicantUserId: null
  };
  db.applications.push(record);
  save(db);
  return record;
}

function touch(row: LocalApplication, action: string, actor: string, note?: string) {
  row.updatedAt = new Date().toISOString();
  row.history.push({ at: row.updatedAt, action, actor, note });
}

function issueInviteOnRow(row: LocalApplication) {
  row.invitedEmail = String((row.answers as { email?: string }).email || "").trim().toLowerCase();
  row.inviteToken = makeInviteToken();
  row.inviteExpiresAt = inviteExpiry();
  row.inviteSentAt = new Date().toISOString();
}

export function getApplicationByInviteToken(token: string): LocalApplication | undefined {
  const value = String(token || "").trim();
  if (!value) return undefined;
  return load().applications.find((row) => row.inviteToken === value);
}

export function resendInvite(id: string, actor: string): LocalApplication {
  const db = load();
  const row = db.applications.find((item) => item.id === id);
  if (!row) throw new Error("Applicant not found.");
  if (row.workflowState !== "invited") throw new Error("This file is not waiting on an invite.");
  if (row.applicantUserId) throw new Error("This applicant already created an account.");
  issueInviteOnRow(row);
  touch(row, "resend_invite", actor, row.invitedEmail || undefined);
  save(db);
  return row;
}

export function claimInviteWithAccount(token: string, password: string) {
  const db = load();
  const row = db.applications.find((item) => item.inviteToken === String(token || "").trim());
  if (!row) throw new Error("That invite link is not valid.");
  const status = inviteStatus(row);
  if (status === "claimed") throw new Error("This invite was already used. Sign in instead.");
  if (status === "expired") throw new Error("This invite has expired. Ask your regional office to send it again.");
  if (row.workflowState !== "invited") throw new Error("This file is not waiting for an account yet.");
  const existing = findApplicantAccountByApplication(row.id);
  if (existing) throw new Error("This file already has an account. Sign in instead.");

  const email = String(row.invitedEmail || (row.answers as { email?: string }).email || "").trim().toLowerCase();
  const account = createApplicantAccount({
    email,
    name: personDisplayName(row.answers),
    password,
    applicationId: row.id,
    regionCode: row.regionCode
  });
  row.applicantUserId = account.id;
  row.invitedEmail = email;
  const result = applyTransition({ action: "claim_invite", fromState: row.workflowState });
  if (!result.ok) throw new Error("Could not open the pathway.");
  row.workflowState = result.toState;
  touch(row, "claim_invite", email, "Applicant created an account and opened the pathway.");
  save(db);
  return { application: row, account };
}

function keepActionNote(row: LocalApplication, actor: string, action: string, note?: string) {
  if (!note) return;
  row.notes.push({
    id: crypto.randomUUID(),
    at: row.updatedAt,
    actor,
    stage: stageForHistoryAction(action) || undefined,
    visibility: "ordinary",
    body: note
  });
}

function applyCredentialCatalog(row: LocalApplication, credentialType: string) {
  row.credentialType = credentialType;
  const catalog = snapshotRequirements(credentialType) as Requirement[];
  const existing = new Map(row.requirements.map((item) => [item.key, item]));
  row.requirements = catalog.map((item) => existing.get(item.key) || item);
}

export function transitionApplication(
  id: string,
  action: string,
  actor: string,
  extras?: { districtName?: string; note?: string; credentialType?: string }
): LocalApplication {
  const db = load();
  const row = db.applications.find((item) => item.id === id);
  if (!row) throw new Error("Applicant not found.");

  if (action === "place_on_hold") {
    row.priorWorkflowState = row.workflowState;
    row.workflowState = "on_hold";
    touch(row, action, actor, extras?.note);
    keepActionNote(row, actor, action, extras?.note);
    save(db);
    return row;
  }
  if (action === "resume_from_hold") {
    row.workflowState = row.priorWorkflowState || "active_pathway";
    row.priorWorkflowState = null;
    touch(row, action, actor, extras?.note);
    keepActionNote(row, actor, action, extras?.note);
    save(db);
    return row;
  }

  const result = applyTransition({ action, fromState: row.workflowState });
  if (!result.ok) {
    throw new Error(`Cannot ${action} from ${row.workflowState}.`);
  }
  row.workflowState = result.toState;
  if (extras?.districtName) {
    const nextDistrict = extras.districtName.trim();
    if (!isOfficialDistrict(row.regionCode, nextDistrict)) {
      throw new Error("Choose an official district for this region.");
    }
    row.districtName = nextDistrict;
  }
  if (action === "confirm_routing_with_exception") row.exceptionStatus = "additional_red_review_required";
  if (action === "red_approve_intake") {
    const type = extras?.credentialType?.trim();
    if (!type || type === "unassigned") {
      throw new Error("Set the credential type before you approve.");
    }
    applyCredentialCatalog(row, type);
    row.exceptionStatus =
      row.exceptionStatus === "additional_red_review_required" ? "cleared" : row.exceptionStatus;
    issueInviteOnRow(row);
  }
  if (action === "claim_invite") {
    if (!row.applicantUserId) {
      throw new Error("The applicant must create an account from their invite link first.");
    }
  }
  if (action === "complete_interview") setRequirement(row, "interview", "complete");
  if (action === "background_complete") setRequirement(row, "background_check", "complete");
  if (action === "board_approve") setRequirement(row, "regional_board", "complete");
  if (action === "national_approve") setRequirement(row, "national_committee", "complete");
  if (action === "packet_ready_for_background") setRequirement(row, "staff_packet", "complete");
  touch(row, action, actor, extras?.note);
  keepActionNote(row, actor, action, extras?.note);
  save(db);
  return row;
}

function setRequirement(row: LocalApplication, key: string, status: string) {
  const item = row.requirements.find((req) => req.key === key);
  if (item) item.status = status;
}

export function setRequirementStatus(id: string, key: string, status: string, actor: string): LocalApplication {
  const db = load();
  const row = db.applications.find((item) => item.id === id);
  if (!row) throw new Error("Applicant not found.");
  const item = row.requirements.find((req) => req.key === key);
  if (!item) throw new Error("Requirement not found.");
  item.status = status;
  if (key === "doctrinal_assessment" && status === "complete") {
    const graded = row.requirements.find((req) => req.key === "doctrine_graded");
    if (graded && graded.status === "not_started") graded.status = "submitted";
  }
  touch(row, `requirement:${key}:${status}`, actor);
  save(db);
  return row;
}

export function saveApplicationForm(id: string, fields: Record<string, string>, actor: string): LocalApplication {
  const db = load();
  const row = db.applications.find((item) => item.id === id);
  if (!row) throw new Error("Applicant not found.");
  row.applicationForm = fields;
  setRequirement(row, "application_form", "submitted");
  touch(row, "submit_application_form", actor);
  save(db);
  return row;
}

export function addNote(id: string, actor: string, body: string, stage?: string): LocalApplication {
  const db = load();
  const row = db.applications.find((item) => item.id === id);
  if (!row) throw new Error("Applicant not found.");
  row.notes.push({
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    actor,
    stage,
    visibility: "ordinary",
    body
  });
  touch(row, stage ? `note:${stage}` : "note", actor, body);
  save(db);
  return row;
}

export function visibleAnswersForRole(row: LocalApplication, _role: StaffRole | "applicant") {
  return row.answers;
}

export type FileBucket = "in_process" | "on_hold" | "completed" | "archived";

export function fileBucket(state: string): FileBucket {
  if (state === "on_hold") return "on_hold";
  if (state === "credentialed") return "completed";
  if (state === "archived" || state === "declined" || state === "withdrawn") return "archived";
  return "in_process";
}

function inProcessState(prior: string | null) {
  if (prior && fileBucket(prior) === "in_process") return prior;
  return "active_pathway";
}

export function setFileBucket(id: string, bucket: FileBucket, actor: string): LocalApplication {
  const db = load();
  const row = db.applications.find((item) => item.id === id);
  if (!row) throw new Error("Applicant not found.");
  const current = fileBucket(row.workflowState);
  if (current === bucket) return row;

  if (bucket === "on_hold") {
    if (row.workflowState !== "on_hold") row.priorWorkflowState = row.workflowState;
    row.workflowState = "on_hold";
    touch(row, "place_on_hold", actor);
  } else if (bucket === "in_process") {
    row.workflowState = inProcessState(row.priorWorkflowState);
    row.priorWorkflowState = null;
    touch(row, "resume_in_process", actor);
  } else if (bucket === "completed") {
    if (fileBucket(row.workflowState) === "in_process") row.priorWorkflowState = row.workflowState;
    row.workflowState = "credentialed";
    touch(row, "mark_completed", actor);
  } else {
    if (fileBucket(row.workflowState) === "in_process") row.priorWorkflowState = row.workflowState;
    row.workflowState = "archived";
    touch(row, "archive", actor);
  }
  save(db);
  return row;
}

export function assignDistrict(id: string, districtName: string, actor: string): LocalApplication {
  const db = load();
  const row = db.applications.find((item) => item.id === id);
  if (!row) throw new Error("Applicant not found.");
  const nextDistrict = districtName.trim();
  if (!nextDistrict) throw new Error("Choose a district.");
  if (!isOfficialDistrict(row.regionCode, nextDistrict)) {
    throw new Error("Choose an official district for this region.");
  }
  const previous = row.districtName;
  row.districtName = nextDistrict;
  touch(row, "assign_district", actor, previous ? `${previous} → ${row.districtName}` : row.districtName);
  save(db);
  return row;
}

export function regionLabel(code: string | null) {
  if (!code) return "Unassigned region";
  return REGION_NAMES[code as keyof typeof REGION_NAMES] || code;
}

export function countsByState() {
  const counts: Record<string, number> = {};
  for (const row of listApplications()) {
    counts[row.workflowState] = (counts[row.workflowState] || 0) + 1;
  }
  return counts;
}

export function attentionItems(row: LocalApplication) {
  const items: string[] = [];
  if (row.workflowState === "awaiting_routing") {
    items.push(row.districtName ? "Send to District Director" : "Needs district assignment");
  }
  if (row.workflowState === "awaiting_district_review") items.push("DD approval due");
  if (row.workflowState === "awaiting_red_review" || row.workflowState === "red_exception_review") {
    items.push("RED action needed");
  }
  if (row.workflowState === "invited") items.push("Waiting on applicant to create account");
  if (row.exceptionStatus === "additional_red_review_required") items.push("Additional RED review");
  const remaining = progress(row.requirements).remaining;
  if (row.workflowState === "active_pathway" && remaining[0]) items.push(`Next: ${remaining[0].label}`);
  if (row.workflowState === "awaiting_staff_review") items.push("Compile packet");
  if (row.workflowState === "background_check") items.push("Background check open");
  if (row.workflowState === "ready_for_interview") items.push("Schedule interview");
  if (row.workflowState === "interview_scheduled") items.push("Record interview");
  if (row.workflowState === "awaiting_regional_board") items.push("Board vote");
  if (row.workflowState === "awaiting_national") items.push("National decision");
  if (row.workflowState === "approved") items.push("Issue credential");
  return items;
}

const REGION_ACTION_STATES = new Set([
  "awaiting_routing",
  "awaiting_district_review",
  "awaiting_red_review",
  "red_exception_review",
  "awaiting_staff_review",
  "background_check",
  "ready_for_interview",
  "interview_scheduled",
  "awaiting_regional_board",
  "awaiting_national",
  "approved"
]);

export function needsRegionAction(row: LocalApplication) {
  if (REGION_ACTION_STATES.has(row.workflowState)) return true;
  if (row.workflowState === "active_pathway") {
    const remaining = progress(row.requirements).remaining;
    return remaining.length > 0 && remaining.every((item) => item.owner === "staff");
  }
  return false;
}

export function dashboardRow(row: LocalApplication) {
  const attention = attentionItems(row);
  return {
    ...row,
    name: personName(row),
    progress: progress(row.requirements),
    next: nextOwner(row),
    attention,
    needsRegion: needsRegionAction(row)
  };
}

export function subscribe(onChange: () => void) {
  const handler = () => onChange();
  window.addEventListener("obe-store-changed", handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener("obe-store-changed", handler);
    window.removeEventListener("storage", handler);
  };
}

export { progress, nextOwner };
