import {formatStamp} from "../lib/format";
import {useMemo,useState,useEffect} from "react";
import {
  assignDR,completeDR,emptyDRMarriage,emptyDRPayload,isCredentialingPreview,
  recordDRBoardAction,recordDRRedDecision,remindDRRed,saveDRDraft,
  type DRCase,type DRContext,type DRMarriage,type DRPayload
} from "../lib/drWorkflow";
import {createDRInterviewAutosaver,type DRSaveState} from "../../../../packages/shared/dr-interview-autosave.js";

const finished=new Set(["resolved_approved","resolved_not_approved","cancelled"]);
const label=(value:string)=>({
  awaiting_assignment:"Needs an interviewer",interview_assigned:"Interview assigned",
  interview_in_progress:"Interview in progress",awaiting_red_review:"Awaiting RED review",
  clarification_requested:"Clarification requested",board_ready:"Ready for Regional Board",
  board_scheduled:"Regional Board scheduled",resolved_approved:"D&R approved",
  resolved_not_approved:"D&R not approved",cancelled:"Not required"
} as Record<string,string>)[value]||value.replaceAll("_"," ");

function Field({title,value,onChange,type="text",disabled=false}:{
  title:string;value:string;onChange:(value:string)=>void;type?:string;disabled?:boolean
}){
  return <label className="dr-field">{title}
    <input type={type} value={value||""} onChange={e=>onChange(e.target.value)} disabled={disabled}/>
  </label>;
}
function Note({title,value,onChange,disabled=false}:{
  title:string;value:string;onChange:(value:string)=>void;disabled?:boolean
}){
  return <label className="dr-field">{title}
    <textarea value={value||""} onChange={e=>onChange(e.target.value)} disabled={disabled} rows={3}/>
  </label>;
}

