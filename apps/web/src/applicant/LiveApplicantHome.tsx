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
import { getApplicantDoctrineContext, type ApplicantDoctrineContext } from "../lib/doctrine";
import {
  getApplicantBackgroundCheck,
  reportApplicantBackgroundCheckComplete,
  type ApplicantBackgroundCheckContext
} from "../lib/backgroundChecks";
import { requiresImmigrationUpload } from "../lib/uploadRequirements";
import SitWaiverCard from "./SitWaiverCard";
import {
  applicantStepPath,
  getApplicantPathway,
  isNativeLearningStep,
  type ApplicantPathway
} from "../lib/applicantPathway";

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

function doctrineStatus(context: ApplicantDoctrineContext | null) {
  const attempt = context?.attempt;
  if (!attempt) return "Not started";
  if (attempt.status === "in_progress") return "In progress";
  if (attempt.status === "awaiting_grading" || attempt.status === "grading_in_progress") return "Submitted for review";
  if (attempt.status === "referred_to_red") return "Regional review";
  if (attempt.status === "retake_authorized") return "Retake authorized";
  if (attempt.status === "completed" && ["met_requirement", "resolved_after_red"].includes(attempt.resultCode)) return "Complete";
  if (attempt.status === "completed") return "Regional follow-up";
  return attempt.status.replaceAll("_", " ");
}

function backgroundStatus(context: ApplicantBackgroundCheckContext | null) {
  if (!context || context.status === "not_requested") return "Waiting on credentialing office";
  if (context.status === "requested") return "Action required";
  if (context.status === "applicant_reported_complete") return "Submitted to provider";
  if (context.status === "report_received" || context.status === "follow_up_required") return "Under review";
  if (context.status === "complete") return "Complete";
  return context.status.replaceAll("_", " ");
}

