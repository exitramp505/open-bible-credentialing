import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { getLiveApplicantContext, getLiveAuthSession, type LiveApplicantContext } from "../lib/liveApplicant";
import { CORE_REFERENCE_TYPE_OPTIONS, missingCoreReferenceTypes, validCoreReferenceType } from "@shared/reference-contact-types.js";
import { isCompleteUsPhone } from "@shared/phone.js";
import PhoneInput from "../components/PhoneInput";
import {
  referenceReminderAvailability,referenceReminderHistoryForRequest,referenceStatusDisplay
} from "@shared/reference-reminder-ui.js";
import {
  getApplicantReferenceContext,
  getApplicantReferenceDraft,
  getApplicantReferenceReminderHistory,
  saveApplicantReferenceDraft,
  replaceApplicantReference,
  saveApplicantReferenceContacts,
  sendApplicantReferenceReminder,
  sendApplicantReferenceRequests,
  type ApplicantReferenceContext,
  type ApplicantReferenceRequest,
  type ApplicantReferenceReminderHistoryEntry,
  type ReferenceContactInput,
  type ReferenceType
} from "../lib/references";

type DraftContact = Omit<ReferenceContactInput, "referenceType"> & { key: string; referenceType: ReferenceType | "" };

function blank(slotNumber: number | null, referenceType: ReferenceType | "", key: string): DraftContact {
  return { key, slotNumber, referenceType, recipientName: "", recipientEmail: "", recipientPhone: "", relationshipCapacity: "", organizationName: "" };
}

function requestToDraft(request: ApplicantReferenceRequest): DraftContact {
  return {
    key: request.id,
    slotNumber: request.slotNumber,
    referenceType: request.referenceType,
    recipientName: request.recipientName,
    recipientEmail: request.recipientEmail,
    recipientPhone: request.recipientPhone || "",
    relationshipCapacity: request.relationshipCapacity || "",
    organizationName: request.organizationName || ""
  };
}

function referenceDate(value: string | null | undefined) {
  if (!value) return "";
  const instant = new Date(value);
  return Number.isNaN(instant.getTime()) ? "" : instant.toLocaleString(undefined, {
    month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"
  });
}

