import { applicantNextAction } from "@shared/applicant-home-next-action.js";
import { publicPathwayTitle } from "@shared/public-labels.js";
import ApplicantFeedback from "../components/ApplicantFeedback";
import { useEffect, useMemo, useState } from "react";
import {applicantOverallProgress,applicantProgressForStep,applicantSectionProgress,sectionOpensByDefault} from "@shared/applicant-home-progress.js";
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
import {getApplicantUniquelyYou,type UniquelyYouRecord} from "../lib/uniquelyYou";
import {nativeApplicantStepRoute} from "@shared/pathway-navigation.js";
import {isOrientationQuizStep,ORIENTATION_QUIZ_SECTIONS} from "@shared/orientation-quiz-steps.js";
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
  const [uniquelyYou,setUniquelyYou] = useState<UniquelyYouRecord|null>(null);
  const [sectionChoices,setSectionChoices] = useState<Record<string,{open:boolean;doneWhenToggled:boolean}>>({});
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
        if(next.workflowState==="on_hold")return;
        setBackground(await getApplicantBackgroundCheck());
        const assignedPathway=await getApplicantPathway();
        setPathway(assignedPathway);
        if(assignedPathway?.sections.some(section=>section.steps.some(step=>step.stepKey==="uniquely_you"))){
          setUniquelyYou(await getApplicantUniquelyYou());
        }
        setFee(await getApplicantApplicationFeeStatus());
        if (next.applicationFormStatus === "submitted") {
          setUploads(await listLiveUploads(next));
          setReferences(await getApplicantReferenceContext());
          setDoctrine(await getApplicantDoctrineContext());
          setSitWaiver(await getApplicantSitWaiver());
        }
      } catch (err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load your pathway.");
      } finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, []);

  // A manual expansion lasts only until this dashboard unmounts. Old session
  // preferences must not reopen finished categories on a later visit.
  function toggleSection(key:string,expanded:boolean,allDone:boolean){
    setSectionChoices(choices=>({...choices,[key]:{open:!expanded,doneWhenToggled:allDone}}));
  }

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
  if(context.workflowState==="on_hold")return <div className="wrap page-shell page-standard applicant-home-page">
    <header className="page-header applicant-welcome">
      <p className="eyebrow">My credentialing pathway</p>
      <h1>Welcome, {context.name}.</h1>
    </header>
    <section className="card" role="status">
      <h2>Your pathway is on hold</h2>
      <p>Your credentialing office has paused your application. Your completed lessons, answers, and documents are saved. There is nothing you need to submit right now.</p>
      <p className="muted">The credentialing team will let you know when your pathway resumes.</p>
    </section>
  </div>;


  const applicationComplete = context.applicationFormStatus === "submitted";
  const requiredUploadsComplete = uploadLabels.filter((item) => item.required).every((item) => uploadKinds.has(item.kind));
  const referenceComplete = references?.status === "completed";
  const coreComplete = references?.submittedCoreCount || 0;
  const referencesUnderway = references?.status === "in_progress" || references?.status === "completed";
  const doctrineComplete = doctrine?.attempt?.status === "completed" && ["met_requirement", "resolved_after_red"].includes(doctrine.attempt.resultCode);
  const backgroundComplete = background?.status === "complete";
  const doctrineSubmitted=Boolean(doctrineComplete||["awaiting_grading","grading_in_progress","referred_to_red"].includes(doctrine?.attempt?.status||""));
  const progressState={
    applicationSubmitted:applicationComplete,uploadsComplete:requiredUploadsComplete,
    referencesUnderway,referencesComplete:referenceComplete&&(!references?.denominationRequired||!!references.denominationSubmitted),
    doctrineSubmitted,doctrineComplete,doctrineAvailable:Boolean(doctrine?.canStart||doctrine?.attempt?.status==="in_progress"||doctrine?.attempt?.status==="retake_authorized"),sitStatus:sitWaiver?.status||"not_started",
    feeStatus:fee?.status||"not_reported",backgroundStatus:background?.status||"not_requested",
    uniquelyYouSubmitted:uniquelyYou?.status==="submitted"
  };
  // One ordered pathway. Lessons and application requirements live in the
  // same regional Pathway Builder sequence, not in competing checklists.
  const pathwaySections = (pathway?.sections || [])
    .map((section) => ({
      ...section,
      displaySteps: section.steps.filter((step) =>
        isNativeLearningStep(step) || Boolean(nativeApplicantStepRoute(step)) || step.stepType==="background_check")
    }))
    .filter((section) => section.displaySteps.length > 0);
  const nextAction = error ? null : applicantNextAction(pathwaySections,progressState);
  const nextLesson = nextAction ? {sectionKey:nextAction.sectionKey,stepKey:nextAction.stepKey} : null;

  const progress=applicantOverallProgress(pathwaySections,progressState);
  const sectionSummaries=pathwaySections.map(section=>({...section,
    progress:applicantSectionProgress(section.displaySteps,progressState)}));
  const nextActionSection=nextAction?sectionSummaries.find(section=>
    section.displaySteps.some(step=>{
      const href=nativeApplicantStepRoute(step)||applicantStepPath(section.sectionKey,step.stepKey);
      return href===nextAction.href||(nextAction.href==="#applicant-background-check"&&step.stepType==="background_check");
    }))?.sectionKey:undefined;
  const activeSection=nextActionSection
    ||sectionSummaries.find(section=>section.progress.total>0&&!section.progress.allDone)?.sectionKey
    ||sectionSummaries.find(section=>!section.progress.allDone)?.sectionKey||null;

  return (
    <div className="wrap page-shell page-standard applicant-home-page">
      <header className="page-header applicant-welcome">
        <p className="eyebrow">My credentialing pathway</p>
        <h1>Welcome, {context.name}.</h1>
      </header>
      {error&&<ApplicantFeedback error>{error}</ApplicantFeedback>}
      {backgroundNotice&&<ApplicantFeedback>{backgroundNotice}</ApplicantFeedback>}

      <section className="applicant-overview" aria-label="Your progress and next step">
        {!error&&<div className="applicant-overview-progress">
          <div className="applicant-overview-progress-head">
            <span>Your progress</span>
            <strong>{progress.percentage}% <span>of your steps done</span></strong>
          </div>
          <progress className="applicant-overview-progress-bar" value={progress.percentage} max={100}
            aria-label="Your applicant steps done" aria-valuetext={`${progress.done} of ${progress.total} applicant steps done; staff approval is separate`}/>
        </div>}
        <div className="applicant-next-card" aria-labelledby="applicant-next-title">
          <div>
            <p className="eyebrow">{nextAction?"Up next":"Status"}</p>
            <h2 id="applicant-next-title">{publicPathwayTitle(nextAction?.title||(error?"Progress unavailable":progress.done<progress.total?"Waiting for your next step":"You’re up to date"))}</h2>
            {(nextAction?.detail||!nextAction)&&<p>{nextAction?.detail||(error?"Please refresh to load your latest progress.":"No action is needed right now. Your credentialing team will contact you about next steps.")}</p>}
          </div>
          {nextAction&&<Link className="btn btn-primary applicant-next-action" to={nextAction.href}
            onClick={()=>{
              if(nextAction.href==="#applicant-background-check"&&nextActionSection){
                const section=sectionSummaries.find(item=>item.sectionKey===nextActionSection);
                if(section){
                  toggleSection(section.sectionKey,false,section.progress.allDone);
                  requestAnimationFrame(()=>{
                    const details=document.getElementById("applicant-background-check") as HTMLDetailsElement|null;
                    if(details){details.open=true;details.querySelector("summary")?.focus();details.scrollIntoView({block:"nearest"});}
                  });
                }
              }
            }}>{nextAction.action}<span aria-hidden="true"> →</span></Link>}
        </div>
      </section>

      {pathwaySections.length > 0
        ? <section className="applicant-learning-group" aria-labelledby="applicant-learning-heading">
          <div className="applicant-group-heading">
            <div>
              <h2 id="applicant-learning-heading">Your pathway</h2>
            </div>
          </div>
          <div className="applicant-learning-list">
            {sectionSummaries.map((section)=>{
              const expanded=sectionOpensByDefault(section.sectionKey,activeSection,section.progress,sectionChoices[section.sectionKey]);
              const done=section.progress.allDone;
              const summary=section.progress.total===0?"View requirements":section.progress.allFinished?(ORIENTATION_QUIZ_SECTIONS[section.sectionKey]?"Completed · Lessons and quizzes available to review":"Completed")
                :done?"Submitted · Awaiting review":`${section.progress.done} of ${section.progress.total} done`;
              const panelId="applicant-section-"+section.sectionKey.replace(/[^a-z0-9_-]/gi,"-");
              return <section className={"card applicant-learning-section"+(done?" section-done":"")} key={section.sectionKey}>
                <button type="button" className="applicant-learning-header applicant-learning-toggle"
                  aria-expanded={expanded} aria-controls={panelId}
                  onClick={()=>toggleSection(section.sectionKey,expanded,done)}>
                  <span className={"applicant-section-mark"+(section.progress.allFinished?" is-done":"")} aria-hidden="true">{section.progress.allFinished?"✓":done?"↗":""}</span>
                  <span className="applicant-section-info">
                    <h3>{publicPathwayTitle(section.title)}</h3>
                    <small>{summary}</small>
                  </span>
                  <span className={"applicant-section-chevron"+(expanded?" expanded":"")} aria-hidden="true">⌄</span>
                </button>
                <div className="applicant-lesson-list" id={panelId} hidden={!expanded}>
                {section.displaySteps.map((step,index)=>{
                  const nativeRoute = nativeApplicantStepRoute(step);
                  const isNext = nextLesson?.sectionKey===section.sectionKey && nextLesson.stepKey===step.stepKey;
                  const isBackground = step.stepType==="background_check";
                  const sitStatus = !applicationComplete ? "Available after application submission"
                    : sitWaiver?.status==="not_applicable" ? "Not applicable"
                    : sitWaiver?.status==="national_approved" ? "Approved"
                    : sitWaiver?.status==="submitted" ? "Submitted to National Office"
                    : sitWaiver?.status==="national_pending" ? "Awaiting National review"
                    : sitWaiver?.status==="draft" ? "Application in progress"
                    : sitWaiver?.status?.includes("not_approved") ? "National follow-up"
                    : "Check eligibility";
                  const waiverComplete = sitWaiver?.status==="not_applicable"||sitWaiver?.status==="national_approved";
                  const workflow = isBackground
                    ? {blocked:false,complete:backgroundComplete,status:backgroundStatus(background),action:"View instructions"}
                    : step.stepType==="payment"&&step.stepKey==="application_fee"
                    ? {blocked:!applicationComplete,complete:fee?.status==="verified",
                        status:!applicationComplete?"After application submission":fee?.status==="verified"?"Verified":fee?.status==="reported"?"Payment reported · awaiting verification":
                          fee?.status==="needs_follow_up"?"Needs payment follow-up":"Payment not reported",
                        action:fee?.status==="verified"?"Review payment":"Payment details"}
                    : nativeRoute==="/me/application"
                    ? {blocked:false,complete:false,status:applicationComplete?"Submitted":"Application form",action:applicationComplete?"Review":"Start application"}
                    : nativeRoute==="/me/uploads"
                    ? {blocked:!applicationComplete,complete:requiredUploadsComplete,
                        status:!applicationComplete?"After application submission":`${uploadKinds.size} of ${uploadLabels.length} documents uploaded`,
                        action:requiredUploadsComplete?"Review uploads":"Upload documents"}
                    : nativeRoute==="/me/references"
                    ? {blocked:!applicationComplete||!requiredUploadsComplete,complete:progressState.referencesComplete,
                        status:!applicationComplete?"After application submission":!requiredUploadsComplete?"After required uploads":
                          progressState.referencesComplete?"References complete":references?.status==="in_progress"?`${coreComplete} of 3 references completed`:"Not sent",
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
                  const complete = Boolean(workflow?.complete||(!workflow&&step.complete&&step.stepKey!=="uniquely_you"));
                  const stepProgress=applicantProgressForStep(step,progressState);
                  const submitted=!complete&&stepProgress.counted&&stepProgress.done;
                  const staffOwned=!["applicant","shared"].includes(step.ownerKind);
                  const action = staffOwned?"View details":workflow?.action||(complete?(isOrientationQuizStep(section.sectionKey,step.stepKey)?"Review lesson & quiz":"Review"):submitted?"Review submission":isNext?"Continue":"Open lesson");
                  const description = nativeRoute==="/me/references"&&references?.denominationRequired
                    ? references.denominationSubmitted?"Additional denomination verification received":"Additional denomination verification required"
                    : nativeRoute==="/me/uploads"&&applicationComplete&&!requiredUploadsComplete
                      ? uploadLabels.filter((item)=>!uploadKinds.has(item.kind)).map((item)=>item.label).join(" · ")
                      : undefined;
                  const content = <>
                    <span className="applicant-lesson-icon" aria-hidden="true">{complete?"✓":submitted?"↗":index+1}</span>
                    <span className="applicant-lesson-name">
                      <strong>{publicPathwayTitle(step.title)}</strong>
                      <small>{staffOwned?"Managed by your credentialing team":workflow?.status||(step.stepKey==="uniquely_you"&&submitted?"Submitted for review":complete?"Completed":isNext?"Up next":"Ready to explore")}</small>
                      {description&&<small className="applicant-lesson-description">{description}</small>}
                    </span>
                    <span className="applicant-lesson-link" aria-hidden="true">{workflow?.blocked?"Not yet available":action}{!workflow?.blocked&&<span> →</span>}</span>
                  </>;
                  const className="applicant-lesson-row"+(complete?" completed":submitted?" submitted":"")+(isNext?" next":"")+(workflow?.blocked?" blocked":"");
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
                    ? <div className={className} key={step.stepKey} aria-label={publicPathwayTitle(step.title)+": "+workflow.status}>{content}</div>
                    : <Link className={className} key={step.stepKey}
                        to={nativeRoute||applicantStepPath(section.sectionKey,step.stepKey)}>{content}</Link>;
                })}
              </div>
              </section>;
            })}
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
