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
import {getApplicantSitWaiver,type SitWaiverContext} from "../lib/sitWaiver";
import {getApplicantApplicationFeeStatus,type ApplicationFeeStatus} from "../lib/applicationFee";
import {nativeApplicantStepRoute} from "@shared/pathway-navigation.js";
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
  const [fee,setFee] = useState<ApplicationFeeStatus|null>(null);
  const [sitWaiver,setSitWaiver] = useState<SitWaiverContext|null>(null);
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
        setFee(await getApplicantApplicationFeeStatus());
        if (next.applicationFormStatus === "submitted") {
          setUploads(await listLiveUploads(next));
          setReferences(await getApplicantReferenceContext());
          setDoctrine(await getApplicantDoctrineContext());
          setSitWaiver(await getApplicantSitWaiver().catch(() => null));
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
  const backgroundComplete = background?.status === "complete";
  // One ordered pathway. Lessons and application requirements live in the
  // same regional Pathway Builder sequence, not in competing checklists.
  const pathwaySections = (pathway?.sections || [])
    .map((section) => ({
      ...section,
      learningSteps: section.steps.filter((step) =>
        ["content","video","acknowledgement","external_link"].includes(step.stepType) && isNativeLearningStep(step)),
      displaySteps: section.steps.filter((step) =>
        isNativeLearningStep(step) || Boolean(nativeApplicantStepRoute(step)) || step.stepType==="background_check")
    }))
    .filter((section) => section.displaySteps.length > 0);
  const learningItems = pathwaySections.flatMap((section) =>
    section.learningSteps.map((step) => ({ ...step, sectionKey: section.sectionKey }))
  );
  const completedLessons = learningItems.filter((step) => step.complete).length;
  const nextLesson = learningItems.find((step) => !step.complete && step.ownerKind === "applicant")
    || learningItems.find((step) => !step.complete);
  const applicationIntroComplete = Boolean(pathway?.sections.some((section) =>
    section.steps.some((step) => step.nativeRoute === "/me/application") &&
    section.steps.some((step) => step.stepType === "content" && step.complete)
  ));
  const doctrineIntroComplete = Boolean(pathway?.sections.some((section) =>
    section.steps.some((step) => step.nativeRoute === "/me/doctrine") &&
    section.steps.some((step) => step.stepType === "content" && step.complete)
  ));

  const nextAction = applicationIntroComplete && !applicationComplete
    ? { title: "Application for Ministerial Credentials", detail: "You've completed the introduction. Your application is ready to continue.", href: "/me/application", action: "Open application" }
    : doctrineIntroComplete && (doctrine?.canStart || doctrine?.attempt) && !doctrineComplete
      ? { title: "Your doctrinal assessment", detail: "Your preparation is complete. You choose when the three-hour assessment begins.", href: "/me/doctrine", action: "Open assessment" }
    : nextLesson
      ? { title: nextLesson.title, detail: "Continue with your next learning step.", href: applicantStepPath(nextLesson.sectionKey, nextLesson.stepKey), action: "Continue learning" }
    : !applicationComplete
      ? { title: "Application for Ministerial Credentials", detail: "Tell us more about your ministry and experience.", href: "/me/application", action: "Continue application" }
      : !requiredUploadsComplete
        ? { title: "Upload your documents", detail: "Add the documents needed for your credentialing file.", href: "/me/uploads", action: "Upload documents" }
        : !referencesUnderway
          ? { title: "Invite your references", detail: "Provide the contacts who will submit your ministerial references.", href: "/me/references", action: "Add references" }
          : doctrine?.canStart && !doctrineComplete
            ? { title: "Your doctrinal assessment", detail: "Continue when you're ready to complete the assessment.", href: "/me/doctrine", action: "View assessment" }
            : background?.status === "requested"
              ? { title: "Your background check", detail: "Your regional credentialing office has requested your background check.", href: "#applicant-background-check", action: "View instructions" }
              : null;

  return (
    <div className="wrap page-shell page-standard applicant-home-page">
      <header className="page-header applicant-welcome">
        <p className="eyebrow">My credentialing pathway</p>
        <h1>Welcome, {context.name}.</h1>
        <p className="lede">We're glad you're here. Your lessons and requirements are all in one place, so you can keep moving forward at your own pace.</p>
      </header>
      {error && <div className="errors">{error}</div>}
      {backgroundNotice && <div className="ok">{backgroundNotice}</div>}

      <section className="applicant-next-card" aria-labelledby="applicant-next-title">
        <div>
          <p className="eyebrow">Your next step</p>
          <h2 id="applicant-next-title">{nextAction?.title || "You're making progress."}</h2>
          <p>{nextAction?.detail || "You've completed the available steps for now. Your credentialing team will be in touch if anything else is needed."}</p>
        </div>
        {nextAction && <Link className="btn btn-primary applicant-next-action" to={nextAction.href}>{nextAction.action}<span aria-hidden="true"> →</span></Link>}
      </section>

      {pathwaySections.length > 0
        ? <section className="applicant-learning-group" aria-labelledby="applicant-learning-heading">
          <div className="applicant-group-heading">
            <div>
              <p className="eyebrow">One journey, step by step</p>
              <h2 id="applicant-learning-heading">Your credentialing pathway</h2>
            </div>
            {learningItems.length>0&&<span className="applicant-learning-counter">{completedLessons} of {learningItems.length} learning activities completed</span>}
          </div>
          {learningItems.length>0&&<progress className="applicant-learning-progress"
            value={completedLessons} max={learningItems.length} aria-label="Learning activities completed"/>}
          <div className="applicant-learning-list">
            {pathwaySections.map((section) => <section className="card applicant-learning-section" key={section.sectionKey}>
              <div className="applicant-learning-header">
                <h3>{section.title}</h3>
                {section.description && <p>{section.description}</p>}
              </div>
              <div className="applicant-lesson-list">
                {section.displaySteps.map((step,index)=>{
                  const nativeRoute = nativeApplicantStepRoute(step);
                  const isNext = nextLesson?.sectionKey===section.sectionKey && nextLesson.stepKey===step.stepKey;
                  const isBackground = step.stepType==="background_check";
                  const sitStatus = !applicationComplete ? "Available after application submission"
                    : sitWaiver?.status==="not_applicable" ? "Not applicable"
                    : sitWaiver?.status==="national_approved" ? "Approved"
                    : sitWaiver?.status==="submitted" ? "Submitted for regional review"
                    : sitWaiver?.status==="national_pending" ? "Awaiting national review"
                    : sitWaiver?.status==="draft" ? "Application in progress"
                    : sitWaiver?.status?.includes("not_approved") ? "Regional follow-up"
                    : "Check eligibility";
                  const waiverComplete = sitWaiver?.status==="not_applicable"||sitWaiver?.status==="national_approved";
                  const workflow = isBackground
                    ? {blocked:false,complete:backgroundComplete,status:backgroundStatus(background),action:"View instructions"}
                    : step.stepType==="payment"&&step.stepKey==="application_fee"
                    ? {blocked:!applicationComplete,complete:fee?.status==="verified"||step.complete,
                        status:!applicationComplete?"After application submission":fee?.status==="verified"?"Verified":fee?.status==="reported"?"Payment reported · awaiting verification":
                          fee?.status==="needs_follow_up"?"Needs payment follow-up":"Payment not reported",
                        action:fee?.status==="verified"?"Review payment":"Payment details"}
                    : nativeRoute==="/me/application"
                    ? {blocked:false,complete:applicationComplete,status:applicationComplete?"Submitted":"Application form",action:applicationComplete?"Review":"Start application"}
                    : nativeRoute==="/me/uploads"
                    ? {blocked:!applicationComplete,complete:requiredUploadsComplete,
                        status:!applicationComplete?"After application submission":`${uploadKinds.size} of ${uploadLabels.length} documents uploaded`,
                        action:requiredUploadsComplete?"Review uploads":"Upload documents"}
                    : nativeRoute==="/me/references"
                    ? {blocked:!applicationComplete||!requiredUploadsComplete,complete:referenceComplete,
                        status:!applicationComplete?"After application submission":!requiredUploadsComplete?"After required uploads":
                          referenceComplete?"References complete":references?.status==="in_progress"?`${coreComplete} of 3 references completed`:"Not sent",
                        action:referenceComplete||referencesUnderway?"View reference progress":"Add references"}
                    : nativeRoute==="/me/doctrine"
                    ? {blocked:!(doctrine?.canStart||doctrine?.attempt),complete:doctrineComplete,
                        status:doctrine?.attempt?doctrineStatus(doctrine):doctrine?.canStart?"Ready to begin":"Opens after references are underway",
                        action:doctrine?.attempt?"View assessment":"Begin assessment"}
                    : nativeRoute==="/me/sit-waiver"
                    ? {blocked:!applicationComplete,complete:waiverComplete,
                        status:sitStatus,action:waiverComplete?"Review":"Check eligibility"}
                    : nativeRoute
                    ? {blocked:false,complete:step.complete,status:step.complete?"Completed":"Available",action:"Open"}
                    : null;
                  const complete = Boolean(workflow?.complete||(!workflow&&step.complete));
                  const action = workflow?.action||(step.complete?"Review":isNext?"Continue":"Open lesson");
                  const description = nativeRoute==="/me/references"&&references?.denominationRequired
                    ? references.denominationSubmitted?"Additional denomination verification received":"Additional denomination verification required"
                    : nativeRoute==="/me/uploads"&&applicationComplete&&!requiredUploadsComplete
                      ? uploadLabels.filter((item)=>!uploadKinds.has(item.kind)).map((item)=>item.label).join(" · ")
                      : undefined;
                  const content = <>
                    <span className="applicant-lesson-icon" aria-hidden="true">{complete?"✓":index+1}</span>
                    <span className="applicant-lesson-name">
                      <strong>{step.title}</strong>
                      <small>{workflow?.status||(step.complete?"Completed":isNext?"Up next":"Ready to explore")}</small>
                      {description&&<small className="applicant-lesson-description">{description}</small>}
                    </span>
                    <span className="applicant-lesson-link" aria-hidden="true">{workflow?.blocked?"Not yet available":action}{!workflow?.blocked&&<span> →</span>}</span>
                  </>;
                  const className="applicant-lesson-row"+(complete?" completed":"")+(isNext?" next":"")+(workflow?.blocked?" blocked":"");
                  if(isBackground) return <details id="applicant-background-check" className="applicant-workflow-details" key={step.stepKey}>
                    <summary className={className}>{content}</summary>
                    <div className="applicant-workflow-details-body">
                      <p>Your regional credentialing office initiates the check through its approved provider. The provider may email you directly.</p>
                      {background?.status==="requested"&&<>
                        <p><strong>Check requested through {background.providerName||"the regional provider"}.</strong></p>
                        <p>{background.instructions||"Watch for an email from the background-check provider and follow the instructions."}</p>
                        <p>{background.supportText||"If the email does not arrive, check your spam folder or contact the regional credentialing office."}</p>
                        <button className="btn btn-primary" type="button" disabled={backgroundBusy}
                          onClick={()=>void reportBackgroundComplete()}>{backgroundBusy?"Updating…":"I've completed my background check"}</button>
                      </>}
                      {background?.status==="applicant_reported_complete"&&<p>Your completion was reported. The regional team will review the provider's results.</p>}
                      {(background?.status==="report_received"||background?.status==="follow_up_required")&&<p>The report is under review by the regional credentialing team. No further action is needed unless they contact you.</p>}
                      {backgroundComplete&&<p>Completed by your regional credentialing team.</p>}
                      {(!background||background.status==="not_requested")&&<p>No action is needed yet. Your regional office will initiate the check when appropriate.</p>}
                    </div>
                  </details>;
                  return workflow?.blocked
                    ? <div className={className} key={step.stepKey} aria-label={step.title+": "+workflow.status}>{content}</div>
                    : <Link className={className} key={step.stepKey}
                        to={nativeRoute||applicantStepPath(section.sectionKey,step.stepKey)}
                        aria-label={action+": "+step.title}>{content}</Link>;
                })}
              </div>
            </section>)}
          </div>
          {context.divorceRemarriage.length>0&&<aside className="applicant-private-review">
            <h3>Regional review</h3>
            <p>Your regional credentialing team will coordinate any required divorce and remarriage review as part of this same pathway.</p>
            {context.divorceRemarriage.map((item)=><p key={item.caseId}>
              {item.subjectType==="applicant"?"Applicant":"Spouse"} review: <strong>{item.status}</strong>
            </p>)}
          </aside>}
        </section>
        : <div className="errors" role="alert">Your credentialing pathway could not be loaded. Please refresh the page or contact your regional credentialing office.</div>}

    </div>
  );
}
