import PhoneInput from "../components/PhoneInput";
import EducationEntries from "./EducationEntries";
import { HolySpiritStatement, PolicyReadout } from "./ApplicationPolicyReadout";
import { educationEntriesFromAnswers } from "@shared/education-entries.js";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import {
  MINISTERIAL_APPLICATION_SECTIONS,
  validateMinisterialApplication,
  visibleApplicationField
} from "@shared/ministerial-application.js";
import { getSession } from "../lib/session";
import { getApplication } from "../lib/store";
import {
  autosaveApplicationDraft,
  getApplicationDraft,
  submitApplicationDraft
} from "../lib/applicationDrafts";

function addressString(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const address = value as Record<string, unknown>;
  return [address.line1, address.line2, address.city, address.state, address.postalCode, address.country]
    .filter(Boolean)
    .join(", ");
}

function prefillFromGettingAcquainted(answers: Record<string, unknown>) {
  const pastor = (answers.pastor || {}) as Record<string, unknown>;
  const marital = (answers.marital || {}) as Record<string, unknown>;
  const firstName = String(answers.firstName || "").trim();
  const lastName = String(answers.lastName || "").trim();
  return {
    fullName: String(answers.legalName || [firstName, lastName].filter(Boolean).join(" ") || ""),
    email: String(answers.email || ""),
    phoneNumber: String(answers.phone || ""),
    address: addressString(answers.address),
    countryOfBirth: String(answers.countryOfBirth || ""),
    spouseName: String(answers.spouseName || ""),
    churchName: String(answers.churchName || ""),
    pastorName: String(pastor.name || ""),
    pastorEmail: String(pastor.email || ""),
    applicantPreviousMarriages:
      marital.previousMarriages === true ? "yes" : marital.previousMarriages === false ? "no" : ""
  };
}

function controlValue(value: unknown) {
  if (typeof value === "boolean") return value;
  if (value === null || value === undefined) return "";
  return String(value);
}

