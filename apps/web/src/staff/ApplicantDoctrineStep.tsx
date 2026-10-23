import {useEffect,useMemo,useState} from "react";
import {
  createOralDoctrineAttempt,
  finalizeDoctrineGrading,
  getStaffDoctrineAttempt,
  getStaffApplicantDoctrineQueue,
  resolveDoctrineRedReview,
  saveDoctrineEssayReview,
  type StaffDoctrineAttempt,
  type StaffDoctrineQueueRow
} from "../lib/doctrine";
import {downloadDoctrineGradingPacket} from "../lib/doctrineGradingPacket";

type Draft={score:number|null;graderNote:string;doctrinalConcern:boolean;concernNote:string};

function pretty(value:string){return value.replaceAll("_"," ").replace(/\\b\\w/g,(m)=>m.toUpperCase());}

export default function ApplicantDoctrineStep({applicationId,canResolveRed}:{applicationId:string;canResolveRed:boolean}) {
  const [row,setRow]=useState<StaffDoctrineQueueRow|null>(null);
  const [detail,setDetail]=useState<StaffDoctrineAttempt|null>(null);
  const [drafts,setDrafts]=useState<Record<string,Draft>>({});
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [redOutcome,setRedOutcome]=useState<"cleared"|"retake_authorized"|"clarification_required"|"not_aligned">("cleared");
  const [redNotes,setRedNotes]=useState("");

  function hydrate(d:StaffDoctrineAttempt|null){
    setDetail(d);
    const nextDrafts:Record<string,Draft>={};
    for(const q of d?.questions||[]){
      if(q.questionType==="essay"){
        nextDrafts[q.id]={
          score:q.review?.score??null,
          graderNote:q.review?.graderNote||"",
          doctrinalConcern:q.review?.doctrinalConcern||false,
          concernNote:q.review?.concernNote||""
        };
      }
    }
    setDrafts(nextDrafts);
  }

  async function load(){
    const rows=await getStaffApplicantDoctrineQueue(applicationId);
    const next=rows[0]||null;
    setRow(next);
    if(next?.attemptId) hydrate(await getStaffDoctrineAttempt(next.attemptId));
    else hydrate(null);
  }

  useEffect(()=>{let current=true;void (async()=>{
    try{
      const rows=await getStaffApplicantDoctrineQueue(applicationId);
      if(!current)return;
      const next=rows[0]||null;
      setRow(next);
      if(next?.attemptId){
        const d=await getStaffDoctrineAttempt(next.attemptId);
        if(current) hydrate(d);
      }
    }catch(err){
      if(current)setError(err instanceof Error?err.message:"Could not load doctrine.");
    }
  })();return()=>{current=false;};},[applicationId]);

  const essays=useMemo(()=>detail?.questions.filter((q)=>q.questionType==="essay")||[],[detail]);
  const allScored=essays.length>0&&essays.every((q)=>Boolean(drafts[q.id]?.score));

  async function createOral(){
    setBusy("oral");setError("");setNotice("");
    try{await createOralDoctrineAttempt(applicationId);await load();setNotice("Oral / accommodated doctrine attempt opened.");}
    catch(err){setError(err instanceof Error?err.message:"Could not open oral attempt.");}
    finally{setBusy("");}
  }

  async function saveEssay(id:string){
    if(!detail)return;
    const d=drafts[id];
    if(!d?.score){setError("Choose a 1–7 score.");return;}
    if(d.doctrinalConcern&&!d.concernNote.trim()){setError("Describe the doctrinal concern.");return;}
    setBusy("essay:"+id);setError("");setNotice("");
    try{
      await saveDoctrineEssayReview(detail.attemptId,id,d.score,d.graderNote,d.doctrinalConcern,d.concernNote);
      await load();
      setNotice("Essay score saved.");
    }catch(err){setError(err instanceof Error?err.message:"Could not save essay score.");}
    finally{setBusy("");}
  }

  async function finalize(){
    if(!detail)return;
    if(!allScored){setError("Score all eight essays before finalizing.");return;}
    setBusy("finalize");setError("");setNotice("");
    try{await finalizeDoctrineGrading(detail.attemptId);await load();setNotice("Doctrine grading finalized.");}
    catch(err){setError(err instanceof Error?err.message:"Could not finalize grading.");}
    finally{setBusy("");}
  }

  async function resolveRed(){
    if(!detail)return;
    if((redOutcome==="retake_authorized"||redOutcome==="not_aligned")&&!redNotes.trim()){setError("Add a RED note for this decision.");return;}
    setBusy("red");setError("");setNotice("");
    try{
      await resolveDoctrineRedReview(detail.attemptId,redOutcome,redNotes);
      setRedNotes("");
      await load();
      setNotice("RED doctrine decision recorded.");
    }catch(err){setError(err instanceof Error?err.message:"Could not record RED decision.");}
    finally{setBusy("");}
  }

  if(error)return <div className="errors">{error}</div>;
  if(!row)return <p className="muted">Doctrine is not open for this applicant yet.</p>;

  return <div className="inline-management-panel">
    {notice&&<div className="ok panel-notice">{notice}</div>}
    <div className="req-row"><span>Status</span><strong>{pretty(row.status)}</strong></div>
    {row.attemptNumber&&<div className="req-row"><span>Attempt</span><strong>{row.attemptNumber}{row.mode==="oral"?" · Oral":""}</strong></div>}
    {row.finalPercentage!==null&&<div className="req-row"><span>Final score</span><strong>{row.finalPercentage}%</strong></div>}
    {detail?.submittedAt && detail.status!=="in_progress" && <div className="actions">
      <button type="button" className="btn btn-secondary" onClick={()=>downloadDoctrineGradingPacket(detail)}>Download essay grading packet (.rtf)</button>
      <span className="muted">Editable in Word or Pages · all eight essays, selected rubrics and reviewer instructions</span>
    </div>}

    {row.status==="not_started"&&<div className="actions">
      <button className="btn btn-secondary" disabled={busy==="oral"} onClick={()=>void createOral()}>{busy==="oral"?"Opening…":"Create accommodated / oral attempt"}</button>
    </div>}

    {detail&&["awaiting_grading","grading_in_progress"].includes(detail.status)&&<div className="inline-doctrine-essays">
      <p className="muted">{essays.filter(q=>Boolean(drafts[q.id]?.score)).length} of {essays.length} essays scored · Alignment first, then clarity and completeness.</p>
      {essays.map((q,index)=>{
        const d=drafts[q.id]||{score:null,graderNote:"",doctrinalConcern:false,concernNote:""};
        return <details className="inline-substep" key={q.id}>
          <summary><span><strong>Essay {index+1}</strong> · {q.topicLabel}</span><span className="pill">{d.score?"Score "+d.score:"Needs score"}</span></summary>
          <div className="inline-substep-body">
            <div className="staff-doctrine-review-content">
              <div className="staff-doctrine-review-field"><strong>Selected question</strong>
                <p>{q.options.find(option=>option.key===q.response?.essayOptionKey)?.text||q.prompt}</p></div>
              <div className="staff-doctrine-review-field"><strong>Applicant response</strong>
                <p className="prewrap">{q.response?.essayText?.trim()||"No response provided."}</p></div>
              <div className="staff-doctrine-review-field"><strong>Grading rubric</strong>
                <p className="prewrap">{q.rubric||"No question-specific rubric is available."}</p></div>
            </div>
            <label>Score
              <select value={d.score??""} onChange={(e)=>setDrafts((cur)=>({...cur,[q.id]:{...d,score:e.target.value?Number(e.target.value):null}}))}>
                <option value="">Choose 1–7</option>{[1,2,3,4,5,6,7].map((n)=><option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label>Grader note<textarea value={d.graderNote} onChange={(e)=>setDrafts((cur)=>({...cur,[q.id]:{...d,graderNote:e.target.value}}))}/></label>
            <label className="interview-check-inline"><input type="checkbox" checked={d.doctrinalConcern} onChange={(e)=>setDrafts((cur)=>({...cur,[q.id]:{...d,doctrinalConcern:e.target.checked}}))}/> Doctrinal concern</label>
            {d.doctrinalConcern&&<label>Concern note<textarea value={d.concernNote} onChange={(e)=>setDrafts((cur)=>({...cur,[q.id]:{...d,concernNote:e.target.value}}))}/></label>}
            <button className="btn btn-secondary" disabled={busy==="essay:"+q.id} onClick={()=>void saveEssay(q.id)}>{busy==="essay:"+q.id?"Saving…":"Save essay score"}</button>
          </div>
        </details>;
      })}
      <div className="actions"><button className="btn btn-primary" disabled={!allScored||busy==="finalize"} onClick={()=>void finalize()}>{busy==="finalize"?"Finalizing…":"Finalize doctrine grading"}</button></div>
    </div>}

    {detail?.status==="referred_to_red"&&canResolveRed&&<div className="inline-red-review">
      <label>RED outcome<select value={redOutcome} onChange={(e)=>setRedOutcome(e.target.value as typeof redOutcome)}>
        <option value="cleared">Cleared</option>
        <option value="clarification_required">Clarification required</option>
        <option value="retake_authorized">Retake authorized</option>
        <option value="not_aligned">Doctrinal alignment not resolved</option>
      </select></label>
      <label>RED note<textarea value={redNotes} onChange={(e)=>setRedNotes(e.target.value)}/></label>
      <button className="btn btn-primary" disabled={busy==="red"} onClick={()=>void resolveRed()}>{busy==="red"?"Saving…":"Record RED decision"}</button>
    </div>}
  </div>;
}
