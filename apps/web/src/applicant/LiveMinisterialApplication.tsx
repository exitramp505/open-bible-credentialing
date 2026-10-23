import ApplicantPageHeader from "../components/ApplicantPageHeader";
import PhoneInput from "../components/PhoneInput";
import EducationEntries from "./EducationEntries";
import { HolySpiritStatement, PolicyReadout } from "./ApplicationPolicyReadout";
import { educationEntriesFromAnswers } from "@shared/education-entries.js";
import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { COUNTRIES, DEFAULT_COUNTRY } from "../lib/countries";
import {
  MINISTERIAL_APPLICATION_SECTIONS,
  applicationBirthDate,
  validateMinisterialApplication,
  visibleApplicationField
} from "@shared/ministerial-application.js";
import {
  autosaveLiveApplication,
  getLiveApplicantContext,
  getLiveAuthSession,
  submitLiveApplication,
  type LiveApplicantContext
} from "../lib/liveApplicant";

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
    dateOfBirth: applicationBirthDate(answers.dateOfBirth, null),
    countryOfBirth: String(answers.countryOfBirth || DEFAULT_COUNTRY),
    countryOfCurrentCitizenship: DEFAULT_COUNTRY,
    spouseName: String(answers.spouseName || ""),
    churchName: String(answers.churchName || ""),
    pastorName: String(pastor.name || ""),
    pastorEmail: String(pastor.email || ""),
    applicantPreviousMarriages:
      marital.previousMarriages === true ? "yes" : marital.previousMarriages === false ? "no" : ""
  };
}

function controlValue(value: unknown) {
  if (value === null || value === undefined) return "";
  return String(value);
}