export default function MinisterialApplication() {
  const session = getSession();
  const navigate = useNavigate();
  const application = useMemo(
    () => (session?.applicationId ? getApplication(session.applicationId) : undefined),
    [session?.applicationId]
  );
  const saved = application ? getApplicationDraft(application.id) : null;
  const [sectionIndex, setSectionIndex] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "error">("saved");
  const [savedAt, setSavedAt] = useState<string | null>(saved?.savedAt || null);
  const initialized = useRef(false);
  const [answers, setAnswers] = useState<Record<string, unknown>>(() => {
    if (!application) return {};
    const existing = {
      ...prefillFromGettingAcquainted(application.answers),
      ...(saved?.answers || {})
    };
    return { ...existing, ...educationEntriesFromAnswers(existing) };
  });

  useEffect(() => {
    if (!application) return;
    if (!initialized.current) {
      initialized.current = true;
      return;
    }
    setSaveStatus("saving");
    const timer = window.setTimeout(() => {
      try {
        const row = autosaveApplicationDraft(application.id, answers);
        setSavedAt(row.savedAt);
        setSaveStatus("saved");
      } catch {
        setSaveStatus("error");
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [answers, application]);

  if (!session) return <Navigate to="/login" replace />;
  if (session.role !== "applicant") return <Navigate to="/staff" replace />;
  if (!application) return <Navigate to="/me" replace />;

  const requirement = application.requirements.find((item) => item.key === "application_form");
  if (requirement?.status === "complete") {
    return (
      <div className="wrap">
        <p className="eyebrow">{application.displayId}</p>
        <h1>Application submitted</h1>
        <p className="lede">
          Your Application for Ministerial Credentials is complete. Your next pathway section is
          Uploads.
        </p>
        <Link className="btn btn-primary" to="/me">
          Continue to my pathway
        </Link>
      </div>
    );
  }

  if (application.workflowState !== "active_pathway") {
    return (
      <div className="wrap">
        <p className="eyebrow">{application.displayId}</p>
        <h1>Your application is not open yet.</h1>
        <p className="muted">This step opens after the RED approves your file and you claim your invitation.</p>
        <Link to="/me">Return to my pathway</Link>
      </div>
    );
  }

  const section = MINISTERIAL_APPLICATION_SECTIONS[sectionIndex];
  const visibleFields = section.fields.filter((item) => visibleApplicationField(item, answers));

  function setValue(key: string, value: unknown) {
    setAnswers((current) => ({ ...current, [key]: value }));
    if (errors.length) setErrors([]);
  }

  function saveNow() {
    const row = autosaveApplicationDraft(application.id, answers);
    setSavedAt(row.savedAt);
    setSaveStatus("saved");
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    saveNow();
    const found = validateMinisterialApplication(answers);
    if (found.length) {
      setErrors(found);
      return;
    }
    submitApplicationDraft(application.id, answers, session.email);
    navigate("/me");
  }

  function nextSection() {
    saveNow();
    setErrors([]);
    setSectionIndex((index) => Math.min(index + 1, MINISTERIAL_APPLICATION_SECTIONS.length - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function previousSection() {
    saveNow();
    setErrors([]);
    setSectionIndex((index) => Math.max(index - 1, 0));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="wrap">
      <p className="eyebrow">{application.displayId} · Application</p>
      <h1>Application for Ministerial Credentials</h1>
      <p className="lede">
        Complete this application at your own pace. Your answers save automatically as you work.
      </p>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="row" style={{ alignItems: "center" }}>
          <div>
            <strong>
              Section {sectionIndex + 1} of {MINISTERIAL_APPLICATION_SECTIONS.length}: {section.label}
            </strong>
          </div>
          <div className="muted" style={{ textAlign: "right" }} aria-live="polite">
            {saveStatus === "saving" && "Saving…"}
            {saveStatus === "error" && "Could not save. Your changes are still on this page."}
            {saveStatus === "saved" && savedAt && `Saved ${new Date(savedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`}
            {saveStatus === "saved" && !savedAt && "Autosave is on"}
          </div>
        </div>
        <div className="progress" aria-hidden="true" style={{ marginTop: 12 }}>
          {MINISTERIAL_APPLICATION_SECTIONS.map((item, index) => (
            <span key={item.key} className={index <= sectionIndex ? "on" : ""} />
          ))}
        </div>
      </div>

      <form className="card" onSubmit={onSubmit}>
        <p className="label">{section.label}</p>
        {section.intro && <p className="muted">{section.intro}</p>}

        {errors.length > 0 && (
          <div className="errors">
            <strong>Please review these items before submitting:</strong>
            {errors.map((error) => (
              <div key={error}>{error}</div>
            ))}
          </div>
        )}

        {section.key === "education" && <EducationEntries
          schools={answers.schools as Array<{id:string}> || []}
          certificates={answers.certificates as Array<{id:string}> || []}
          onChange={(kind,entries) => setValue(kind,entries)}
        />}

        {visibleFields.map((fieldDef) => {
          const value = answers[fieldDef.key];
          if (fieldDef.type === "checkbox") {
            return (
              <div key={fieldDef.key} className="application-statement-item">
                <label className="choice-row form-question">
                  <input type="checkbox" checked={Boolean(value)}
                    onChange={(event) => setValue(fieldDef.key, event.target.checked)}
                    className="choice-input" />
                  <span>{fieldDef.label}</span>
                </label>
                <PolicyReadout fieldKey={fieldDef.key}/>
              </div>
            );
          }

          return (
            <div key={fieldDef.key} style={{ marginBottom: 18 }}>
              <label>{fieldDef.label}</label>
              {fieldDef.key === "spiritBaptismCommitment" && <HolySpiritStatement/>}
              {fieldDef.type === "tel" ? (
                <PhoneInput value={controlValue(value) as string} onChange={(next) => setValue(fieldDef.key, next)} required />
              ) : fieldDef.type === "textarea" ? (
                <textarea
                  value={controlValue(value) as string}
                  onChange={(event) => setValue(fieldDef.key, event.target.value)}
                />
              ) : fieldDef.type === "select" ? (
                <select
                  value={controlValue(value) as string}
                  onChange={(event) => setValue(fieldDef.key, event.target.value)}
                >
                  <option value="">Select…</option>
                  {(fieldDef.options || []).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={fieldDef.type || "text"}
                  value={controlValue(value) as string}
                  onChange={(event) => setValue(fieldDef.key, event.target.value)}
                />
              )}
            </div>
          );
        })}

        <div className="actions">
          {sectionIndex > 0 && (
            <button type="button" className="btn btn-secondary" onClick={previousSection}>
              Back
            </button>
          )}
          {sectionIndex < MINISTERIAL_APPLICATION_SECTIONS.length - 1 ? (
            <button type="button" className="btn btn-primary" onClick={nextSection}>
              Continue
            </button>
          ) : (
            <button type="submit" className="btn btn-primary">
              Submit application
            </button>
          )}
        </div>
      </form>

      <p className="muted" style={{ marginTop: 14 }}>
        You can leave this page and come back later. There is no Save button because your draft is
        saved automatically.
      </p>
    </div>
  );
}
