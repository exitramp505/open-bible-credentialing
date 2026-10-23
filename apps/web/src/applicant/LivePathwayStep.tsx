import ApplicantStepNavigation from "../components/ApplicantStepNavigation";
import ApplicantPageHeader from "../components/ApplicantPageHeader";
import {useEffect,useMemo,useState} from "react";
import {nextApplicantPathwayAction} from "@shared/pathway-navigation.js";
import {Link,Navigate,useNavigate,useParams} from "react-router-dom";
import {
  canManuallyCompletePathwayStep,
  completeApplicantPathwayStep,
  getApplicantPathway,
  applicantStepPath,
  isNativeLearningStep,
  pathwayStepActionLabel,
  type ApplicantPathway
} from "../lib/applicantPathway";
import {getLiveAuthSession} from "../lib/liveApplicant";
import {getApplicantDoctrineContext,type ApplicantDoctrineContext} from "../lib/doctrine";
import PathwayContentBlocks from "../components/PathwayContentBlocks";
import ApplicantApplicationFee from "./ApplicantApplicationFee";

function text(value:unknown){return String(value||"");}

export default function LivePathwayStep(){
  const {sectionKey="",stepKey=""}=useParams();
  const navigate=useNavigate();
  const [pathway,setPathway]=useState<ApplicantPathway|null>(null);
  const [signedIn,setSignedIn]=useState(true);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [completedNow,setCompletedNow]=useState(false);
  const [doctrine,setDoctrine]=useState<ApplicantDoctrineContext|null>(null);
  const [doctrineReadinessChecked,setDoctrineReadinessChecked]=useState(false);
  const [completionNotice,setCompletionNotice]=useState("");

  useEffect(()=>{setCompletedNow(false);setCompletionNotice("");},[sectionKey,stepKey]);

  useEffect(()=>{let current=true;void (async()=>{
    try{
      const auth=await getLiveAuthSession();
      if(!current)return;
      if(!auth){setSignedIn(false);return;}
      const next=await getApplicantPathway();
      if(current)setPathway(next);
      if(sectionKey==="doctrine"){
        try {
          const state=await getApplicantDoctrineContext();
          if(current)setDoctrine(state);
        } catch {
          // The assessment page enforces eligibility too. If we cannot check,
          // keep the start action unavailable rather than implying it is ready.
          if(current)setDoctrine(null);
        } finally {
          if(current)setDoctrineReadinessChecked(true);
        }
      } else if(current) {
        setDoctrine(null);
        setDoctrineReadinessChecked(false);
      }
    }catch(err){if(current)setError(err instanceof Error?err.message:"Could not load this pathway step.");}
    finally{if(current)setLoading(false);}
  })();return()=>{current=false;};},[sectionKey,stepKey]);

  const section=useMemo(()=>pathway?.sections.find((item)=>item.sectionKey===sectionKey)||null,[pathway,sectionKey]);
  const step=useMemo(()=>section?.steps.find((item)=>item.stepKey===stepKey)||null,[section,stepKey]);
  const next=pathway&&step?nextApplicantPathwayAction(pathway,sectionKey,stepKey):null;
  const currentComplete=Boolean(step?.complete||completedNow);
  const nextIsDoctrine=next?.route==="/me/doctrine";
  const doctrineAccessible=Boolean(doctrine?.canStart||doctrine?.attempt);
  const canContinue=Boolean(next&&!nextIsDoctrine||nextIsDoctrine&&doctrineAccessible);
  const nextLabel=next?.route==="/me/application"?"Open credentialing application"
    :nextIsDoctrine?"Open doctrinal assessment"
    :next?.route==="/me/uploads"?"Open document uploads"
    :next?.route==="/me/references"?"Open references"
    :next?.route==="/me/sit-waiver"?"Open waiver form"
    :"Continue to next lesson";
  const buttonLabel=step?.blocks.find((block)=>block.blockType==="acknowledgement")?.content.buttonLabel;
  const manualCompletion=step?canManuallyCompletePathwayStep(step):false;

  async function complete(){
    if(!step||!section)return;
    setBusy(true);setError("");
    try{
      await completeApplicantPathwayStep(section.sectionKey,step.stepKey);
      setCompletedNow(true);
      if(next&&canContinue)navigate(next.route);
      else if(nextIsDoctrine)setCompletionNotice("Preparation completed. Your doctrinal assessment will open once your ministerial reference requests are underway.");
      else navigate("/me");
    }catch(err){setError(err instanceof Error?err.message:"Could not complete this step.");}
    finally{setBusy(false);}
  }

  if(!signedIn)return <Navigate to="/login" replace/>;
  if(loading)return <div className="wrap page-shell page-form"><p className="muted">Loading pathway content…</p></div>;
  if(!pathway||!section||!step||!isNativeLearningStep(step))return <div className="wrap page-shell page-form"><ApplicantPageHeader title={<>Pathway step</>}></ApplicantPageHeader><div className="errors">{error||"This pathway step is not available."}</div><Link className="btn btn-secondary" to="/me">Back to my pathway</Link></div>;

  return <div className="wrap page-shell page-form applicant-content-page">
    <ApplicantPageHeader title={step.title} eyebrow={section.title}>
      {step.description&&<p className="lede">{step.description}</p>}
    </ApplicantPageHeader>

    {error&&<div className="errors">{error}</div>}
    {completionNotice&&<div className="ok" role="status">{completionNotice}</div>}

    <details className="applicant-lesson-outline">
      <summary>In this section <span>{section.title}</span></summary>
      <ApplicantStepNavigation label="Section lessons" current={section.steps.filter(isNativeLearningStep).findIndex((item) => item.stepKey === stepKey)}
        items={section.steps.filter(isNativeLearningStep).map((item) => ({ key: item.stepKey, title: item.title, complete: item.complete }))}
        onSelect={(index) => navigate(applicantStepPath(sectionKey, section.steps.filter(isNativeLearningStep)[index].stepKey))} />
    </details>
    <article className="card pathway-content-surface">
      <PathwayContentBlocks blocks={step.blocks}/>
      {step.stepKey==="application_fee"&&step.stepType==="payment"
        ? <ApplicantApplicationFee paymentUrl={step.externalUrl}/>
        : step.externalUrl&&<p className="pathway-content-link"><a className="btn btn-secondary" href={step.externalUrl} target="_blank" rel="noreferrer">{pathwayStepActionLabel(step)}</a></p>}
    </article>

    {!(step.stepKey==="application_fee"&&step.stepType==="payment")&&<div className="pathway-content-completion">
      <div className="pathway-next-explanation">
        {currentComplete
          ? <span className="inline-status complete">Introduction complete</span>
          : manualCompletion
            ? <strong>{next?.route==="/me/application"?"Ready to begin your application?"
              :nextIsDoctrine?"Ready for the doctrinal assessment?"
              :"Finished reading this step?"}</strong>
            : <span className="muted">This requirement is confirmed separately by your credentialing team.</span>}
        {nextIsDoctrine&&!doctrineAccessible
          ? <p className="muted" role="status">
              {doctrineReadinessChecked
                ? "The assessment opens after your ministerial reference requests are underway. Completing this preparation does not start the three-hour timer."
                : "Checking when your assessment will be available…"}
            </p>
          : next?.route==="/me/application"
            ? <p className="muted">Your application form is part of this pathway and saves your draft as you work.</p>
            : nextIsDoctrine
              ? <p className="muted">You'll review the assessment rules and choose when to start the three-hour timer.</p>
              : null}
      </div>
      {manualCompletion&&!currentComplete
        ? <button className="btn btn-primary" type="button" disabled={busy} onClick={()=>void complete()}>
            {busy?"Saving…":next?.route==="/me/application"?"I've read this — start my application"
              :nextIsDoctrine&&doctrineAccessible?"I've read this — go to assessment"
              :nextIsDoctrine?"Mark preparation complete"
              :text(buttonLabel)||"Mark complete & continue"}
          </button>
        : currentComplete&&canContinue&&next
          ? <Link className="btn btn-primary" to={next.route}>{nextLabel}</Link>
          : <Link className="btn btn-secondary" to="/me">Back to my pathway</Link>}
    </div>}
  </div>;
}
