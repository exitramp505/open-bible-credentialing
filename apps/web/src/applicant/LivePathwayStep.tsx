import { publicPathwayTitle } from "@shared/public-labels.js";
import ApplicantStepNavigation from "../components/ApplicantStepNavigation";
import ApplicantPageHeader from "../components/ApplicantPageHeader";
import {useEffect,useMemo,useRef,useState} from "react";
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
import ApplicantLessonQuiz from "./ApplicantLessonQuiz";
import {isOrientationQuizStep,orientationPrerequisite} from "@shared/orientation-quiz-steps.js";
import UniquelyYouReport from "./UniquelyYouReport";
import {STATEMENT_REFLECTION_PROMPTS,isStatementReflectionStep,validStatementReflection} from "@shared/statement-reflection-prompts.js";
import {getApplicantStatementReflection,saveApplicantStatementReflection} from "../lib/statementReflections";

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
  const [reflectionText,setReflectionText]=useState("");
  const [reflectionQuestions,setReflectionQuestions]=useState("");
  const [reflectionLoaded,setReflectionLoaded]=useState(false);
  const [reflectionStatus,setReflectionStatus]=useState<"idle"|"saving"|"saved"|"error">("idle");
  const [reflectionError,setReflectionError]=useState("");
  const reflectionQueue=useRef<Promise<void>>(Promise.resolve());
  const autosaveSequence=useRef(0);
  const requiresReflection=isStatementReflectionStep(sectionKey,stepKey);
  const isUniquelyYou=sectionKey==="information_forms"&&stepKey==="uniquely_you";

  useEffect(()=>{setCompletedNow(false);setCompletionNotice("");},[sectionKey,stepKey]);

  useEffect(()=>{
    let active=true;
    autosaveSequence.current+=1;
    setReflectionLoaded(false);setReflectionText("");setReflectionQuestions("");
    setReflectionStatus("idle");setReflectionError("");
    if(!requiresReflection)return()=>{active=false;};
    void getApplicantStatementReflection(stepKey).then((draft)=>{
      if(!active)return;
      setReflectionText(draft.reflection||"");setReflectionQuestions(draft.questions||"");
      setReflectionLoaded(true);
      setReflectionStatus("saved");
    }).catch((err)=>{
      if(!active)return;
      setReflectionError(err instanceof Error?err.message:"Could not load your saved response.");
    });
    return()=>{active=false;};
  },[stepKey,requiresReflection]);

  useEffect(()=>{
    if(!requiresReflection||!reflectionLoaded||busy)return;
    const current=++autosaveSequence.current;
    const timer=window.setTimeout(()=>{
      reflectionQueue.current=reflectionQueue.current.catch(()=>undefined).then(async()=>{
        if(current===autosaveSequence.current)setReflectionStatus("saving");
        await saveApplicantStatementReflection(stepKey,reflectionText,reflectionQuestions);
        if(current===autosaveSequence.current){setReflectionStatus("saved");setReflectionError("");}
      }).catch(err=>{
        if(current===autosaveSequence.current){
          setReflectionStatus("error");
          setReflectionError(err instanceof Error?err.message:"Automatic saving failed.");
        }
      });
    },800);
    return()=>window.clearTimeout(timer);
  },[requiresReflection,reflectionLoaded,stepKey,reflectionText,reflectionQuestions,busy]);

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
  const quizRequired=isOrientationQuizStep(sectionKey,stepKey);
  const prerequisite=section?orientationPrerequisite(section,stepKey):null;
  const lessonSteps=section?.steps.filter(isNativeLearningStep)||[];
  const currentComplete=Boolean(step?.complete||completedNow);
  const profileUrl=step?.externalUrl || String(step?.blocks.find(block=>block.blockType==="link")?.content.url||"");
  const nextIsDoctrine=next?.route==="/me/doctrine";
  const doctrineAccessible=Boolean(doctrine?.canStart||doctrine?.attempt);
  const canContinue=Boolean(next&&!nextIsDoctrine||nextIsDoctrine&&doctrineAccessible);
  const nextLabel=next?.route==="/me/application"?"Open credentialing application"
    :nextIsDoctrine?"Open doctrinal assessment"
    :next?.route==="/me/uploads"?"Open document uploads"
    :next?.route==="/me/references"?"Open references"
    :next?.route==="/me/sit-waiver"?"Open waiver form"
    :next?.route==="/me/beneficiary"?"Open beneficiary form"
    :"Continue to next lesson";
  const buttonLabel=step?.blocks.find((block)=>block.blockType==="acknowledgement")?.content.buttonLabel;
  const manualCompletion=step&&!quizRequired?canManuallyCompletePathwayStep(step):false;
  const reflectionPrompt=requiresReflection
    ? STATEMENT_REFLECTION_PROMPTS[stepKey as keyof typeof STATEMENT_REFLECTION_PROMPTS] : null;
  const responseReady=!requiresReflection||(reflectionLoaded&&validStatementReflection(reflectionText));
  const stillNeedsResponse=requiresReflection&&!responseReady;

  async function complete(){
    if(!step||!section)return;
    if(quizRequired){
      setError("Complete the lesson questions to continue.");
      return;
    }
    if(requiresReflection&&(!reflectionLoaded||!validStatementReflection(reflectionText))){
      setReflectionError("Please share a short response to the reading before continuing.");
      document.getElementById("statement-reflection")?.focus();
      return;
    }
    setBusy(true);setError("");setReflectionError("");
    try{
      if(requiresReflection){
        // Finish all in-flight autosaves before writing the final version.
        await reflectionQueue.current.catch(()=>undefined);
        await saveApplicantStatementReflection(step.stepKey,reflectionText,reflectionQuestions);
        setReflectionStatus("saved");
      }
      await completeApplicantPathwayStep(section.sectionKey,step.stepKey);
      setCompletedNow(true);
      if(next&&canContinue)navigate(next.route);
      else if(nextIsDoctrine)setCompletionNotice("Preparation completed. Your doctrinal assessment will open once your ministerial reference requests are underway.");
      else navigate("/me");
    }catch(err){setError(err instanceof Error?err.message:"Could not complete this step.");}
    finally{setBusy(false);}
  }

  function lessonPassed(){
    setCompletedNow(true);
    if(next&&canContinue)navigate(next.route);
    else navigate("/me");
  }

  if(!signedIn)return <Navigate to="/login" replace/>;
  if(loading)return <div className="wrap page-shell page-form"><p className="muted">Loading pathway content…</p></div>;
  if(!pathway||!section||!step||!isNativeLearningStep(step))return <div className="wrap page-shell page-form"><ApplicantPageHeader title={<>Pathway step</>}></ApplicantPageHeader><div className="errors">{error||"This pathway step is not available."}</div><Link className="btn btn-secondary" to="/me">Back to my pathway</Link></div>;

  if(prerequisite)return <div className="wrap page-shell page-form applicant-content-page">
    <ApplicantPageHeader title={<>Complete the previous lesson</>} eyebrow={publicPathwayTitle(section.title)}>
      <p className="lede">Finish the verification questions for {publicPathwayTitle(prerequisite.title)} before proceeding to this lesson.</p>
    </ApplicantPageHeader>
    <Link className="btn btn-primary" to={applicantStepPath(sectionKey,prerequisite.stepKey)}>
      Open {publicPathwayTitle(prerequisite.title)}
    </Link>
  </div>;

  return <div className="wrap page-shell page-form applicant-content-page">
    <ApplicantPageHeader title={isUniquelyYou?"Uniquely You Profiler":publicPathwayTitle(step.title)} eyebrow={publicPathwayTitle(section.title)}>
      {isUniquelyYou
        ? <p className="lede">Complete the profiler, upload the full report, and reflect on your results.</p>
        : step.description&&<p className="lede">{step.description}</p>}
    </ApplicantPageHeader>

    {error&&<div className="errors">{error}</div>}
    {completionNotice&&<div className="ok" role="status">{completionNotice}</div>}

    {!isUniquelyYou&&<details className="applicant-lesson-outline">
      <summary>In this section <span>{publicPathwayTitle(section.title)}</span></summary>
      <ApplicantStepNavigation label="Section lessons" current={lessonSteps.findIndex(item=>item.stepKey===stepKey)}
        items={lessonSteps.map(item=>({
          key:item.stepKey,title:publicPathwayTitle(item.title),complete:item.complete,
          locked:Boolean(orientationPrerequisite(section,item.stepKey))
        }))}
        onSelect={index=>{
          const chosen=lessonSteps[index];
          if(!chosen||orientationPrerequisite(section,chosen.stepKey))return;
          navigate(applicantStepPath(sectionKey,chosen.stepKey));
        }}/>
    </details>}
    {isUniquelyYou&&<UniquelyYouReport profileUrl={profileUrl}/>}
    {!isUniquelyYou&&<article className="card pathway-content-surface">
      <PathwayContentBlocks blocks={step.blocks}/>
      {quizRequired&&!currentComplete&&
        <ApplicantLessonQuiz sectionKey={sectionKey} stepKey={stepKey} onPassed={lessonPassed}/>}
      {quizRequired&&currentComplete&&<details className="pathway-quiz-review">
        <summary>Review lesson questions <small>Optional · Your earlier completion is preserved</small></summary>
        <ApplicantLessonQuiz sectionKey={sectionKey} stepKey={stepKey} onPassed={lessonPassed}/>
      </details>}
      {requiresReflection&&reflectionPrompt&&<section className="statement-reflection" aria-labelledby="statement-reflection-title">
        <p className="eyebrow">Your response</p>
        <h2 id="statement-reflection-title">A moment to reflect</h2>
        <p className="statement-reflection-intro">Share a thought from what you read. Your credentialing team can read this and follow up if needed.</p>
        <label htmlFor="statement-reflection">{reflectionPrompt}</label>
        <textarea id="statement-reflection" rows={4} maxLength={4000}
          value={reflectionText} disabled={!reflectionLoaded||busy}
          onChange={event=>{setReflectionText(event.target.value);setReflectionError("");setReflectionStatus("idle");}}
          placeholder="Write a short reflection in your own words…" aria-required="true"
          aria-invalid={Boolean(reflectionError&&!responseReady)}/>
        <label htmlFor="statement-questions">Questions or concerns you'd like to discuss <span className="muted">(optional)</span></label>
        <textarea id="statement-questions" rows={2} maxLength={2500}
          value={reflectionQuestions} disabled={!reflectionLoaded||busy}
          onChange={event=>{setReflectionQuestions(event.target.value);setReflectionStatus("idle");}}
          placeholder="Leave blank if you don't have any."/>
        <div className="statement-reflection-meta" role="status" aria-live="polite">
          {!reflectionLoaded&&!reflectionError?"Loading your response…"
            :reflectionStatus==="saving"?"Saving…"
            :reflectionStatus==="saved"?"Saved automatically"
            :reflectionStatus==="error"?"Automatic save needs attention"
            :reflectionText||reflectionQuestions?"Saving as you write…":"Your response saves automatically"}
        </div>
        {reflectionError&&<p className="statement-reflection-error" role="alert">{reflectionError}</p>}
      </section>}
      {step.stepKey==="application_fee"&&step.stepType==="payment"
        ? <ApplicantApplicationFee paymentUrl={step.externalUrl}/>
        : step.externalUrl&&!/jotform\.com/i.test(step.externalUrl)&&<p className="pathway-content-link"><a className="btn btn-secondary" href={step.externalUrl} target="_blank" rel="noreferrer">{pathwayStepActionLabel(step)}</a></p>}
    </article>}

    {!isUniquelyYou&&(!quizRequired||currentComplete)&&!(step.stepKey==="application_fee"&&step.stepType==="payment")&&<div className="pathway-content-completion">
      <div className="pathway-next-explanation">
        {currentComplete&&!stillNeedsResponse
          ? <span className="inline-status complete">Completed</span>
          : manualCompletion
            ? <strong>{requiresReflection?"Your reflection completes this reading."
              :next?.route==="/me/application"?"Ready to begin your application?"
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
      {manualCompletion&&(!currentComplete||stillNeedsResponse)
        ? <button className="btn btn-primary" type="button" disabled={busy||requiresReflection&&!reflectionLoaded} onClick={()=>void complete()}>
            {busy?"Saving…":requiresReflection?"Save response & continue":next?.route==="/me/application"?"I've read this — start my application"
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
