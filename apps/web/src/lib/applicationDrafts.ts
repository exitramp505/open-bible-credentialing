import { getApplication, setRequirementStatus } from "./store";
import { ensureDivorceRemarriageCases } from "./divorceRemarriage";

const KEY = "obe-ministerial-application-drafts-v1";

export type ApplicationDraft = {
  applicationId: string;
  answers: Record<string, unknown>;
  savedAt: string;
  submittedAt: string | null;
};

type DraftDb = Record<string, ApplicationDraft>;

function load(): DraftDb {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") as DraftDb;
  } catch {
    return {};
  }
}

function save(db: DraftDb) {
  localStorage.setItem(KEY, JSON.stringify(db));
}

export function getApplicationDraft(applicationId: string): ApplicationDraft | null {
  return load()[applicationId] || null;
}

export function autosaveApplicationDraft(applicationId: string, answers: Record<string, unknown>) {
  const db = load();
  const previous = db[applicationId];
  const row: ApplicationDraft = {
    applicationId,
    answers,
    savedAt: new Date().toISOString(),
    submittedAt: previous?.submittedAt || null
  };
  db[applicationId] = row;
  save(db);
  return row;
}

export function submitApplicationDraft(
  applicationId: string,
  answers: Record<string, unknown>,
  actor: string
) {
  const db = load();
  const row: ApplicationDraft = {
    applicationId,
    answers,
    savedAt: new Date().toISOString(),
    submittedAt: new Date().toISOString()
  };
  db[applicationId] = row;
  save(db);
  setRequirementStatus(applicationId, "application_form", "complete", actor);
  const application = getApplication(applicationId);
  if (application) ensureDivorceRemarriageCases(application, answers, actor);
  return row;
}
