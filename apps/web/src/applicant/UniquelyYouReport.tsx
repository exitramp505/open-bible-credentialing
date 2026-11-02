import {type ChangeEvent,type FormEvent,useEffect,useRef,useState} from "react";
import {
  deleteLiveDocument,getLiveApplicantContext,listLiveUploads,uploadLiveDocument,
  type ApplicantUpload,type LiveApplicantContext
} from "../lib/liveApplicant";
import {
  EMPTY_UNIQUELY_YOU_ANSWERS,getApplicantUniquelyYou,saveApplicantUniquelyYouDraft,
  submitApplicantUniquelyYou,validateUniquelyYou,
  type UniquelyYouAnswers
} from "../lib/uniquelyYou";

const MAX_BYTES=25*1024*1024;

export default function UniquelyYouReport({profileUrl}:{profileUrl:string}) {
  const [context,setContext]=useState<LiveApplicantContext|null>(null);
  const [report,setReport]=useState<ApplicantUpload|null>(null);
  const [answers,setAnswers]=useState<UniquelyYouAnswers>(EMPTY_UNIQUELY_YOU_ANSWERS);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState<"upload"|"remove"|null>(null);
  const [submitted,setSubmitted]=useState(false);
  const [submitting,setSubmitting]=useState(false);
  const [attempted,setAttempted]=useState(false);
  const [draftStatus,setDraftStatus]=useState<"idle"|"saving"|"saved"|"error">("idle");
  const [error,setError]=useState("");
  const [draftError,setDraftError]=useState("");
  const [ready,setReady]=useState(false);
  const savedSnapshot=useRef("");
  const saveQueue=useRef<Promise<void>>(Promise.resolve());
  const autosaveRevision=useRef(0);
  const autosaveTimer=useRef<number|null>(null);

  useEffect(()=>{
    let active=true;
    void (async()=>{
      try {
        const current=await getLiveApplicantContext();
        if(!current)throw new Error("Your credentialing file could not be found.");
        const [files,draft]=await Promise.all([listLiveUploads(current),getApplicantUniquelyYou()]);
        if(!active)return;
        const loadedAnswers:UniquelyYouAnswers = {
          discExpected:draft.discExpected||"",
          discSelf:draft.discSelf||"",
          primaryGifts:draft.primaryGifts||"",
          learned:draft.learned||""
        };
        savedSnapshot.current=JSON.stringify(loadedAnswers);
        setAnswers(loadedAnswers);
        setContext(current);
        setReport(files.find(item=>item.kind==="uniquely_you")||null);
        setSubmitted(draft.status==="submitted");
        setReady(true);
      }catch(err){
        if(active)setError(err instanceof Error?err.message:"Unable to open your profiler.");
      }finally{if(active)setLoading(false);}
    })();
    return()=>{
      active=false;
      if(autosaveTimer.current!==null)window.clearTimeout(autosaveTimer.current);
    };
  },[]);

  useEffect(()=>{
    if(!ready||submitted||submitting)return;
    const snapshot=JSON.stringify(answers);
    if(snapshot===savedSnapshot.current)return;
    const revision=++autosaveRevision.current;
    const timer=window.setTimeout(()=>{
      autosaveTimer.current=null;
      saveQueue.current=saveQueue.current.catch(()=>undefined).then(async()=>{
        if(revision===autosaveRevision.current)setDraftStatus("saving");
        await saveApplicantUniquelyYouDraft(answers);
        savedSnapshot.current=snapshot;
        if(revision===autosaveRevision.current){
          setDraftError("");setDraftStatus("saved");
        }
      }).catch(err=>{
        if(revision===autosaveRevision.current){
          setDraftStatus("error");
          setDraftError(err instanceof Error?err.message:"Your answers could not be saved.");
        }
      });
    },750);
    autosaveTimer.current=timer;
    return()=>{
      window.clearTimeout(timer);
      if(autosaveTimer.current===timer)autosaveTimer.current=null;
    };
  },[answers,ready,submitted,submitting]);

  async function upload(event:ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];
    event.target.value="";
    if(!file||!context||busy||submitted)return;
    if(!/\.pdf$/i.test(file.name)||file.size===0){
      setError("Choose your complete Full Report PDF.");
      return;
    }
    if(file.size>MAX_BYTES){setError("The PDF must be 25 MB or smaller.");return;}
    setBusy("upload");setError("");
    try{
      const files=await uploadLiveDocument(context,"uniquely_you",file);
      setReport(files.find(item=>item.kind==="uniquely_you")||null);
    }catch(err){setError(err instanceof Error?err.message:"Unable to upload the report. Try again.");}
    finally{setBusy(null);}
  }

  async function remove(){
    if(!context||!report||busy||submitted)return;
    setBusy("remove");setError("");
    try{
      const files=await deleteLiveDocument(context,report.name);
      setReport(files.find(item=>item.kind==="uniquely_you")||null);
    }catch(err){setError(err instanceof Error?err.message:"Could not remove the report.");}
    finally{setBusy(null);}
  }

  function update(field:keyof UniquelyYouAnswers,value:string){
    setAnswers(previous=>({...previous,[field]:value}));
    setDraftStatus("idle");setDraftError("");setError("");
  }

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!context||!report||submitting||submitted)return;
    setAttempted(true);
    const invalid=validateUniquelyYou(answers);
    if(Object.values(invalid).some(Boolean)){
      setError("Please complete all four questions before submitting.");
      return;
    }
    setError("");
    setSubmitting(true);
    if(autosaveTimer.current!==null){
      window.clearTimeout(autosaveTimer.current);
      autosaveTimer.current=null;
    }
    try{
      await saveQueue.current.catch(()=>undefined);
      await submitApplicantUniquelyYou(answers);
      setSubmitted(true);
      setDraftError("");setDraftStatus("idle");
      window.scrollTo({top:0,behavior:"smooth"});
    }catch(err){
      setError(err instanceof Error?err.message:"Couldn't submit your answers. Please try again.");
    }finally{setSubmitting(false);}
  }

  if(loading)return <article className="card profiler-report"><p className="muted">Loading your profiler…</p></article>;
  if(!ready)return <article className="card profiler-report"><p className="errors" role="alert">{error||"Your profiler is temporarily unavailable."}</p></article>;
  if(submitted)return <article className="card profiler-report profiler-done" aria-label="Uniquely You submission">
    <strong className="profiler-done-title">✓ Report and reflection received</strong>
    <p>Your credentialing team will review your submission.</p>
  </article>;

  const invalid=attempted?validateUniquelyYou(answers):null;
  const inputDisabled=Boolean(submitting||busy);
  return <article className="card profiler-report" aria-label="Uniquely You profiler">
    {error&&<div className="errors" role="alert">{error}</div>}

    <section className="profiler-part">
      <p className="profiler-part-label">STEP 1</p>
      <h2>Complete the profiler</h2>
      <p>Take the spiritual gifts and DISC questionnaires on the Uniquely You website.</p>
      {profileUrl
        ? <a className="btn btn-secondary" href={profileUrl} target="_blank" rel="noopener noreferrer">Open Uniquely You</a>
        : <p className="errors">The assessment link is unavailable. Contact your credentialing team.</p>}
    </section>

    <section className="profiler-part" aria-labelledby="profiler-upload-title">
      <p className="profiler-part-label">STEP 2</p>
      <h2 id="profiler-upload-title">Upload your full report</h2>
      {report
        ? <div className="profiler-received">
            <strong>✓ PDF uploaded</strong>
            <div className="profiler-upload-controls">
              <label className="btn btn-secondary upload-trigger">
                {busy==="upload"?"Uploading…":"Replace PDF"}
                <input className="file-input-hidden" type="file" accept=".pdf,application/pdf"
                  aria-label="Replace Uniquely You Full Report PDF"
                  disabled={inputDisabled} onChange={(event)=>void upload(event)}/>
              </label>
              <button type="button" className="link" disabled={inputDisabled}
                onClick={()=>void remove()}>{busy==="remove"?"Removing…":"Remove"}</button>
            </div>
          </div>
        : <>
            <p>In <strong>My Account</strong>, select your completed profile, then choose <strong>Actions → Download Report → Full Report</strong>.</p>
            <div className="profiler-upload-controls">
              <label className="btn btn-primary upload-trigger">
                {busy==="upload"?"Uploading…":"Upload full report PDF"}
                <input className="file-input-hidden" type="file" accept=".pdf,application/pdf"
                  aria-label="Upload Uniquely You Full Report PDF"
                  disabled={inputDisabled} onChange={(event)=>void upload(event)}/>
              </label>
              <span className="profiler-file-note">PDF · max 25 MB</span>
            </div>
          </>}
    </section>

    {report&&<section className="profiler-part profiler-reflection" aria-labelledby="profiler-reflection-title">
      <p className="profiler-part-label">STEP 3</p>
      <h2 id="profiler-reflection-title">Review and reflect</h2>
      <p>Use your report to answer these four questions.</p>
      <form noValidate onSubmit={(event)=>void submit(event)}>
        <div className="profiler-field">
          <label htmlFor="profiler-disc-expected">DISC order — “This is expected of me”</label>
          <p id="profiler-disc-help" className="profiler-field-hint">List D, I, S and C from highest to lowest.</p>
          <input id="profiler-disc-expected" type="text" maxLength={80} autoComplete="off"
            placeholder="e.g., D, I, S, C" value={answers.discExpected} disabled={inputDisabled}
            aria-invalid={Boolean(invalid?.discExpected)} aria-describedby="profiler-disc-help"
            onChange={event=>update("discExpected",event.target.value)}/>
          {invalid?.discExpected&&<p className="profiler-field-error">Enter all four letters in rank order.</p>}
        </div>
        <div className="profiler-field">
          <label htmlFor="profiler-disc-self">DISC order — “This is me”</label>
          <input id="profiler-disc-self" type="text" maxLength={80} autoComplete="off"
            placeholder="e.g., I, S, C, D" value={answers.discSelf} disabled={inputDisabled}
            aria-invalid={Boolean(invalid?.discSelf)} aria-describedby="profiler-disc-help"
            onChange={event=>update("discSelf",event.target.value)}/>
          {invalid?.discSelf&&<p className="profiler-field-error">Enter all four letters in rank order.</p>}
        </div>
        <div className="profiler-field">
          <label htmlFor="profiler-gifts">Your top four spiritual gifts</label>
          <input id="profiler-gifts" type="text" maxLength={600}
            placeholder="List the four gifts from your report"
            value={answers.primaryGifts} disabled={inputDisabled}
            aria-invalid={Boolean(invalid?.primaryGifts)}
            onChange={event=>update("primaryGifts",event.target.value)}/>
          {invalid?.primaryGifts&&<p className="profiler-field-error">List your four gifts.</p>}
        </div>
        <div className="profiler-field">
          <label htmlFor="profiler-learned">What did you learn about yourself?</label>
          <textarea id="profiler-learned" rows={4} maxLength={3000}
            value={answers.learned} disabled={inputDisabled} aria-invalid={Boolean(invalid?.learned)}
            onChange={event=>update("learned",event.target.value)}/>
          {invalid?.learned&&<p className="profiler-field-error">Share a short reflection.</p>}
        </div>
        <div className="profiler-submit-row">
          <span className={"profiler-save-state"+(draftStatus==="error"?" error":"")} role="status" aria-live="polite">
            {draftStatus==="saving"?"Saving draft…"
              :draftStatus==="saved"?"Draft saved"
              :draftStatus==="error"?draftError||"Draft not saved"
              :"Answers save automatically"}
          </span>
          <button className="btn btn-primary" type="submit" disabled={inputDisabled}>
            {submitting?"Submitting…":"Submit reflection"}
          </button>
        </div>
      </form>
    </section>}
  </article>;
}
