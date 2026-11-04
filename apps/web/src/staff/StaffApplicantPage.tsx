import {formatStamp} from "../lib/format";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {Link,Navigate,useNavigate,useParams,useSearchParams} from "react-router-dom";
import {getLiveAuthSession} from "../lib/liveApplicant";
import {getLiveStaffContext,type LiveStaffContext,type StaffReferenceRow,getStaffApplicantReferences} from "../lib/references";
import {getStaffApplicantQueue,getStaffApplicant,type LiveStaffApplicantRow,type LiveStaffApplicant} from "../lib/staffApplicants";
import {credentialingProgress,nextApplicantAction,prettyWorkflow} from "../lib/credentialingProgress";
import {staffApplicantAttention} from "@shared/staff-admin-model.js";
import {staffActivityHistory,staffRecentMilestones} from "@shared/staff-activity.js";
import {staffAttentionWorklists,applicantWaitingItems,canonicalStaffTask,staffTaskPhase} from "@shared/staff-task-focus.js";
import {getDRContext,type DRCase} from "../lib/drWorkflow";
import ApplicantCredentialingTimeline from "./ApplicantCredentialingTimeline";
import CredentialingPhaseTrack from "./CredentialingPhaseTrack";
import ApplicantPortrait from "./ApplicantPortrait";
import ApplicantNotesPanel from "./ApplicantNotesPanel";
import ApplicantFileActions,{canManageApplicantFile} from "./ApplicantFileActions";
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
  useEffect(()=>{
    setShowAllMilestones(false);
    setIncludeRoutineSaves(false);
  },[id]);
  const [referencesLoaded,setReferencesLoaded]=useState(false);
  const [activeTask,setActiveTask]=useState<string|null>(()=>{
    const task=initialStep?canonicalStaffTask(initialStep):null;
    return task&&staffTaskPhase(task)?task:null;
  });
  const [toolsPanel,setToolsPanel]=useState<"notes"|"decisions"|"manage"|null>(initialStep==="notes"?"notes":null);
  const [toolsMenuOpen,setToolsMenuOpen]=useState(false);
  const toolsMenuRef=useRef<HTMLDivElement|null>(null);
  const toolsMenuButtonRef=useRef<HTMLButtonElement|null>(null);
  const [notesEverOpened,setNotesEverOpened]=useState(initialStep==="notes");
  const [notesCount,setNotesCount]=useState<number|null>(null);
  const updateNoteCount=useCallback((count:number)=>setNotesCount(count),[]);
  const [attentionOrigin,setAttentionOrigin]=useState<string|null>(null);

  useEffect(()=>{
    if(!toolsMenuOpen)return;
    function onOutsideClick(event:PointerEvent){
      if(event.target instanceof Node&&!toolsMenuRef.current?.contains(event.target)){
        setToolsMenuOpen(false);
      }
    }
    function onEscape(event:KeyboardEvent){
      if(event.key==="Escape"){
        setToolsMenuOpen(false);
        toolsMenuButtonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown",onOutsideClick);
    document.addEventListener("keydown",onEscape);
    return ()=>{
      document.removeEventListener("pointerdown",onOutsideClick);
      document.removeEventListener("keydown",onEscape);
    };
  },[toolsMenuOpen]);

  function focusTask(step:string,fromAttention=false) {
    setToolsMenuOpen(false);
    const task=canonicalStaffTask(step);
    if(task==="notes"){
      setActiveTask(null);
      setFocusStep(null);
      setToolsPanel("notes");
      setNotesEverOpened(true);
      setAttentionOrigin(null);
      requestAnimationFrame(()=>requestAnimationFrame(()=>
        document.getElementById("staff-applicant-tools")?.scrollIntoView({behavior:"smooth",block:"start"})));
      return;
    }
    if(!staffTaskPhase(task)){setActiveTask(null);return;}
    setToolsPanel(null);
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
    setToolsPanel(task==="notes"?"notes":null);
    setToolsMenuOpen(false);
    setNotesEverOpened(task==="notes");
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
  function openToolsPanel(panel:"notes"|"decisions"|"manage"){
    setToolsPanel(panel);
    setToolsMenuOpen(false);
    if(panel==="notes")setNotesEverOpened(true);
    requestAnimationFrame(()=>requestAnimationFrame(()=>
      document.getElementById("staff-applicant-tools")?.focus()));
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

  const inactiveFile=Boolean(row&&["on_hold","archived","declined","withdrawn"].includes(row.workflowState));
  const progress=useMemo(()=>row?credentialingProgress(row):null,[row]);
  const next=useMemo(()=>row?nextApplicantAction(row):null,[row]);
  const attention=useMemo(()=>row&&!inactiveFile?staffApplicantAttention(row,references,next,external,{drCases}):[],[row,references,next,external,drCases,inactiveFile]);
  const worklists=useMemo(()=>row?staffAttentionWorklists(attention,staff,row,{drCases}):{mine:[],others:[]},
    [attention,staff,row,drCases]);
  const waiting=useMemo(()=>row&&!inactiveFile?applicantWaitingItems(row,references,referencesLoaded):[],
    [row,references,referencesLoaded,inactiveFile]);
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

  if(!signedIn)return <Navigate to="/login" replace/>;
  if(error&&(!staff||!row))return <div className="wrap page-shell page-workspace"><h1>Applicant file unavailable</h1><p className="errors" role="alert">{error}</p><button className="btn btn-secondary" onClick={()=>window.location.reload()}>Try again</button> <Link className="back-link" to="/staff">Back to applicants</Link></div>;
  if(staff===undefined||row===undefined)return <div className="wrap page-shell page-workspace"><p className="muted" role="status">Loading credentialing file…</p></div>;
  if(!staff)return <div className="wrap page-shell page-workspace"><div className="errors">This account does not have credentialing staff access.</div></div>;
  if(!row)return <div className="wrap page-shell page-workspace"><div className="errors">{error||"Applicant not found, or this file is not visible to your staff role."}</div><Link className="btn btn-secondary" to="/staff">Back to applicants</Link></div>;

  const legal=String(details?.gettingAcquaintedAnswers?.legalName||"");
  const canManageTools=canManageApplicantFile(row,staff)
    &&!["awaiting_national","approved","credentialed"].includes(row.workflowState);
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
      </div>
      <div className="applicant-status-stack">
        <div className="progress-num"><span>Status</span>{prettyWorkflow(row.workflowState)}</div>
        <div className="staff-applicant-tools-menu-wrap" ref={toolsMenuRef}>
          <button ref={toolsMenuButtonRef} type="button" className="staff-applicant-tools-trigger"
            aria-expanded={toolsMenuOpen} aria-controls="staff-applicant-tools-menu"
            onClick={()=>setToolsMenuOpen(open=>!open)}>
            Tools <span aria-hidden="true">⌄</span>
          </button>
          <div id="staff-applicant-tools-menu" role="group" aria-label="Applicant tools"
            className="staff-applicant-tools-menu" hidden={!toolsMenuOpen}>
            <span className="staff-applicant-tools-menu-label">GO TO</span>
            <button type="button" onClick={()=>focusTask("application")}>
              Application <span aria-hidden="true">↗</span>
            </button>
            <button type="button" onClick={()=>focusTask("uploads")}>
              Documents <span aria-hidden="true">↗</span>
            </button>
            <button type="button" onClick={()=>focusTask("packet")}>
              Interview packet <span aria-hidden="true">↗</span>
            </button>
            <div className="staff-applicant-tools-menu-divider" role="separator"/>
            <span className="staff-applicant-tools-menu-label">STAFF RECORD</span>
            <button type="button" onClick={()=>openToolsPanel("notes")}>
              Staff notes {(notesCount??row.noteCount??0)>0&&<small>{notesCount??row.noteCount}</small>}
            </button>
            <button type="button" onClick={()=>openToolsPanel("decisions")}>
              Recent decisions
            </button>
            {canManageTools&&<button type="button" onClick={()=>openToolsPanel("manage")}>
              Manage file
            </button>}
          </div>
        </div>
      </div>
    </div>

    {error&&<div className="errors">{error}</div>}

    <section className="staff-file-control-workspace" id="staff-applicant-tools"
      aria-label="Applicant tool details" tabIndex={-1} hidden={!toolsPanel}>
      <div className="staff-file-control-workspace-content">
        <div className="staff-file-control-drawer-heading">
          <h3>{toolsPanel==="notes"?"Staff notes":toolsPanel==="decisions"?"Recent decisions":"Manage applicant"}</h3>
          <button type="button" className="staff-file-control-close" aria-label="Close applicant tools panel"
            onClick={()=>setToolsPanel(null)}>Close <span aria-hidden="true">×</span></button>
        </div>
        {notesEverOpened&&<div className="staff-notes-workspace-content" hidden={toolsPanel!=="notes"}>
          <ApplicantNotesPanel key={id} applicationId={id} onCountChange={updateNoteCount}/>
        </div>}
        {toolsPanel==="decisions"&&<div className="staff-recent-activity staff-recent-activity-embedded">
          {displayedActivity.length>0?<ol>{displayedActivity.map(event=><li key={event.key}>
            <span>{event.label}</span>
            {event.detail&&<small>{event.detail}</small>}
            <time dateTime={event.at}>{formatStamp(event.at)}</time>
          </li>)}</ol>:<p className="muted staff-activity-empty">No decisions recorded yet.</p>}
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
        </div>}
        {toolsPanel==="manage"&&canManageTools&&<ApplicantFileActions
          key={row.applicationId} row={row} staff={staff} embedded allowDelete
          onChanged={async()=>{await refresh();}}
          onDeleted={()=>navigate("/staff",{replace:true})}/>}
      </div>
    </section>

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
      {progress&&!inactiveFile&&<section className="applicant-file-progress staff-overview-progress" aria-label={"Credentialing progress: phase "+progress.phaseNumber+" of 5"}>
        <CredentialingPhaseTrack progress={progress} compact/>
        <div className="applicant-file-progress-copy">
          <div><strong>{progress.completed?"Credentialing complete":"Current phase: "+progress.phaseLabel}</strong></div>
        </div>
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
  </div>;
}