export default function LiveApplicantHome() {
  const [context, setContext] = useState<LiveApplicantContext | null>(null);
  const [uploads, setUploads] = useState<ApplicantUpload[]>([]);
  const [references, setReferences] = useState<ApplicantReferenceContext | null>(null);
  const [doctrine, setDoctrine] = useState<ApplicantDoctrineContext | null>(null);
  const [background, setBackground] = useState<ApplicantBackgroundCheckContext | null>(null);
  const [pathway, setPathway] = useState<ApplicantPathway | null>(null);
  const [backgroundBusy, setBackgroundBusy] = useState(false);
  const [backgroundNotice, setBackgroundNotice] = useState("");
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
        setBackground(await getApplicantBackgroundCheck());
        setPathway(await getApplicantPathway());
        if (next.applicationFormStatus === "submitted") {
          setUploads(await listLiveUploads(next));
          setReferences(await getApplicantReferenceContext());
          setDoctrine(await getApplicantDoctrineContext());
        }
      } catch (err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load your pathway.");
      } finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, []);

  async function reportBackgroundComplete() {
    setBackgroundBusy(true); setError(""); setBackgroundNotice("");
    try {
      setBackground(await reportApplicantBackgroundCheckComplete());
      setBackgroundNotice("Thank you. Your credentialing team has been notified that you completed the provider process. No further action is needed right now.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update your background check status."); }
    finally { setBackgroundBusy(false); }
  }

  const uploadKinds = useMemo(() => new Set(uploads.map((item) => item.kind)), [uploads]);
  const uploadLabels = useMemo(() => requiresImmigrationUpload(context) ? [...BASE_UPLOAD_LABELS, IMMIGRATION_UPLOAD_LABEL] : BASE_UPLOAD_LABELS, [context]);

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) return <div className="wrap page-shell page-standard"><p className="muted">Loading your credentialing pathway…</p></div>;
  if (!context) return <div className="wrap page-shell page-standard"><header className="page-header"><h1>Credentialing pathway</h1></header><div className="errors">{error || "Your credentialing file could not be loaded."}</div></div>;

  const applicationComplete = context.applicationFormStatus === "submitted";
  const requiredUploadsComplete = uploadLabels.filter((item) => item.required).every((item) => uploadKinds.has(item.kind));
  const referenceComplete = references?.status === "completed";
  const coreComplete = references?.submittedCoreCount || 0;
  const referencesUnderway = references?.status === "in_progress" || references?.status === "completed";
  const doctrineComplete = doctrine?.attempt?.status === "completed" && ["met_requirement", "resolved_after_red"].includes(doctrine.attempt.resultCode);
  const doctrineButton = doctrine?.attempt?.status === "in_progress" ? "Continue assessment" : doctrine?.attempt?.status === "retake_authorized" ? "Start authorized retake" : doctrine?.canStart && !doctrine?.attempt ? "Start doctrine assessment" : "View doctrine status";
  const backgroundComplete = background?.status === "complete";

  return (
    <div className="wrap page-shell page-standard applicant-home-page">
      <header className="page-header">
        <p className="eyebrow">{context.displayId}</p>
        <h1>Welcome, {context.name}.</h1>
        <p className="lede">Your file is in the credentialing pathway. Complete each section in order; your application answers save automatically.</p>
      </header>
      {error && <div className="errors">{error}</div>}
      {backgroundNotice && <div className="ok">{backgroundNotice}</div>}

      {pathway?.sections.map((section)=>{
        const learningSteps=section.steps.filter(isNativeLearningStep);
        if(learningSteps.length===0)return null;
        return <section className="card pathway-card applicant-learning-section" key={section.sectionKey}>
          <p className="label">Pathway learning</p>
          <h2>{section.title}</h2>
          {section.description&&<p className="muted">{section.description}</p>}
          {learningSteps.map((step)=><div className="req-row" key={step.stepKey}>
            <span>{step.complete?"✓":"○"} {step.title}</span>
            <Link className={step.complete?"btn btn-secondary":"btn btn-primary"} to={applicantStepPath(section.sectionKey,step.stepKey)}>{step.complete?"Review":"Open"}</Link>
          </div>)}
        </section>;
      })}

      <section className="card pathway-card">
        <p className="label">1. Application</p><p className="muted">Application for Ministerial Credentials</p>
        <div className="req-row"><span>{applicationComplete ? "✓" : "○"} Credential application</span>{applicationComplete ? <span className="inline-status complete">Submitted</span> : <Link className="btn btn-primary" to="/me/application">Start or continue application</Link>}</div>
      </section>

      <section className="card pathway-card">
        <p className="label">2. Uploads</p>
        {!applicationComplete ? <p className="muted">Uploads open after you submit the ministerial credential application.</p> : <><p className="muted">Add the documents required for your credential file.</p>{uploadLabels.map((item) => <div className="req-row" key={item.kind}><span>{uploadKinds.has(item.kind) ? "✓" : "○"} {item.label}</span></div>)}<div className="actions"><Link className="btn btn-primary" to="/me/uploads">{requiredUploadsComplete ? "Review uploads" : "Upload documents"}</Link></div></>}
      </section>

      <section className="card pathway-card">
        <p className="label">3. References</p>
        {!applicationComplete ? <p className="muted">References open after your credential application is submitted.</p> : !requiredUploadsComplete ? <p className="muted">Complete your required uploads, then provide your ministerial references.</p> : <><p className="muted">Three core references are required. One must be your pastor unless you do not currently have one. Reference answers remain confidential.</p><div className="req-row"><span>{referenceComplete ? "✓" : "○"} Ministerial references</span><strong>{referenceComplete ? "Complete" : references?.status === "in_progress" ? `${coreComplete} of 3 core references complete` : "Not sent"}</strong></div>{references?.denominationRequired && <div className="req-row"><span>{references.denominationSubmitted ? "✓" : "○"} Denomination / credentialing body reference</span></div>}<div className="actions"><Link className="btn btn-primary" to="/me/references">{references?.status === "in_progress" || referenceComplete ? "View reference progress" : "Add references"}</Link></div></>}
      </section>

      <section className="card pathway-card">
        <p className="label">4. Background Check</p>
        <p className="muted">Your regional credentialing office initiates the background check through its approved outside provider. The provider may contact you directly by email.</p>
        <div className="req-row"><span>{backgroundComplete ? "✓" : "○"} Background check</span><strong>{backgroundStatus(background)}</strong></div>
        {background?.status === "requested" && <>
          <div className="ok section-spaced">Your background check has been requested through {background.providerName || "the regional provider"}.</div>
          <p>{background.instructions || "Watch for an email from the background-check provider and follow its instructions to complete the process."}</p>
          <p className="muted">If you do not see the provider email, check your spam or junk folder. {background.supportText || "Contact your regional credentialing office if you need help."}</p>
          <div className="actions"><button className="btn btn-primary" type="button" disabled={backgroundBusy} onClick={() => void reportBackgroundComplete()}>{backgroundBusy ? "Updating…" : "I've completed my background check"}</button></div>
        </>}
        {background?.status === "applicant_reported_complete" && <p className="muted">You told us you completed the provider process. Your credentialing team is waiting to receive and review the report. No further action is needed from you right now.</p>}
        {(background?.status === "report_received" || background?.status === "follow_up_required") && <p className="muted">Your background check is under review by the regional credentialing team. No further action is needed unless they contact you.</p>}
        {backgroundComplete && <p className="muted">Your credentialing team has completed this requirement.</p>}
        {(!background || background.status === "not_requested") && <p className="muted">No action is needed yet. Your credentialing office will initiate the check when your file is ready.</p>}
      </section>

      <section className="card pathway-card">
        <p className="label">5. Doctrine Assessment</p>
        {!referencesUnderway ? <p className="muted">Doctrine opens after your ministerial reference requests are sent.</p> : <><p className="muted">The doctrine assessment verifies alignment with Open Bible Churches. Written attempts are limited to three hours and permit the Bible as the only resource.</p><div className="req-row"><span>{doctrineComplete ? "✓" : "○"} Doctrine assessment</span><strong>{doctrineStatus(doctrine)}</strong></div><div className="actions"><Link className="btn btn-primary" to="/me/doctrine">{doctrineButton}</Link></div></>}
      </section>

      <SitWaiverCard applicationComplete={applicationComplete} />

      {context.divorceRemarriage.length > 0 && <section className="card pathway-card"><p className="label">Credentialing dependency</p><h2>Divorce & Remarriage review</h2><p className="muted">Your regional credentialing team will coordinate this review. It runs alongside the rest of your credentialing pathway and does not require you to re-enter the interview record here.</p>{context.divorceRemarriage.map((item) => <div className="req-row" key={item.caseId}><span>{item.subjectType === "applicant" ? "Applicant review" : "Spouse review"}</span><strong>{item.status}</strong></div>)}</section>}

      <section className="card pathway-card"><p className="label">Next pathway sections</p><p className="muted">Orientation, education, interview, regional board action, and the remaining credentialing steps will appear here as they are opened for your file.</p></section>
    </div>
  );
}
