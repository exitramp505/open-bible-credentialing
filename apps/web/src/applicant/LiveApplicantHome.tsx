import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  getLiveApplicantContext,
  getLiveAuthSession,
  listLiveUploads,
  type ApplicantUpload,
  type LiveApplicantContext
} from "../lib/liveApplicant";
import { getApplicantReferenceContext, type ApplicantReferenceContext } from "../lib/references";
import { requiresImmigrationUpload } from "../lib/uploadRequirements";

const BASE_UPLOAD_LABELS = [
  { kind: "photo", label: "Personal photo", required: true },
  { kind: "resume", label: "Ministerial résumé", required: true },
  { kind: "transcripts", label: "Educational transcripts / certificates", required: true }
] as const;

const IMMIGRATION_UPLOAD_LABEL = {
  kind: "immigration",
  label: "Immigration / legal-status documentation",
  required: true
} as const;

export default function LiveApplicantHome() {
  const [context, setContext] = useState<LiveApplicantContext | null>(null);
  const [uploads, setUploads] = useState<ApplicantUpload[]>([]);
  const [references, setReferences] = useState<ApplicantReferenceContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const auth = await getLiveAuthSession();
        if (!current) return;
        if (!auth) { setSignedIn(false); return; }
        const next = await getLiveApplicantContext();
        if (!current) return;
        if (!next) { setError("Your account is signed in, but no active credentialing file is attached to it."); return; }
        setContext(next);
        if (next.applicationFormStatus === "submitted") {
          setUploads(await listLiveUploads(next));
          setReferences(await getApplicantReferenceContext());
        }
      } catch (err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load your pathway.");
      } finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, []);

  const uploadKinds = useMemo(() => new Set(uploads.map((item) => item.kind)), [uploads]);
  const uploadLabels = useMemo(() => requiresImmigrationUpload(context) ? [...BASE_UPLOAD_LABELS, IMMIGRATION_UPLOAD_LABEL] : BASE_UPLOAD_LABELS, [context]);

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) return <div className="wrap"><p className="muted">Loading your credentialing pathway…</p></div>;
  if (!context) return <div className="wrap"><h1>Credentialing pathway</h1><div className="errors">{error || "Your credentialing file could not be loaded."}</div></div>;

  const applicationComplete = context.applicationFormStatus === "submitted";
  const requiredUploadsComplete = uploadLabels.filter((item) => item.required).every((item) => uploadKinds.has(item.kind));
  const referenceComplete = references?.status === "completed";
  const coreComplete = references?.submittedCoreCount || 0;

  return (
    <div className="wrap">
      <p className="eyebrow">{context.displayId}</p>
      <h1>Welcome, {context.name}.</h1>
      <p className="lede">Your file is in the credentialing pathway. Complete each section in order; your application answers save automatically.</p>
      {error && <div className="errors">{error}</div>}

      <section className="card">
        <p className="label">1. Application</p><p className="muted">Application for Ministerial Credentials</p>
        <div className="req-row"><span>{applicationComplete ? "✓" : "○"} Credential application</span>{applicationComplete ? <span className="ok">Submitted</span> : <Link className="btn btn-primary" to="/me/application">Start or continue application</Link>}</div>
      </section>

      <section className="card">
        <p className="label">2. Uploads</p>
        {!applicationComplete ? <p className="muted">Uploads open after you submit the ministerial credential application.</p> : <><p className="muted">Add the documents required for your credential file.</p>{uploadLabels.map((item) => <div className="req-row" key={item.kind}><span>{uploadKinds.has(item.kind) ? "✓" : "○"} {item.label}</span></div>)}<div className="actions"><Link className="btn btn-primary" to="/me/uploads">{requiredUploadsComplete ? "Review uploads" : "Upload documents"}</Link></div></>}
      </section>

      <section className="card">
        <p className="label">3. References</p>
        {!applicationComplete ? <p className="muted">References open after your credential application is submitted.</p> : !requiredUploadsComplete ? <p className="muted">Complete your required uploads, then provide your ministerial references.</p> : <><p className="muted">Three core references are required. One must be your pastor unless you do not currently have one. Reference answers remain confidential.</p><div className="req-row"><span>{referenceComplete ? "✓" : "○"} Ministerial references</span><strong>{referenceComplete ? "Complete" : references?.status === "in_progress" ? `${coreComplete} of 3 core references complete` : "Not sent"}</strong></div>{references?.denominationRequired && <div className="req-row"><span>{references.denominationSubmitted ? "✓" : "○"} Denomination / credentialing body reference</span></div>}<div className="actions"><Link className="btn btn-primary" to="/me/references">{references?.status === "in_progress" || referenceComplete ? "View reference progress" : "Add references"}</Link></div></>}
      </section>

      {context.divorceRemarriage.length > 0 && <section className="card"><p className="label">Credentialing dependency</p><h2>Divorce & Remarriage review</h2><p className="muted">Your regional credentialing team will coordinate this review. It runs alongside the rest of your credentialing pathway and does not require you to re-enter the interview record here.</p>{context.divorceRemarriage.map((item) => <div className="req-row" key={item.caseId}><span>{item.subjectType === "applicant" ? "Applicant review" : "Spouse review"}</span><strong>{item.status}</strong></div>)}</section>}

      <section className="card"><p className="label">Next pathway sections</p><p className="muted">Orientation, education, doctrinal assessment, background check, interview, and the remaining credentialing steps will appear here as they are opened for your file.</p></section>
    </div>
  );
}