export default function DRCaseWorkspace({item,context,mode,onChanged}:{
  item:DRCase;context:DRContext;mode:"interview"|"board";
  onChanged:()=>Promise<void>|void;
}){
  const preview=isCredentialingPreview();
  const canEdit=item.canInterview&&!preview;
  const canManage=context.canManage&&!preview;
  const canRed=item.canRedReview&&!preview;
  const canBoard=context.canBoard&&!preview;
  const [openForm,setOpenForm]=useState(false);
  const [payload,setPayload]=useState<DRPayload>(()=>({...emptyDRPayload(),...item.interviewPayload}));
  const [marriages,setMarriages]=useState<DRMarriage[]>(()=>{
    const source=item.interviewPayload?.marriages?.length?item.interviewPayload.marriages:item.marriages;
    return source?.length?source.map(row=>({...emptyDRMarriage(),...row})):[emptyDRMarriage()];
  });
  const [assignee,setAssignee]=useState(item.assignedId||"");
  const [saveState,setSaveState]=useState<DRSaveState>("saved");
  const [saveMessage,setSaveMessage]=useState("");
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [recommendation,setRecommendation]=useState("");
  const [redNotes,setRedNotes]=useState("");
  const [meetingDate,setMeetingDate]=useState("");
  const [eligible,setEligible]=useState("");
  const [present,setPresent]=useState("");
  const [yes,setYes]=useState("");
  const [no,setNo]=useState("");
  const [abstain,setAbstain]=useState("");
  const [boardResult,setBoardResult]=useState("");
  const [boardNotes,setBoardNotes]=useState("");

  const saver=useMemo(()=>createDRInterviewAutosaver<{payload:DRPayload;marriages:DRMarriage[]}>({
    save:next=>saveDRDraft(item.id,next.payload,next.marriages),
    onStatus:(state,message)=>{setSaveState(state);setSaveMessage(message||"");}
  }),[item.id]);
  useEffect(()=>()=>{if(saver.dirty())void saver.flush().catch(()=>{});saver.destroy();},[saver]);
  useEffect(()=>{setAssignee(item.assignedId||"");},[item.assignedId]);
  useEffect(()=>{
    // Reflect RED requests and completed interview data after server refresh,
    // but never replace locally edited text that is still being saved.
    if(saver.dirty())return;
    setPayload({...emptyDRPayload(),...item.interviewPayload});
    const source=item.interviewPayload?.marriages?.length?item.interviewPayload.marriages:item.marriages;
    setMarriages(source?.length?source.map(row=>({...emptyDRMarriage(),...row})):[emptyDRMarriage()]);
  },[item.status,item.updatedAt,saver]);

  function updatePayload(key:keyof DRPayload,value:string){
    const next={...payload,[key]:value};
    setPayload(next);
    saver.update({payload:next,marriages});
  }
  function updateMarriage(index:number,key:keyof DRMarriage,value:string){
    const next=marriages.map((row,i)=>i===index?{...row,[key]:value}:row);
    setMarriages(next);
    saver.update({payload,marriages:next});
  }
  function addMarriage(){
    if(marriages.length>=6)return;
    const next=[...marriages,emptyDRMarriage()];
    setMarriages(next);saver.update({payload,marriages:next});
  }
  async function runAction(name:string,action:()=>Promise<unknown>,message:string){
    setBusy(name);setError("");setNotice("");
    try{await action();await onChanged();setNotice(message);}
    catch(err){setError(err instanceof Error?err.message:"Could not complete this action.");}
    finally{setBusy("");}
  }
  async function resendToRED(){
    setBusy("reminder");setError("");setNotice("");
    try{
      const result=await remindDRRed(item.id);
      setNotice(result.message);
    }catch(err){setError(err instanceof Error?err.message:"Could not notify the RED.");}
    finally{setBusy("");}
  }
  async function submitInterview(){
    await runAction("interview",async()=>{await saver.flush();await completeDR(item.id);setOpenForm(false);},
      "Interview completed and sent to the RED for review.");
  }
  function selectedCount(value:string){return value.trim()===""?NaN:Number(value);}
  async function submitBoard(){
    await runAction("board",()=>recordDRBoardAction(item.id,{
      meetingDate,eligible:selectedCount(eligible),present:selectedCount(present),
      yes:selectedCount(yes),no:selectedCount(no),abstain:selectedCount(abstain),
      result:boardResult,notes:boardNotes.trim()
    }),"Regional Board D&R action recorded separately from the credential vote.");
  }
  const open=!finished.has(item.status);
  const interviewEditable=["awaiting_assignment","interview_assigned","interview_in_progress","clarification_requested"].includes(item.status);
  const boardReady=["board_ready","board_scheduled"].includes(item.status);

  return <section className="dr-case" aria-label={item.subjectType==="spouse"?"Spouse D&R case":"Applicant D&R case"}>
    <div className="dr-case-header">
      <div><strong>{item.subjectType==="spouse"?"Spouse":"Applicant"} — {item.subjectName}</strong>
        <span>Assigned to {item.assignedName} · RED: {item.ownerRedName}</span></div>
      <span className={`dr-case-state ${finished.has(item.status)?"complete":boardReady?"ready":"open"}`}>{label(item.status)}</span>
    </div>
    {error&&<div className="errors" role="alert">{error}</div>}
    {notice&&<p className="dr-notice" role="status">{notice}</p>}
    {preview&&<p className="muted">This is a preview. Confidential interview changes and notifications can only be saved on the live Credentialing Pathway.</p>}

    {mode==="interview"&&<>
      {open&&canManage&&<div className="dr-admin-tools">
        <button type="button" className="btn btn-secondary" disabled={!!busy||!item.ownerRedId}
          onClick={()=>void resendToRED()}>Resend to RED</button>
        <details className="dr-reassign"><summary>Reassign interviewer</summary>
          <div className="dr-assign-controls">
            <label>Existing staff account
              <select value={assignee} onChange={e=>setAssignee(e.target.value)}>
                <option value="">Select someone</option>
                {context.assignees.map(user=><option value={user.id} key={user.id}>{user.name}</option>)}
              </select>
            </label>
            <button type="button" className="btn btn-secondary" disabled={!!busy||!assignee||assignee===item.assignedId}
              onClick={()=>void runAction("assign",()=>assignDR(item.id,assignee),"Interviewer assigned. Notification queued.")}>Reassign</button>
          </div>
        </details>
      </div>}
      {open&&!item.ownerRedId&&<p className="muted">No active regional RED account is assigned. Assign an authorized staff interviewer and contact credentialing administration to configure the RED.</p>}
      {item.status==="clarification_requested"&&payload.clarificationRequest&&
        <p className="dr-clarification"><strong>RED requested clarification:</strong> {payload.clarificationRequest}</p>}
      {interviewEditable&&item.canInterview&&<>
        <div className="dr-case-next">
          <span>Next: {item.status==="awaiting_assignment"?"Complete or assign the interview":item.status==="clarification_requested"?"Provide clarification and resubmit":"Complete the D&R interview"}</span>
          <button type="button" className="btn btn-secondary" disabled={preview}
            onClick={()=>setOpenForm(value=>!value)}>{openForm?"Close interview":"Open interview form"}</button>
        </div>
        {openForm&&<div className="dr-interview-form">
          <p className="muted">Confidential RED interview · Based on the Open Bible Divorce and Remarriage questionnaire. Changes save automatically.</p>
          <h4>Interview details</h4>
          <div className="dr-two-columns">
            <Field title="Date of interview" type="date" disabled={!canEdit} value={payload.interviewDate} onChange={v=>updatePayload("interviewDate",v)}/>
            <Field title="Interviewee(s)" disabled={!canEdit} value={payload.interviewees} onChange={v=>updatePayload("interviewees",v)}/>
            <Field title="Interviewer(s)" disabled={!canEdit} value={payload.interviewers} onChange={v=>updatePayload("interviewers",v)}/>
          </div>
          <h4>Present marriage</h4>
          <div className="dr-two-columns">
            <Field title="Present spouse's name" disabled={!canEdit} value={payload.currentSpouseName} onChange={v=>updatePayload("currentSpouseName",v)}/>
            <Field title="Date of present marriage" type="date" disabled={!canEdit} value={payload.currentMarriageDate} onChange={v=>updatePayload("currentMarriageDate",v)}/>
            <label className="dr-field">Living with present spouse?
              <select disabled={!canEdit} value={payload.livingWithSpouse} onChange={e=>updatePayload("livingWithSpouse",e.target.value)}>
                <option value="">Select</option><option value="yes">Yes</option><option value="no">No</option>
              </select>
            </label>
            <label className="dr-field">Did a past marriage end in the death of a spouse?
              <select disabled={!canEdit} value={payload.priorSpouseDied} onChange={e=>updatePayload("priorSpouseDied",e.target.value)}>
                <option value="">Select</option><option value="yes">Yes</option><option value="no">No</option>
              </select>
            </label>
            {payload.priorSpouseDied==="yes"&&<>
              <Field title="Deceased spouse's name" disabled={!canEdit} value={payload.deceasedSpouseName} onChange={v=>updatePayload("deceasedSpouseName",v)}/>
              <Field title="Date of death" type="date" disabled={!canEdit} value={payload.deceasedSpouseDate} onChange={v=>updatePayload("deceasedSpouseDate",v)}/>
            </>}
          </div>
          <h4>Previous marriages · Circumstances report</h4>
          {marriages.map((marriage,index)=><fieldset className="dr-marriage" key={index}>
            <legend>Marriage {index+1}</legend>
            <div className="dr-two-columns">
              <Field title="Former spouse" value={marriage.formerSpouseName} disabled={!canEdit} onChange={v=>updateMarriage(index,"formerSpouseName",v)}/>
              <Field title="Date married" type="date" value={marriage.marriedAt} disabled={!canEdit} onChange={v=>updateMarriage(index,"marriedAt",v)}/>
              <Field title="Date marriage ended" type="date" value={marriage.endedAt} disabled={!canEdit} onChange={v=>updateMarriage(index,"endedAt",v)}/>
              <Field title="How marriage ended" value={marriage.endedBy} disabled={!canEdit} onChange={v=>updateMarriage(index,"endedBy",v)}/>
            </div>
            <Note title="Counseling or advice sought before termination" disabled={!canEdit} value={marriage.counselingSought} onChange={v=>updateMarriage(index,"counselingSought",v)}/>
            <Note title="Circumstances surrounding this divorce" disabled={!canEdit} value={marriage.circumstances} onChange={v=>updateMarriage(index,"circumstances",v)}/>
            <Field title="Scriptural cause identified by the RED" disabled={!canEdit} value={marriage.basisCode} onChange={v=>updateMarriage(index,"basisCode",v)}/>
            <Note title="Explanation of the scriptural cause and relevant facts" disabled={!canEdit} value={marriage.basisExplanation} onChange={v=>updateMarriage(index,"basisExplanation",v)}/>
          </fieldset>)}
          {canEdit&&marriages.length<6&&<button type="button" className="btn btn-secondary" onClick={addMarriage}>Add another previous marriage</button>}
          <h4>Interviewer summary</h4>
          <Note title="Summary of interview" disabled={!canEdit} value={payload.summary} onChange={v=>updatePayload("summary",v)}/>
          <Note title="Questions requiring clarification" disabled={!canEdit} value={payload.unresolvedQuestions} onChange={v=>updatePayload("unresolvedQuestions",v)}/>
          <Note title="Documents still needed" disabled={!canEdit} value={payload.documentsNeeded} onChange={v=>updatePayload("documentsNeeded",v)}/>
          <Note title="Recommendation to RED" disabled={!canEdit} value={payload.recommendationToRed} onChange={v=>updatePayload("recommendationToRed",v)}/>
          <div className="dr-form-footer">
            <small className={saveState==="error"?"dr-save-error":"muted"} role="status">
              {saveState==="saving"?"Saving…":saveState==="pending"?"Unsaved changes…":saveState==="error"?"Save failed: "+saveMessage:"Saved"}
            </small>
            {canEdit&&<>{saveState==="error"&&<button type="button" className="btn btn-secondary"
              onClick={()=>void saver.flush().catch(e=>setError(e instanceof Error?e.message:"Save failed"))}>Retry save</button>}
              <button type="button" className="btn btn-primary" disabled={!!busy||saveState==="error"}
                onClick={()=>void submitInterview()}>{busy==="interview"?"Submitting…":"Complete interview"}</button></>}
          </div>
        </div>}
      </>}
      {item.status==="awaiting_red_review"&&<>
        <p className="dr-next-instruction">Interview complete. The RED must review it and either request clarification or recommend it for Regional Board action.</p>
        {canRed&&<div className="dr-red-form">
          <h4>RED review</h4>
          <Note title="RED recommendation" value={recommendation} onChange={setRecommendation}/>
          <Note title="RED notes / determination rationale" value={redNotes} onChange={setRedNotes}/>
          <div className="dr-form-footer">
            <button className="btn btn-secondary" type="button" disabled={!!busy||!redNotes.trim()}
              onClick={()=>void runAction("clarify",()=>recordDRRedDecision(item.id,"clarification",recommendation,redNotes),"Clarification requested from the interviewer.")}>Request clarification</button>
            <button className="btn btn-primary" type="button" disabled={!!busy||!redNotes.trim()||!recommendation.trim()}
              onClick={()=>void runAction("red",()=>recordDRRedDecision(item.id,"board_ready",recommendation,redNotes),"RED review recorded. Case is ready for Regional Board action.")}>Send to Regional Board</button>
          </div>
        </div>}
      </>}
      {boardReady&&<p className="dr-next-instruction">RED review complete. The separate Divorce & Remarriage Board decision is recorded in Phase 4 — Regional decision.</p>}
      {item.reviews.length>0&&<details className="dr-history"><summary>RED review history</summary>
        {item.reviews.map((r,i)=><div key={i}><strong>{r.recommendation}</strong><p>{r.notes}</p><small>{formatStamp(r.at)}</small></div>)}
      </details>}
    </>}

    {mode==="board"&&<>
      {boardReady&&canBoard&&<div className="dr-board-form">
        <h4>Regional Board action</h4>
        <p className="muted">Record this D&R vote separately from the credential vote. Approval requires at least two-thirds of eligible regional board members. Other National or administrative committee actions may still be required by policy.</p>
        <div className="dr-two-columns">
          <Field title="Board meeting date" type="date" value={meetingDate} onChange={setMeetingDate}/>
          <Field title="Eligible voting members" type="number" value={eligible} onChange={setEligible}/>
          <Field title="Members present" type="number" value={present} onChange={setPresent}/>
          <Field title="Yes votes" type="number" value={yes} onChange={setYes}/>
          <Field title="No votes" type="number" value={no} onChange={setNo}/>
          <Field title="Abstentions" type="number" value={abstain} onChange={setAbstain}/>
          <label className="dr-field">Board result<select value={boardResult} onChange={e=>setBoardResult(e.target.value)}>
            <option value="">Select result</option><option value="approved">Approved</option>
            <option value="not_approved">Not approved</option><option value="tabled">Tabled</option>
          </select></label>
        </div>
        <Note title="Board minutes reference / note" value={boardNotes} onChange={setBoardNotes}/>
        <button className="btn btn-primary" type="button" disabled={!!busy||!boardResult||!meetingDate}
          onClick={()=>void submitBoard()}>{busy==="board"?"Recording…":"Record D&R Board action"}</button>
      </div>}
      {!boardReady&&open&&<p className="muted">Not ready for a Board decision. Finish the interview and RED recommendation first.</p>}
      {item.boardActions.length>0&&<details open className="dr-history"><summary>Regional Board action history</summary>
        {item.boardActions.map((b,i)=><p key={i}>{b.meetingDate}: {label(b.result)} · {b.yesVotes} yes, {b.noVotes} no ({b.eligibleVoters} eligible){b.notes?" · "+b.notes:""}</p>)}
      </details>}
    </>}
  </section>;
}