export default function LiveReferences() {
  const [signedIn, setSignedIn] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [context, setContext] = useState<LiveApplicantContext | null>(null);
  const [references, setReferences] = useState<ApplicantReferenceContext | null>(null);
  const [pastorAvailable, setPastorAvailable] = useState<boolean | null>(null);
  const [pastorExplanation, setPastorExplanation] = useState("");
  const [contacts, setContacts] = useState<DraftContact[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [reminderHistory,setReminderHistory] = useState<ApplicantReferenceReminderHistoryEntry[]>([]);
  const [reminderFeedback,setReminderFeedback] = useState<{requestId:string;success:boolean;message:string}|null>(null);
  const [remindingId,setRemindingId] = useState<string|null>(null);
  const [replaceId, setReplaceId] = useState<string | null>(null);
  const [replacement, setReplacement] = useState<DraftContact>(blank(null, "", "replacement"));
  const [draftReady, setDraftReady] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState<"pending" | "saving" | "saved" | "error">("saved");
  const [autosaveError, setAutosaveError] = useState("");
  const [sendStatus, setSendStatus] = useState("");
  const errorsRef = useRef<HTMLDivElement>(null);
  const autosaveVersion = useRef(0);
  const autosaveQueue = useRef<Promise<void>>(Promise.resolve());

  async function refresh() {
    const next = await getApplicantReferenceContext();
    setReferences(next);
    if (next?.referenceSetId) {
      setPastorAvailable(next.pastorAvailable);
      setPastorExplanation(next.pastorUnavailableExplanation || "");
      if (next.requests.length) setContacts(next.requests.map(requestToDraft));
      try { setReminderHistory(await getApplicantReferenceReminderHistory()); }
      catch { /* Existing lastReminderAt/reminderCount still show basic history. */ }
    }
  }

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
        const applicant = await getLiveApplicantContext();
        if (!current) return;
        if (!applicant) throw new Error("Your credentialing file could not be loaded.");
        setContext(applicant);
        const existing = await getApplicantReferenceContext();
        if (!current) return;
        setReferences(existing);
        if (existing?.referenceSetId && existing.status !== "draft") {
          try {
            const past = await getApplicantReferenceReminderHistory();
            if (current) setReminderHistory(past);
          } catch { /* Per-contact reminder dates remain visible. */ }
        }
        const answers = applicant.applicationFormAnswers || {};
        const denom = answers.currentCredential === "yes" || answers.formerCredential === "yes";
        const initial = existing?.referenceSetId && existing.requests.length
          ? existing.requests.map(requestToDraft)
          : [
              { ...blank(1, "pastor", "slot-1"), recipientName: String(answers.pastorName || ""), recipientEmail: String(answers.pastorEmail || ""), relationshipCapacity: "Lead Pastor", organizationName: String(answers.churchName || "") },
              blank(2, "", "slot-2"),
              blank(3, "", "slot-3"),
              ...(denom ? [{ ...blank(null, "denomination", "denomination"), organizationName: String(answers.currentCredentialBody || answers.formerCredentialBody || "") }] : [])
            ];
        const savedDraft = existing && ["in_progress","completed","cancelled"].includes(existing.status)
          ? null : await getApplicantReferenceDraft(applicant.applicationId);
        if (!current) return;
        if (savedDraft) {
          setPastorAvailable(savedDraft.pastorAvailable);
          setPastorExplanation(savedDraft.pastorExplanation);
          // Only restore expected core slots and the conditional denomination slot.
          // The actual reference requests still come from the protected database.
          setContacts(initial.map((item) => {
            const prior = savedDraft.contacts.find((contact) =>
              item.slotNumber != null ? contact.slotNumber === item.slotNumber
                : contact.slotNumber === null && contact.referenceType === "denomination");
            return prior ? { ...item, ...prior, key: item.key, slotNumber: item.slotNumber } : item;
          }));
        } else {
          // A previous pastor name does not answer whether the applicant
          // currently has a pastor.
          setPastorAvailable(existing?.referenceSetId ? existing.pastorAvailable : null);
          setPastorExplanation(existing?.pastorUnavailableExplanation || "");
          setContacts(initial);
        }
        setDraftReady(true);
      } catch (err) {
        if (current) setErrors([err instanceof Error ? err.message : "Could not load references."]);
      } finally {
        if (current) setLoading(false);
      }
    })();
    return () => { current = false; };
  }, []);

  const denominationRequired = useMemo(() => {
    if (references?.referenceSetId) return references.denominationRequired;
    const answers = context?.applicationFormAnswers || {};
    return answers.currentCredential === "yes" || answers.formerCredential === "yes";
  }, [context, references]);

  const sent = Boolean(references?.referenceSetId && references.status !== "draft" && references.status !== "not_started");
  const onPreview = typeof window !== "undefined"
    && window.location.hostname.endsWith("--open-bible-credentialing.netlify.app");


  // A partial contact draft is saved separately from the official reference
  // requests, which are only created after explicit Send. Writes are serialized
  // so a slow network response cannot overwrite newer typing.
  useEffect(() => {
    if (!draftReady || !context || sent || busy) return;
    const version = ++autosaveVersion.current;
    const snapshot = { pastorAvailable, pastorExplanation, contacts };
    setAutosaveStatus("pending");
    const timer = window.setTimeout(() => {
      autosaveQueue.current = autosaveQueue.current.catch(() => undefined).then(async () => {
        if (version === autosaveVersion.current) setAutosaveStatus("saving");
        await saveApplicantReferenceDraft(context.applicationId, snapshot);
        if (version === autosaveVersion.current) {
          setAutosaveStatus("saved");
          setAutosaveError("");
        }
      }).catch((error: unknown) => {
        if (version === autosaveVersion.current) {
          setAutosaveStatus("error");
          setAutosaveError(error instanceof Error ? error.message : "Your changes could not be saved.");
        }
      });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [context?.applicationId, draftReady, contacts, pastorAvailable, pastorExplanation, busy, sent]);

  useEffect(() => {
    if (errors.length) errorsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [errors]);

  function updateContact(key: string, field: keyof DraftContact, value: string) {
    setContacts((rows) => rows.map((row) => row.key === key ? { ...row, [field]: value } : row));
    setErrors([]);
  }

  function changePastor(value: boolean) {
    setPastorAvailable(value);
    setContacts((rows) => rows.map((row) => row.slotNumber === 1
      ? value
        ? { ...row, referenceType: "pastor", relationshipCapacity: "Lead Pastor" }
        : { ...row, referenceType: "pastor_substitute", recipientName: "", recipientEmail: "", recipientPhone: "", organizationName: "", relationshipCapacity: "" }
      : row));
  }

  async function save(): Promise<boolean> {
    if (!context) return false;
    const found: string[] = [];
    if (pastorAvailable === null) found.push("Select Yes or No to indicate whether you currently have a pastor.");
    if (pastorAvailable === false && !pastorExplanation.trim()) found.push("Explain why you do not currently have a pastor.");
    const active = contacts.filter((item) => denominationRequired || item.referenceType !== "denomination");
    for (const slot of missingCoreReferenceTypes(active)) {
      found.push(`Reference ${slot}: choose a reference type before continuing.`);
    }
    for (const slot of [1,2,3]) {
      if (!active.some((item) => item.slotNumber === slot)) found.push(`Reference ${slot} is missing.`);
    }
    if (denominationRequired && !active.some((item) => item.referenceType === "denomination")) {
      found.push("Add the required denomination / credentialing body contact.");
    }
    const emails = new Set<string>();
    for (const item of active) {
      const name = item.slotNumber ? `Reference ${item.slotNumber}` : "Denomination reference";
      if (!item.recipientName.trim()) found.push(`${name}: enter the contact's name.`);
      const email = item.recipientEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        found.push(`${name}: enter a valid email address.`);
      } else if (emails.has(email)) {
        found.push(`${name}: use a different email address for each reference.`);
      }
      emails.add(email);
      if (!isCompleteUsPhone(item.recipientPhone)) found.push(`${name}: enter the full 10-digit phone number.`);
      if (item.referenceType === "denomination" && !item.organizationName?.trim()) {
        found.push("Denomination reference: enter the organization name.");
      }
    }
    if (found.length) { setErrors(found); return false; }
    setErrors([]);
    try {
      // The DB independently validates types, phone numbers, and unique contacts
      // before writing the official (unsent) reference requests.
      const payload = active.map(({ key: _key, ...row }) => row) as ReferenceContactInput[];
      const next = await saveApplicantReferenceContacts(context.applicationId, Boolean(pastorAvailable), pastorExplanation, payload);
      setReferences(next);
      return true;
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "Could not prepare reference requests. Please try again."]);
      return false;
    }
  }

  async function sendRequests() {
    if (!context || busy) return;
    setBusy(true); setErrors([]); setNotice(""); setSendStatus("Checking reference details…");
    try {
      // A failed save MUST stop delivery: never send stale drafts or partial
      // contact lists. The visible error summary is beside the Send button.
      if (!(await save())) return;
      setSendStatus("Sending reference invitation emails…");
      const result = await sendApplicantReferenceRequests(context.applicationId);
      try { await refresh(); }
      catch { /* The email result is authoritative; avoid suggesting another send. */ }
      if (result.total > 0 && result.sent === result.total) {
        setNotice(`Reference invitations sent to all ${result.total} contacts. You can track their responses below.`);
      } else {
        setErrors([
          `${result.sent} of ${result.total} reference emails were sent. The remaining requests need attention from your regional credentialing office. Please do not send them again.`
        ]);
      }
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "Could not send reference invitations. Please try again or contact your credentialing office."]);
    } finally { setBusy(false); setSendStatus(""); }
  }

  async function remind(requestId: string) {
    if (busy) return;
    setBusy(true);setRemindingId(requestId);setReminderFeedback(null);
    setErrors([]);setNotice("");
    try {
      const result = await sendApplicantReferenceReminder(requestId);
      try { await refresh(); }
      catch { /* Provider accepted the reminder; don't invite repeated sends. */ }
      setReminderFeedback({
        requestId,success:true,
        message:`Reminder email sent to ${result.recipientName}. Another reminder will be available in 48 hours.`
      });
    } catch (err) {
      const message=err instanceof Error ? err.message : "Could not send reminder.";
      try { await refresh(); } catch { /* Show the backend's message below. */ }
      setReminderFeedback({requestId,success:false,message});
    } finally {setBusy(false);setRemindingId(null);}
  }

  async function replace() {
    if (!replaceId) return;
    setBusy(true); setErrors([]); setNotice("");
    try {
      if (!replacement.referenceType || (replacement.referenceType !== "pastor" && replacement.referenceType !== "pastor_substitute" && replacement.referenceType !== "denomination" && !validCoreReferenceType(replacement.referenceType))) {
        setErrors(["Choose a reference type before replacing this request."]);
        return;
      }
      if (!isCompleteUsPhone(replacement.recipientPhone)) {
        setErrors(["Replacement reference: enter the full 10-digit phone number."]);
        return;
      }
      const { key: _key, slotNumber: _slot, ...payload } = replacement;
      await replaceApplicantReference(replaceId, payload as Omit<ReferenceContactInput, "slotNumber">);
      setReplaceId(null);
      setReplacement(blank(null, "", "replacement"));
      await refresh();
      setNotice("Replacement reference request sent.");
    } catch (err) { setErrors([err instanceof Error ? err.message : "Could not replace reference."]); }
    finally { setBusy(false); }
  }

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) return <div className="wrap page-shell page-form"><p className="muted">Loading references…</p></div>;
  if (!context) return <div className="wrap page-shell page-form"><h1>References</h1><div className="errors">{errors.join(" ")}</div></div>;
  if (context.applicationFormStatus !== "submitted") return <div className="wrap page-shell page-form"><h1>References</h1><p className="muted">Submit your ministerial credential application before entering references.</p><Link to="/me/application">Return to application</Link></div>;

  return (
    <div className="wrap page-shell page-form">
      <header className="page-header">
        <p className="eyebrow">{context.displayId} · References</p>
        <h1>Ministerial references</h1>
        <p className="lede">Provide three references. One must be your current pastor. If you do not currently have a pastor, explain why and provide another qualified person instead.</p>
        <p className="muted">Your references’ answers are confidential. You will see when each request is sent, opened, and completed, but you will not see their responses.</p>
      </header>
      {errors.length > 0 && sent && <div className="errors" role="alert">{errors.map((item) => <div key={item}>{item}</div>)}</div>}
      {notice && <div className="ok"><strong>{notice}</strong></div>}

      {!sent ? (
        <form className="page-section-stack" noValidate onSubmit={(event) => { event.preventDefault(); void sendRequests(); }}>
          <section className="card">
            <p className="label">Pastor reference</p>
            <label>Do you currently have a pastor?</label>
            <select value={pastorAvailable === null ? "" : pastorAvailable ? "yes" : "no"} onChange={(e) => e.target.value && changePastor(e.target.value === "yes")} required>
              <option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option>
            </select>
            {pastorAvailable === false && <><label>Please explain why you do not currently have a pastor.</label><textarea value={pastorExplanation} onChange={(e) => setPastorExplanation(e.target.value)} required /></>}
          </section>

          {contacts.filter((item) => item.referenceType !== "denomination").sort((a,b) => (a.slotNumber || 9) - (b.slotNumber || 9)).map((item) => (
            <section className="card" key={item.key}>
              <p className="label">Reference {item.slotNumber}{item.slotNumber === 1 ? pastorAvailable === false ? " · Pastor substitute" : " · Pastor" : ""}</p>
              {item.slotNumber !== 1 && <><label htmlFor={`reference-type-${item.slotNumber}`}>Reference type</label><select id={`reference-type-${item.slotNumber}`} value={item.referenceType} onChange={(e) => updateContact(item.key, "referenceType", e.target.value)} required><option value="">Choose reference type…</option>{CORE_REFERENCE_TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></>}
              <label>Name</label><input value={item.recipientName} onChange={(e) => updateContact(item.key, "recipientName", e.target.value)} required />
              <label>Email</label><input type="email" value={item.recipientEmail} onChange={(e) => updateContact(item.key, "recipientEmail", e.target.value)} required />
              <label htmlFor={`reference-phone-${item.key}`}>Phone number</label><PhoneInput id={`reference-phone-${item.key}`} value={item.recipientPhone || ""} onChange={(value) => updateContact(item.key, "recipientPhone", value)} required />
              <label>Relationship / capacity</label><input value={item.relationshipCapacity} onChange={(e) => updateContact(item.key, "relationshipCapacity", e.target.value)} />
              <label>Church / organization <span className="muted">(optional)</span></label><input value={item.organizationName} onChange={(e) => updateContact(item.key, "organizationName", e.target.value)} />
            </section>
          ))}

          {denominationRequired && contacts.filter((item) => item.referenceType === "denomination").map((item) => (
            <section className="card" key={item.key}>
              <p className="label">Additional required reference</p><h2>Denomination / credentialing body</h2>
              <p className="muted">Because you reported current or former credentials with another body, this reference is required in addition to your three core references.</p>
              <label>Contact name</label><input value={item.recipientName} onChange={(e) => updateContact(item.key, "recipientName", e.target.value)} required />
              <label>Email</label><input type="email" value={item.recipientEmail} onChange={(e) => updateContact(item.key, "recipientEmail", e.target.value)} required />
              <label>Organization</label><input value={item.organizationName} onChange={(e) => updateContact(item.key, "organizationName", e.target.value)} required />
              <label htmlFor={`reference-phone-${item.key}`}>Phone number</label><PhoneInput id={`reference-phone-${item.key}`} value={item.recipientPhone || ""} onChange={(value) => updateContact(item.key, "recipientPhone", value)} required />
            </section>
          ))}

          <div className="reference-send-footer">
            {onPreview && <p className="status-panel" role="note">
              For security, reference invitation emails are sent only from the
              <a href="https://open-bible-credentialing.netlify.app/me/references"> live Credentialing website</a>.
              Allow automatic saving to finish, then sign in there to send your saved contacts.
            </p>}

            <div className="reference-autosave" role="status" aria-live="polite">
              {autosaveStatus === "saved" && "Your contact information is saved automatically."}
              {autosaveStatus === "pending" && "Saving your changes shortly…"}
              {autosaveStatus === "saving" && "Saving your changes…"}
              {autosaveStatus === "error" && <span className="errors">Automatic saving failed: {autosaveError}. Check your connection and try editing a field again.</span>}
            </div>
            {errors.length > 0 && <div className="errors reference-send-errors" role="alert" ref={errorsRef} tabIndex={-1}>
              <strong>Before we can send your invitations:</strong>
              <ul>{errors.map((item, index) => <li key={index}>{item}</li>)}</ul>
            </div>}
            <div className="actions">
              <button className="btn btn-primary" type="submit" disabled={busy || onPreview}>
                {busy ? sendStatus || "Working…" : "Send reference requests"}
              </button>
              <Link className="btn btn-secondary" to="/me">Back to pathway</Link>
            </div>
            <p className="muted">Entering your contacts does not email them. Invitations are sent only when you select “Send reference requests.”</p>
          </div>
        </form>
      ) : (
        <>
          <section className="card">
            <p className="label">Reference progress</p>
            <h2>{references?.status === "completed" ? "All required references are complete" : `${references?.submittedCoreCount || 0} of 3 core references complete`}</h2>
            {denominationRequired && <p className="muted">Denomination reference: {references?.denominationSubmitted ? "Complete" : "Pending"}</p>}
          </section>
          {(references?.requests || []).map((item) => (
            <section className="card section-spaced" key={item.id}>
              <div className="req-row"><div><strong>{item.recipientName}</strong><br /><span className="muted">{item.isSupplemental ? "Denomination reference" : `Reference ${item.slotNumber}`} · {item.recipientEmail}</span></div><strong>{statusLabel(item.status)}</strong></div>
              {item.status !== "submitted" && <div className="actions"><button className="btn btn-secondary" type="button" onClick={() => void remind(item.id)} disabled={busy}>Send reminder</button><button className="btn btn-secondary" type="button" onClick={() => { setReplaceId(item.id); setReplacement(blank(null, item.referenceType === "pastor" || item.referenceType === "pastor_substitute" || item.referenceType === "denomination" ? item.referenceType : "", "replacement")); }}>Replace reference</button></div>}
            </section>
          ))}
          <div className="actions"><Link className="btn btn-secondary" to="/me">Back to pathway</Link></div>
        </>
      )}

      {replaceId && <section className="card section-spaced"><h2>Replace reference</h2><p className="muted">The old request will remain in the audit history and its link will stop working.</p>{replacement.referenceType !== "pastor" && replacement.referenceType !== "pastor_substitute" && replacement.referenceType !== "denomination" && <><label htmlFor="replacement-reference-type">Reference type</label><select id="replacement-reference-type" value={replacement.referenceType} onChange={(e) => setReplacement((r) => ({ ...r, referenceType: e.target.value as ReferenceType | "" }))} required><option value="">Choose reference type…</option>{CORE_REFERENCE_TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></>}<label>Name</label><input value={replacement.recipientName} onChange={(e) => setReplacement((r) => ({ ...r, recipientName: e.target.value }))} /><label>Email</label><input type="email" value={replacement.recipientEmail} onChange={(e) => setReplacement((r) => ({ ...r, recipientEmail: e.target.value }))} /><label htmlFor="replacement-phone">Phone number</label><PhoneInput id="replacement-phone" value={replacement.recipientPhone || ""} onChange={(value) => setReplacement((r) => ({ ...r, recipientPhone: value }))} required /><label>Relationship / capacity</label><input value={replacement.relationshipCapacity} onChange={(e) => setReplacement((r) => ({ ...r, relationshipCapacity: e.target.value }))} /><label>Organization</label><input value={replacement.organizationName} onChange={(e) => setReplacement((r) => ({ ...r, organizationName: e.target.value }))} /><div className="actions"><button className="btn btn-primary" type="button" onClick={() => void replace()} disabled={busy}>Replace and send</button><button className="btn btn-secondary" type="button" onClick={() => setReplaceId(null)}>Cancel</button></div></section>}
    </div>
  );
}
