import {formatStamp} from "../lib/format";
import {useCallback,useEffect,useMemo,useState} from "react";
import {Link,Navigate,useNavigate,useParams,useSearchParams} from "react-router-dom";
import {getLiveAuthSession} from "../lib/liveApplicant";
import {getLiveStaffContext,type LiveStaffContext,type StaffReferenceRow,getStaffApplicantReferences} from "../lib/references";
import {getStaffApplicantQueue,getStaffApplicant,setStaffApplicantArchive,deleteArchivedStaffApplicant,type LiveStaffApplicantRow,type LiveStaffApplicant} from "../lib/staffApplicants";
import {credentialingProgress,nextApplicantAction,prettyWorkflow} from "../lib/credentialingProgress";
import {staffApplicantAttention} from "@shared/staff-admin-model.js";
import {staffActivityHistory,staffRecentMilestones} from "@shared/staff-activity.js";
import {staffAttentionWorklists,applicantWaitingItems,canonicalStaffTask,staffTaskPhase} from "@shared/staff-task-focus.js";
import {getDRContext,type DRCase} from "../lib/drWorkflow";
import ApplicantCredentialingTimeline from "./ApplicantCredentialingTimeline";
import CredentialingPhaseTrack from "./CredentialingPhaseTrack";
import ApplicantPortrait from "./ApplicantPortrait";
import ApplicantNotesPanel from "./ApplicantNotesPanel";
import {getStaffExternalVerifications,type StaffExternalVerification} from "../lib/staffExternalVerifications";
import "./staff-applicant-overview.css";