export default function LiveMinisterialApplication() {
  const navigate = useNavigate();
  const initialized = useRef(false);
  const [signedIn, setSignedIn] = useState(true);
  const [loading, setLoading] = useState(true);
  const [context, setContext] = useState<LiveApplicantContext | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [sectionIndex, setSectionIndex] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "error">("saved");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const auth = await getLiveAuthSession();
        if (!current) return;
        if (!auth) {
          setSignedIn(false);
          return;
        }
        const next = await getLiveApplicantContext();
        if (!current) return;
        if (!next) {
          setErrors(["Your account is not attached to an active credentialing file."]);
          return;
        }
        setContext(next);
        setSavedAt(next.applicationFormSavedAt);
        const intakeAnswers = next.gettingAcquaintedAnswers || {};
        const draftAnswers = next.applicationFormAnswers || {};
        const initialAnswers = {
          ...prefillFromGettingAcquainted(intakeAnswers),
          ...draftAnswers,
          // Older drafts may contain an empty birthdate. Restore it from the
          // original intake without overwriting a date the applicant entered.
          dateOfBirth: applicationBirthDate(intakeAnswers.dateOfBirth, draftAnswers.dateOfBirth)
        };
        if (!String(initialAnswers.countryOfBirth || "").trim()) initialAnswers.countryOfBirth = DEFAULT_COUNTRY;
        if (!String(initialAnswers.countryOfCurrentCitizenship || "").trim()) {
          initialAnswers.countryOfCurrentCitizenship = DEFAULT_COUNTRY;
        }
        setAnswers({ ...initialAnswers, ...educationEntriesFromAnswers(initialAnswers) });
      } catch (err) {
        if (current) setErrors([err instanceof Error ? err.message : "Could not load the application."]);
      } finally {
        if (current) setLoading(false);
      }
    })();
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    if (!context || loading || context.applicationFormStatus === "submitted") return;
    if (!initialized.current) {
      initialized.current = true;
      return;
    }

    setSaveStatus("saving");
    const timer = window.setTimeout(() => {
      void autosaveLiveApplication(context.applicationId, answers)
        .then((at) => {
          setSavedAt(at);
          setSaveStatus("saved");
        })
        .catch(() => setSaveStatus("error"));
    }, 650);
    return () => window.clearTimeout(timer);
  }, [answers, context, loading]);

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) {
    return (
      <div className="wrap page-shell page-form">
        <p className="muted">Loading your application…</p>
      </div>
    );
  }
  if (!context) {
    return (
      <div className="wrap page-shell page-form">
        <h1>Application for Ministerial Credentials</h1>
        {errors.length > 0 && <div className="errors">{errors.join(" ")}</div>}
        <Link to="/me">Return to my pathway</Link>
      </div>
    );
  }

  if (context.applicationFormStatus === "submitted") {
    return (
      <div className="wrap page-shell page-form">
        <p className="eyebrow">Credentialing pathway</p>
        <h1>Application submitted</h1>
        <p className="lede">Your next credentialing section is Uploads.</p>
        <Link className="btn btn-primary" to="/me/uploads">
          Continue to uploads
        </Link>
      </div>
    );
  }

  if (context.workflowState !== "active_pathway") {
    return (
      <div className="wrap page-shell page-form">
        <p className="eyebrow">Credentialing pathway</p>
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

  async function saveNow() {
    setSaveStatus("saving");
    const at = await autosaveLiveApplication(context.applicationId, answers);
    setSavedAt(at);
    setSaveStatus("saved");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const found = validateMinisterialApplication(answers);
    if (found.length) {
      setErrors(found);
      return;
    }

    setSubmitting(true);
    setErrors([]);
    try {
      await saveNow();
      await submitLiveApplication(context.applicationId, answers);
      navigate("/me/uploads");
    } catch (err) {
      setSaveStatus("error");
      setErrors([err instanceof Error ? err.message : "Could not submit the application."]);
    } finally {
      setSubmitting(false);
    }
  }

  async function nextSection() {
    try {
      await saveNow();
      setErrors([]);
      setSectionIndex((index) => Math.min(index + 1, MINISTERIAL_APPLICATION_SECTIONS.length - 1));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setSaveStatus("error");
      setErrors([err instanceof Error ? err.message : "Could not save your application."]);
    }
  }

  async function previousSection() {
    try {
      await saveNow();
      setErrors([]);
      setSectionIndex((index) => Math.max(index - 1, 0));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setSaveStatus("error");
      setErrors([err instanceof Error ? err.message : "Could not save your application."]);
    }
  }

  return (
    <div className="wrap page-shell page-form">
      <ApplicantPageHeader title={<>Application for Ministerial Credentials</>} eyebrow={<>Credentialing pathway · Application</>}>
        <p className="lede">Complete this application at your own pace. Your answers save automatically as you work.</p>
      </ApplicantPageHeader>

      <div className="status-panel application-progress-panel">
        <div className="row application-progress-row">
          <div>
            <strong>
              Section {sectionIndex + 1} of {MINISTERIAL_APPLICATION_SECTIONS.length}: {section.label}
            </strong>
          </div>
          <div className="muted application-save-status" aria-live="polite">
            {saveStatus === "saving" && "Saving…"}
            {saveStatus === "error" && "Could not save. Your changes are still on this page."}
            {saveStatus === "saved" && savedAt &&
              `Saved ${new Date(savedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`}
            {saveStatus === "saved" && !savedAt && "Autosave is on"}
          </div>
        </div>
        <div className="progress application-section-progress" aria-hidden="true">
          {MINISTERIAL_APPLICATION_SECTIONS.map((item, index) => (
            <span key={item.key} className={index <= sectionIndex ? "on" : ""} />
          ))}
        </div>
      </div>

      <form className="card" onSubmit={(event) => void onSubmit(event)}>
        <h2 className="applicant-section-title">{section.label}</h2>
        {section.intro && <p className="muted">{section.intro}</p>}

        {errors.length > 0 && (
          <div className="errors">
            <strong>Please review these items:</strong>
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
            <div key={fieldDef.key} className="form-question">
              <label htmlFor={`application-${fieldDef.key}`}>{fieldDef.label}</label>
              {fieldDef.key === "spiritBaptismCommitment" && <HolySpiritStatement/>}
              {fieldDef.key === "countryOfBirth" || fieldDef.key === "countryOfCurrentCitizenship" ? (
                <select
                  id={`application-${fieldDef.key}`}
                  value={controlValue(value) || DEFAULT_COUNTRY}
                  onChange={(event) => setValue(fieldDef.key, event.target.value)}
                >
                  {COUNTRIES.map((country) => (
                    <option key={country} value={country}>
                      {country}
                    </option>
                  ))}
                </select>
              ) : fieldDef.type === "tel" ? (
                <PhoneInput id={`application-${fieldDef.key}`} value={controlValue(value)} onChange={(next) => setValue(fieldDef.key, next)} required />
              ) : fieldDef.type === "textarea" ? (
                <textarea id={`application-${fieldDef.key}`} value={controlValue(value)} onChange={(event) => setValue(fieldDef.key, event.target.value)} />
              ) : fieldDef.type === "select" ? (
                <select id={`application-${fieldDef.key}`} value={controlValue(value)} onChange={(event) => setValue(fieldDef.key, event.target.value)}>
                  <option value="">Select…</option>
                  {(fieldDef.options || []).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={`application-${fieldDef.key}`}
                  type={fieldDef.type || "text"}
                  value={controlValue(value)}
                  onChange={(event) => setValue(fieldDef.key, event.target.value)}
                />
              )}
            </div>
          );
        })}

        <div className="actions">
          {sectionIndex > 0 && (
            <button type="button" className="btn btn-secondary" onClick={() => void previousSection()}>
              Back
            </button>
          )}
          {sectionIndex < MINISTERIAL_APPLICATION_SECTIONS.length - 1 ? (
            <button type="button" className="btn btn-primary" onClick={() => void nextSection()}>
              Continue
            </button>
          ) : (
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Submitting…" : "Submit application"}
            </button>
          )}
        </div>
      </form>

      <p className="form-help application-autosave-note">
        You can leave this page and come back later. There is no Save button because your draft is saved automatically.
      </p>
    </div>
  );
}