export default function StaffApplicantPage(){
  const navigate=useNavigate();
  const {id=""}=useParams();
  const [params]=useSearchParams();
  const initialStep=params.get("step");
  const [staff,setStaff]=useState<LiveStaffContext|null|undefined>(undefined);
  const [row,setRow]=useState<LiveStaffApplicantRow|null|undefined>(undefined);
  const [details,setDetails]=useState<LiveStaffApplicant|null>(null);
  const [references,setReferences]=useState<StaffReferenceRow[]>([]);
  const [external,setExternal]=useState<StaffExternalVerification[]>([]);
  const [referencesError,setReferencesError]=useState("");
  const [drCases,setDrCases]=useState<DRCase[]|null>(null);
  const [refreshing,setRefreshing]=useState(false);
  const [signedIn,setSignedIn]=useState(true);
  const [error,setError]=useState("");
  const [focusStep,setFocusStep]=useState<string|null>(null);
  const [focusRequest,setFocusRequest]=useState(0);
  const [showAllAttention,setShowAllAttention]=useState(false);
  const [showAllMilestones,setShowAllMilestones]=useState(false);
  const [includeRoutineSaves,setIncludeRoutineSaves]=useState(false);
  const [fileAction,setFileAction]=useState<"archive"|"restore"|"delete"|null>(null);
  const [fileNote,setFileNote]=useState("");
  const [fileConfirmName,setFileConfirmName]=useState("");
  const [fileBusy,setFileBusy]=useState(false);
  const [fileError,setFileError]=useState("");
  const [fileNotice,setFileNotice]=useState("");
  useEffect(()=>{
    setShowAllMilestones(false);
    setIncludeRoutineSaves(false);
    setFileAction(null);setFileNote("");setFileConfirmName("");
    setFileError("");setFileNotice("");
  },[id]);
  const [referencesLoaded,setReferencesLoaded]=useState(false);
  const [activeTask,setActiveTask]=useState<string|null>(()=>{
    const task=initialStep?canonicalStaffTask(initialStep):null;
    return task&&staffTaskPhase(task)?task:null;
  });
  const [notesOpen,setNotesOpen]=useState(initialStep==="notes");
  const [notesEverOpened,setNotesEverOpened]=useState(initialStep==="notes");
  const [notesCount,setNotesCount]=useState<number|null>(null);
  const updateNoteCount=useCallback((count:number)=>setNotesCount(count),[]);
  const [attentionOrigin,setAttentionOrigin]=useState<string|null>(null);

  function focusTask(step:string,fromAttention=false) {
    const task=canonicalStaffTask(step);
    if(task==="notes"){
      setActiveTask(null);
      setFocusStep(null);
      setNotesOpen(true);
      setNotesEverOpened(true);
      requestAnimationFrame(()=>requestAnimationFrame(()=>
        document.getElementById("staff-notes")?.scrollIntoView({behavior:"smooth",block:"start"})));
      return;
    }
    if(!staffTaskPhase(task)){setActiveTask(null);return;}
    setActiveTask(task);
    setAttentionOrigin(fromAttention?task:null);
    setFocusStep(task);
    setFocusRequest(value=>value+1);
    // Keep the applicant header visible and avoid scrolling into a 38-step list.
    requestAnimationFrame(()=>window.scrollTo({top:0,behavior:"smooth"}));
  }
  useEffect(()=>{
    // React Router may reuse this page when navigating between applicants or
    // changing a shared ?step= link. Never carry the prior applicant's focus.
    const task=initialStep?canonicalStaffTask(initialStep):null;
    const available=task&&staffTaskPhase(task)?task:null;
    setNotesOpen(task==="notes");
    if(task==="notes")setNotesEverOpened(true);
    setNotesCount(null);
    setActiveTask(available);
    setFocusStep(available);
    setFocusRequest(value=>value+1);
    setAttentionOrigin(null);
  },[id,initialStep]);

  function showOverview(){
    setActiveTask(null);
    setAttentionOrigin(null);
    setFocusStep(null);
  }
  async function refresh(){
    setRefreshing(true);
    try{
      const [queue,refs,verifications,applicant,dr]=await Promise.allSettled([
        getStaffApplicantQueue(),
        getStaffApplicantReferences(id),
        getStaffExternalVerifications(id),
        getStaffApplicant(id),
        getDRContext(id)
      ]);
      if(queue.status==="fulfilled"){
        setRow(queue.value.find(item=>item.applicationId===id)||null);
        setError("");
      }else{
        setError("Could not refresh the applicant status. Try Refresh again.");
      }
      if(refs.status==="fulfilled"){
        setReferences(refs.value);setReferencesLoaded(true);setReferencesError("");
      }else{
        setReferences([]);setReferencesLoaded(false);
        setReferencesError("Reference review status could not be refreshed.");
      }
      if(verifications.status==="fulfilled")setExternal(verifications.value);
      if(applicant.status==="fulfilled")setDetails(applicant.value);
      // A district director may see applicant progress but not confidential
      // marriage interviews. The aggregate D&R count remains available.
      setDrCases(dr.status==="fulfilled"?dr.value.cases:null);
    }finally{setRefreshing(false);}
  }

  useEffect(()=>{
    let current=true;
    void (async()=>{
      try {
        const auth=await getLiveAuthSession();
        if(!current)return;
        if(!auth){setSignedIn(false);return;}
        const nextStaff=await getLiveStaffContext();
        if(!current)return;
        setStaff(nextStaff);
        if(!nextStaff){setRow(null);return;}
        const rows=await getStaffApplicantQueue();
        if(!current)return;
        setRow(rows.find(item=>item.applicationId===id)||null);
        void getStaffApplicant(id).then(detail=>{if(current)setDetails(detail);}).catch(()=>undefined);
        void getStaffApplicantReferences(id).then(refs=>{
          if(current){setReferences(refs);setReferencesLoaded(true);setReferencesError("");}
        }).catch(err=>{if(current){setReferencesLoaded(false);setReferencesError(err instanceof Error?err.message:"Reference details unavailable.");}});
        void getStaffExternalVerifications(id).then(records=>{if(current)setExternal(records);}).catch(()=>undefined);
        void getDRContext(id).then(context=>{if(current)setDrCases(context.cases);})
          .catch(()=>{if(current)setDrCases(null);});
      } catch(err) {
        if(current){setError(err instanceof Error?err.message:"Could not load this credentialing file.");setRow(null);}
      }
    })();
    return()=>{current=false;};
  },[id]);

  const progress=useMemo(()=>row?credentialingProgress(row):null,[row]);
  const next=useMemo(()=>row?nextApplicantAction(row):null,[row]);
  const attention=useMemo(()=>row?staffApplicantAttention(row,references,next,external,{drCases}):[],[row,references,next,external,drCases]);
  const worklists=useMemo(()=>row?staffAttentionWorklists(attention,staff,row,{drCases}):{mine:[],others:[]},
    [attention,staff,row,drCases]);
  const waiting=useMemo(()=>row?applicantWaitingItems(row,references,referencesLoaded):[],
    [row,references,referencesLoaded]);
  const onlyMine=worklists.mine.length>0&&worklists.others.length===0;
  const mine=showAllAttention?worklists.mine:worklists.mine.slice(0,4);
  const others=showAllAttention?worklists.others:worklists.others.slice(0,3);
  const currentRequiresAction=attention.some(item=>canonicalStaffTask(item.step)===activeTask);
  const taskJustResolved=Boolean(activeTask&&attentionOrigin===activeTask&&!currentRequiresAction&&!refreshing);
  const nextMine=worklists.mine.find(item=>canonicalStaffTask(item.step)!==activeTask)||null;
  const milestones=useMemo(()=>staffRecentMilestones(details?.history,references),[details?.history,references]);
  const allActivity=useMemo(()=>staffActivityHistory(details?.history,references,{includeRoutine:true}),
    [details?.history,references]);
  const routineCount=allActivity.length-milestones.length;
  const displayedActivity=showAllMilestones
    ?includeRoutineSaves?allActivity:milestones
    :milestones.slice(0,6);
  const nationalOnlyTask=activeTask==="sit"||activeTask==="life-beneficiary";
  const canViewNationalPrivate=Boolean(staff?.roles.some(assignment=>
    ["national_administrator","national_credentialing_committee_admin"].includes(assignment.role)
    &&!assignment.regionId&&!assignment.districtId
  ));

  const canManageFile=Boolean(staff&&row&&staff.roles.some(assignment=>
    assignment.role==="national_administrator"
    || (assignment.role==="credentialing_manager" && assignment.regionId===row.regionId)
  ));
  const canArchiveFile=canManageFile&&!["approved","credentialed","awaiting_national"].includes(row?.workflowState||"");
  const canDeleteFile=Boolean(row?.workflowState==="archived"
    &&staff?.roles.some(assignment=>assignment.role==="national_administrator"));

  async function applyFileAction(){
    if(!row||!fileAction||fileBusy)return;
    setFileBusy(true);setFileError("");setFileNotice("");
    try{
      if(fileAction==="delete"){
        if(fileConfirmName.trim().toLowerCase()!==row.applicantName.trim().toLowerCase()){
          throw new Error("Type the applicant's full name to confirm deletion.");
        }
        await deleteArchivedStaffApplicant(row.applicationId,fileConfirmName.trim());
        navigate("/staff",{replace:true});
        return;
      }
      if(fileAction==="archive"&&!fileNote.trim()){
        throw new Error("Enter a brief reason for archiving this file.");
      }
      const result=await setStaffApplicantArchive(
        row.applicationId,fileAction==="archive",
        fileAction==="archive"?fileNote:undefined
      );
      setFileAction(null);setFileNote("");setFileConfirmName("");
      await refresh();
      setFileNotice(result.workflowState==="archived"
        ?"File archived. You can find and restore it under Archived applicants."
        :"File restored to its previous stage.");
    }catch(err){
      setFileError(err instanceof Error?err.message:"Could not update this applicant file.");
    }finally{
      setFileBusy(false);
    }
  }

  if(!signedIn)return <Navigate to="/login" replace/>;
  if(staff===undefined||row===undefined)return <div className="wrap page-shell page-workspace"><p className="muted">Loading credentialing file…</p></div>;
  if(!staff)return <div className="wrap page-shell page-workspace"><div className="errors">This account does not have credentialing staff access.</div></div>;
  if(!row)return <div className="wrap page-shell page-workspace"><div className="errors">{error||"Applicant not found, or this file is not visible to your staff role."}</div><Link className="btn btn-secondary" to="/staff">Back to applicants</Link></div>;

  const legal=String(details?.gettingAcquaintedAnswers?.legalName||"");
  return <div className="wrap wide page-shell page-workspace staff-applicant-file">
    <div className="staff-applicant-file-head staff-applicant-overview-head">
      <ApplicantPortrait applicationId={id} applicantName={row.applicantName}/>
      <div className="staff-applicant-overview-identity">
        <Link className="back-link" to="/staff">← Applicants</Link>
        <h1>{row.applicantName}</h1>
        {legal && legal.toLowerCase()!==row.applicantName.toLowerCase()&&<p className="staff-overview-legal muted">Legal name: {legal}</p>}
        <p className="staff-overview-meta">{[row.credentialTypeName,row.regionName,row.districtName].filter(Boolean).join(" · ")}{row.pathwayVersionLabel&&<span className="staff-overview-version"> · Pathway {row.pathwayVersionLabel}</span>}</p>
        <div className="staff-overview-contact">
          {row.email&&<a href={"mailto:"+row.email}>{row.email}</a>}
          {details?.phone&&<a href={"tel:"+details.phone.replace(/[^\d+]/g,"")}>{details.phone}</a>}
        </div>
        <div className="staff-overview-quick-actions">
          <button type="button" onClick={()=>focusTask("notes")}>Add staff note</button>
          <button type="button" onClick={()=>focusTask("application")}>Application</button>
          <button type="button" onClick={()=>focusTask("uploads")}>Documents</button>
          <button type="button" onClick={()=>focusTask("packet")}>Interview packet</button>
        </div>
        {canManageFile&&<details className="staff-file-actions" open={fileAction!==null?true:undefined}>
          <summary>File actions</summary>
          <div className="staff-file-actions-body">
            {!fileAction&&<>
              {row.workflowState==="archived"
                ?<button type="button" className="btn btn-secondary" onClick={()=>setFileAction("restore")}>Restore applicant file</button>
                :canArchiveFile&&<button type="button" className="btn btn-secondary" onClick={()=>setFileAction("archive")}>Archive applicant file</button>}
              {canDeleteFile&&<button type="button" className="link danger-link" onClick={()=>setFileAction("delete")}>Delete applicant file permanently</button>}
            </>}
            {fileAction&&<div className="staff-file-action-confirm">
              <strong>{fileAction==="archive"?"Archive applicant file"
                :fileAction==="restore"?"Restore applicant file"
                :"Permanently delete applicant file"}</strong>
              <p>{fileAction==="archive"
                ?"Move this applicant out of the active pathway. Their completed work and documents are preserved."
                :fileAction==="restore"
                  ?"Return this file to the stage it was in before archiving."
                  :"This cannot be undone. It removes the credentialing file, its lesson answers, and private uploads. A shared sign-in account is not deleted."}</p>
              {fileAction==="archive"&&<label>Reason for archiving
                <textarea rows={2} maxLength={600} value={fileNote} disabled={fileBusy}
                  onChange={event=>setFileNote(event.target.value)}
                  placeholder="Brief reason for the record…"/>
              </label>}
              {fileAction==="delete"&&<label>Type <strong>{row.applicantName}</strong> to confirm
                <input value={fileConfirmName} disabled={fileBusy} autoComplete="off"
                  onChange={event=>setFileConfirmName(event.target.value)}
                  placeholder={row.applicantName}/>
              </label>}
              {fileError&&<p className="errors" role="alert">{fileError}</p>}
              <div className="actions">
                <button type="button" className={"btn "+(fileAction==="delete"?"staff-file-action-danger":"btn-primary")}
                  disabled={fileBusy||(fileAction==="archive"&&!fileNote.trim())
                    ||(fileAction==="delete"&&fileConfirmName.trim().toLowerCase()!==row.applicantName.trim().toLowerCase())}
                  onClick={()=>void applyFileAction()}>
                  {fileBusy?"Updating…":fileAction==="archive"?"Archive file":fileAction==="restore"?"Restore file":"Permanently delete file"}
                </button>
                <button type="button" className="btn btn-secondary" disabled={fileBusy}
                  onClick={()=>{setFileAction(null);setFileError("");setFileNote("");setFileConfirmName("");}}>
                  Cancel
                </button>
              </div>
            </div>}
          </div>
        </details>}
      </div>
      <div className="applicant-status-stack">
        <div className="progress-num"><span>Status</span>{prettyWorkflow(row.workflowState)}</div>
      </div>
    </div>

    {error&&<div className="errors">{error}</div>}
    {fileNotice&&<div className="ok" role="status">{fileNotice}</div>}

    {activeTask?<section className="staff-focus-heading" aria-label="Focused credentialing task">
      <button type="button" className="back-link staff-focus-back" onClick={showOverview}>← Back to applicant overview</button>
      {taskJustResolved&&<div className="staff-focus-completed" role="status">
        <strong>This item no longer requires attention.</strong>
        <div className="actions">
          {nextMine&&<button className="btn btn-primary" type="button"
            onClick={()=>focusTask(nextMine.step,true)}>Next: {nextMine.title}</button>}
          <button className="btn btn-secondary" type="button" onClick={showOverview}>Return to overview</button>
        </div>
      </div>}
    </section>:<>
      {progress&&<section className="applicant-file-progress staff-overview-progress" aria-label={"Credentialing progress: phase "+progress.phaseNumber+" of 5"}>
        <CredentialingPhaseTrack progress={progress} compact/>
        <div className="applicant-file-progress-copy">
          <div><strong>{progress.completed?"Credentialing complete":"Current phase: "+progress.phaseLabel}</strong></div>
        </div>
      </section>}

      {attention.length>0&&<section className="staff-applicant-attention" aria-label="Applicant action queue">
        <div className="staff-applicant-attention-title">
          <div className="staff-applicant-attention-heading">
            <h2>{onlyMine?(worklists.mine.length===1?"Your next action":"Your next actions"):"Work to address"}
              {!onlyMine&&<span>{attention.length}</span>}</h2>
            <button type="button" className="link" disabled={refreshing} onClick={()=>void refresh()}>
              {refreshing?"Refreshing…":"Refresh"}
            </button>
          </div>
        </div>
        {worklists.mine.length>0&&<div className="staff-attention-section">
          {!onlyMine&&<h3>Your next actions <span>{worklists.mine.length}</span></h3>}
          <div className="staff-attention-list">
            {mine.map(item=><button type="button" className="staff-attention-row" key={item.key}
              onClick={()=>focusTask(item.step,true)}>
              <span className="staff-attention-dot" aria-hidden="true"></span>
              <span className="staff-attention-main"><strong>{item.title}</strong><small>{item.detail}</small></span>
              <span className="staff-attention-owner">{item.owner}</span>
              <span className="staff-attention-arrow" aria-hidden="true">›</span>
            </button>)}
          </div>
        </div>}
        {worklists.others.length>0&&<div className="staff-attention-section staff-attention-others">
          <h3>Waiting on other reviewers <span>{worklists.others.length}</span></h3>
          <div className="staff-attention-list">
            {others.map(item=><button type="button" className="staff-attention-row" key={item.key}
              onClick={()=>focusTask(item.step,false)}>
              <span className="staff-attention-dot muted-dot" aria-hidden="true"></span>
              <span className="staff-attention-main"><strong>{item.title}</strong><small>{item.detail}</small></span>
              <span className="staff-attention-owner">{item.owner}</span>
              <span className="staff-attention-arrow" aria-hidden="true">›</span>
            </button>)}
          </div>
        </div>}
        {(worklists.mine.length>4||worklists.others.length>3)&&
          <button className="staff-attention-more" type="button" onClick={()=>setShowAllAttention(x=>!x)}>
            {showAllAttention?"Show fewer":"Show all "+attention.length+" tasks"}
          </button>}
      </section>}
      {waiting.length>0&&<section className="staff-applicant-waiting" aria-label="Awaiting applicant or reference responses">
        <h2>Waiting on applicant or references</h2>
        {waiting.map(item=><div className="staff-waiting-row" key={item.key}>
          <strong>{item.title}</strong><span>{item.detail}</span>
        </div>)}
      </section>}
      {referencesError&&<p className="muted staff-overview-caveat" role="status">{referencesError} Refresh to retry; other statuses remain visible.</p>}
    </>}

    <div id="staff-full-pathway" className={activeTask?"staff-focused-workspace":""}>
      {nationalOnlyTask&&!canViewNationalPrivate?
        <section className="staff-focus-restricted" role="status">
          <strong>National Office access required</strong>
          <p className="muted">This confidential form is not available to your account. The applicant's regional file remains accessible from the overview.</p>
          <button className="btn btn-secondary" type="button" onClick={showOverview}>Back to applicant overview</button>
        </section>:
      <ApplicantCredentialingTimeline
        row={row}
        staff={staff}
        initialStep={activeTask?initialStep:null}
        focusStep={focusStep}
        focusRequest={focusRequest}
        focusedTask={activeTask}
        references={references}
        referencesAvailable={referencesLoaded}
        onChanged={refresh}
      />}
    </div>
    <section className="staff-notes-workspace" id="staff-notes">
      <button type="button" className="staff-notes-workspace-toggle"
        aria-expanded={notesOpen} aria-controls="staff-notes-content"
        onClick={()=>{setNotesOpen(value=>!value);setNotesEverOpened(true);}}>
        <span><strong>Staff notes</strong>
          <small>{notesCount===null?row.noteCount||0:notesCount} recorded</small></span>
        <span aria-hidden="true">{notesOpen?"−":"+"}</span>
      </button>
      {notesEverOpened&&<div id="staff-notes-content" className="staff-notes-workspace-content" hidden={!notesOpen}>
        <ApplicantNotesPanel key={id} applicationId={id} onCountChange={updateNoteCount}/>
      </div>}
    </section>
    {!activeTask&&allActivity.length>0&&<details className="staff-recent-activity">
      <summary>Recent decisions and milestones <small>{milestones.length} meaningful events</small></summary>
      {displayedActivity.length>0&&<ol>{displayedActivity.map(event=><li key={event.key}>
        <span>{event.label}</span>
        {event.detail&&<small>{event.detail}</small>}
        <time dateTime={event.at}>{formatStamp(event.at)}</time>
      </li>)}</ol>}
      {showAllMilestones&&displayedActivity.length===0&&<p className="muted staff-activity-empty">
        No milestones recorded yet. Routine system activity is available below.
      </p>}
      {(milestones.length>6||routineCount>0)&&<div className="staff-activity-controls">
        <button type="button" className="link staff-activity-expand"
          onClick={()=>{setShowAllMilestones(value=>!value);setIncludeRoutineSaves(false);}}>
          {showAllMilestones?"Show latest six":"Show all "+milestones.length+" meaningful events"}
        </button>
        {showAllMilestones&&routineCount>0&&<label className="staff-activity-routine">
          <input type="checkbox" checked={includeRoutineSaves}
            onChange={event=>setIncludeRoutineSaves(event.target.checked)}/>
          Include {routineCount} routine saves and system events (complete log)
        </label>}
      </div>}
    </details>}
  </div>;
}
