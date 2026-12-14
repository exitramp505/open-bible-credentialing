
import {useEffect,useRef,useState,type ReactNode} from "react";
import {Link,Navigate,useNavigate,useParams,useSearchParams} from "react-router-dom";
import {commandCenterAccess,listApplicants,loadApplicant,updateApplicant,addRequirement,updateRequirement,listSourceReview,confirmSource,ignoreSource,syncJotform,getLaunchConfig,seedInitialPipeline,enrollNewIntake,loadNativeSubmission,loadNativeDocuments,openNativeDocument,loadOperationsOverview,type Applicant,type ApplicantWithRequirements,type Requirement,type SourceRecord,type NativeSubmission,type NativeDocument,type ReconciliationCheck} from "./commandCenterApi";
import {STAGES,STATUSES,WAITING,REQUIREMENT_STATUSES,dashboardSummary,filterApplicants,localDate,progressGroups,isInitialReview,suggestedNextAction,reviewExplanation,initialActionDraft,nextActionPatch,contactPatch,mergeSavedSection,latestApplicantProgress,cardNextAction,pipelineGroups,pipelineCellSymbol,progressDescription,progressStatusLabel,requirementPresentation,referenceProgress,APPLICANT_SORTS,DEFAULT_APPLICANT_SORT,validApplicantSort,sortApplicants,pendingSubmissionReviews} from "./commandCenterModel.js";
import {JOTFORM_FORMS} from "@shared/command-center-jotform.js";
import {documentInventory,UPLOAD_FORM_ID} from "@shared/command-center-documents.js";
import {answerText,sourceSection,jotformSubmissionUrl} from "@shared/command-center-native-records.js";
import {parseTabular,parseActiveRoster} from "@shared/command-center-pipeline.js";
import "./command-center.css";

type Labels=Record<string,string>;
const label=(labels:Labels,value:string)=>labels[value]||value;
const message=(e:unknown)=>e && typeof e==="object" && "message" in e ? String(e.message):"Something went wrong.";
function Choices({labels,empty}:{labels:Labels;empty?:string}) {return <>{empty!==undefined&&<option value="">{empty}</option>}{Object.entries(labels).map(([key,value])=><option key={key} value={key}>{value}</option>)}</>;}
function Gate({children}:{children:ReactNode}){
  const [access,setAccess]=useState<"loading"|"signed_out"|"denied"|"allowed">("loading");
  const [error,setError]=useState("");
  useEffect(()=>{let alive=true;void commandCenterAccess().then(x=>{if(alive)setAccess(x);}).catch(e=>{if(alive)setError(message(e));});return()=>{alive=false;};},[]);
  if(error)return <div className="wrap page-shell"><div role="alert" className="errors">Command Center is not available: {error}. The existing pathway is still accessible in Settings.</div><Link to="/settings?section=pathway-applicants">Pathway Applicants</Link></div>;
  if(access==="loading")return <div className="wrap page-shell"><p className="muted">Loading Command Center…</p></div>;
  if(access==="signed_out")return <Navigate to="/login" replace/>;
  if(access==="denied")return <div className="wrap page-shell"><p className="errors">This account has not been enabled for the internal Command Center.</p><Link to="/settings?section=pathway-applicants">Pathway Applicants</Link></div>;
  return <>{children}</>;
}
function useApplicants(refreshKey=""){
  const [rows,setRows]=useState<ApplicantWithRequirements[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(true);
  useEffect(()=>{let alive=true;setLoading(true);setError("");void listApplicants().then(r=>{if(alive)setRows(r);}).catch(e=>{if(alive)setError(message(e));}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[refreshKey]);
  return {rows,error,loading};
}

const profileUrl=(id:string,key?:string)=>"/staff/applicants/"+id+(key?"?requirement="+encodeURIComponent(key):"");
const reviewUrl=(id?:string,applicantId?:string)=>"/staff/applicants?view=review"+(id?"&submission="+encodeURIComponent(id):"")+(applicantId?"&applicant="+encodeURIComponent(applicantId):"");
function ApplicantReviewLink({applicant,sources}:{applicant:Applicant;sources:ApplicantWithRequirements["cc_source_records"]}){
 const pending=pendingSubmissionReviews(applicant,sources);
 if(!pending.length)return null;
 const title=pending.length===1?"Review form":"Review "+pending.length+" forms";
 return <Link className="cc-context-review" to={reviewUrl(pending.length===1?pending[0].id:undefined,applicant.id)} title="Confirm an unresolved submitted form" aria-label={title+" for "+applicant.full_name}><span aria-hidden="true" className="cc-review-indicator">!</span>{title}</Link>;
}

function ProgressLegend(){return <div className="cc-legend" aria-label="Requirement status legend"><span><i data-state="verified"/> Complete</span><span><i data-state="in_progress"/> In progress</span><span><i data-state="received"/> Received / review</span><span><i data-state="missing"/> Outstanding</span><span><i data-state="waived"/> Waived / N/A</span></div>;}

function ProgressTrack({applicantId,requirements,sources=[],onOpen}:{applicantId:string;requirements:Requirement[];sources?:ApplicantWithRequirements["cc_source_records"];onOpen?:(key:string)=>void}){
  if(!requirements?.length)return <p className="cc-progress-empty">Requirements not configured.</p>;
  const groups=progressGroups(requirements,sources);
  return <div className="cc-progress" aria-label="Credentialing requirements">{groups.map(g=><div className="cc-progress-group" key={g.title}><span className="cc-progress-heading">{g.title}</span><div className="cc-progress-items">{g.items.map(item=>{
    const name=item.requirement?.label||item.shortLabel,description=progressDescription(item);
    const contents=<><span className="cc-progress-segment" aria-hidden="true"/><span className="cc-progress-label">{item.shortLabel}</span></>;
    const accessible={className:"cc-progress-step","data-state":item.status,title:name+" — "+description,"aria-label":name+": "+description+". Open requirement."};
    return onOpen?<button type="button" key={item.key} {...accessible} onClick={()=>onOpen(item.key)}>{contents}</button>:<Link key={item.key} {...accessible} to={profileUrl(applicantId,item.key)}>{contents}</Link>;
  })}</div></div>)}</div>;
}
function ApplicantCards({rows,showLegend=true}:{rows:ApplicantWithRequirements[];showLegend?:boolean}){
  if(!rows.length)return <div className="cc-empty">No applicants match this view.</div>;
  return <>{showLegend&&<ProgressLegend/>}<div className="cc-applicant-list">{rows.map(a=>{
    const action=cardNextAction(a),progress=latestApplicantProgress(a);
    return <article className="cc-applicant-card" key={a.id}>
      <header className="cc-applicant-head"><div><div className="cc-name-with-review"><Link to={profileUrl(a.id)} className="cc-applicant-name">{a.full_name}</Link><ApplicantReviewLink applicant={a} sources={a.cc_source_records}/></div><p>{[a.credential_type,a.district].filter(Boolean).join(" · ")||"Credentialing applicant"}</p></div><div className="cc-card-meta"><Link className="cc-open-file" to={profileUrl(a.id)}>Open file <span aria-hidden="true">›</span></Link>{progress&&<span className="cc-last-progress" title={progress.label}>Last recorded progress <time dateTime={progress.date}>{new Date(progress.date+"T12:00:00Z").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"})}</time></span>}</div></header>
      <ProgressTrack applicantId={a.id} requirements={a.cc_requirements} sources={a.cc_source_records}/>
      {action&&<footer className="cc-card-action"><div><span className="cc-action-label">Next step</span><Link to={profileUrl(a.id)}>{action.text}</Link></div><div className="cc-owner">{action.owner&&<span>{action.owner}</span>}{action.followUp&&<small>{action.followUp<=localDate()?"Due "+action.followUp:"Follow up "+action.followUp}</small>}</div></footer>}
    </article>;
  })}</div></>;
}

/** Local preference is presentation only. No applicant data is stored here. */
function usePipelineView(key:string){
  const [pipeline,setPipeline]=useState(()=>{try{return window.localStorage.getItem(key)==="pipeline";}catch{return false;}});
  function selectPipeline(value:boolean){setPipeline(value);try{window.localStorage.setItem(key,value?"pipeline":"default");}catch{/* storage may be unavailable */}}
  return [pipeline,selectPipeline] as const;
}
function ViewSwitch({pipeline,onChange,defaultLabel}:{pipeline:boolean;onChange:(value:boolean)=>void;defaultLabel:string}){
  return <div className="cc-view-switch" role="group" aria-label="Display view"><button type="button" aria-pressed={!pipeline} onClick={()=>onChange(false)}><span aria-hidden="true" className="cc-view-icon cc-view-icon-list"/>{defaultLabel}</button><button type="button" aria-pressed={pipeline} onClick={()=>onChange(true)}><span aria-hidden="true" className="cc-view-icon cc-view-icon-grid"/>Pipeline</button></div>;
}
function PipelineMatrix({rows,showLegend=true}:{rows:ApplicantWithRequirements[];showLegend?:boolean}){
  if(!rows.length)return <div className="cc-empty">No applicants match this view.</div>;
  const groups=pipelineGroups([]);
  return <div className="cc-matrix-section">
    {showLegend&&<ProgressLegend/>}
    <div className="cc-matrix-scroll" role="region" aria-label="Applicant credentialing progress; scroll for all requirements" tabIndex={0}>
      <table className="cc-matrix" aria-label="Applicant credentialing pipeline">
        <colgroup><col className="cc-matrix-name-col"/></colgroup>
        {groups.map(g=><colgroup key={g.title}><col span={g.items.length}/></colgroup>)}
        <thead>
          <tr><th rowSpan={2} scope="col" className="cc-matrix-person cc-matrix-person-heading">Applicant</th>{groups.map(g=><th className="cc-matrix-group" key={g.title} colSpan={g.items.length} scope="colgroup">{g.title}</th>)}</tr>
          <tr>{groups.flatMap(g=>g.items.map((item,i)=><th key={item.key} scope="col" className={i===0?"cc-matrix-column cc-matrix-boundary":"cc-matrix-column"} title={item.shortLabel}>{item.heading}</th>))}</tr>
        </thead>
        <tbody>{rows.map(a=>{
          const progress=latestApplicantProgress(a);
          return <tr key={a.id}>
            <th scope="row" className="cc-matrix-person"><div className="cc-name-with-review"><Link to={profileUrl(a.id)} className="cc-matrix-name">{a.full_name}</Link><ApplicantReviewLink applicant={a} sources={a.cc_source_records}/></div><div className="cc-matrix-meta">{a.credential_type&&<span>{a.credential_type}</span>}{progress&&<time dateTime={progress.date} title={"Last recorded progress: "+progress.label}>{new Date(progress.date+"T12:00:00Z").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"})}</time>}</div></th>
            {pipelineGroups(a.cc_requirements,a.cc_source_records).flatMap(g=>g.items.map((item,i)=>{
              const r=item.requirement,name=r?.label||item.shortLabel,description=progressDescription(item);
              return <td key={item.key} className={i===0?"cc-matrix-cell cc-matrix-boundary":"cc-matrix-cell"}><Link className="cc-matrix-mark" data-state={item.status} to={profileUrl(a.id,item.key)} title={a.full_name+" · "+name+" — "+description} aria-label={a.full_name+": "+name+", "+description+". Open requirement."}><span aria-hidden="true">{pipelineCellSymbol(item.status)}</span></Link></td>;
            }))}
          </tr>;
        })}</tbody>
      </table>
    </div>
  </div>;
}

const APPLICANT_SORT_KEY="cc-applicant-sort";
function useApplicantSort(){
 const [sort,setSort]=useState<string>(()=>{try{return validApplicantSort(window.localStorage.getItem(APPLICANT_SORT_KEY));}catch{return DEFAULT_APPLICANT_SORT;}});
 useEffect(()=>{const sync=(e:StorageEvent)=>{if(e.key===APPLICANT_SORT_KEY)setSort(validApplicantSort(e.newValue));};window.addEventListener("storage",sync);return()=>window.removeEventListener("storage",sync);},[]);
 function selectSort(value:string){const next=validApplicantSort(value);setSort(next);try{window.localStorage.setItem(APPLICANT_SORT_KEY,next);}catch{/* presentation preference only */}}
 return [sort,selectSort] as const;
}
type ApplicantToolPanel="search"|"filter"|"sort";
function ApplicantToolIcon({kind}:{kind:ApplicantToolPanel}){
 return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{kind==="search"?<><circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4 4"/></>:kind==="filter"?<><path d="M4 6h16M7 12h10M10 18h4"/><circle cx="9" cy="6" r="1.6" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.6" fill="currentColor" stroke="none"/></>:<><path d="M8 4v16m-4-4 4 4 4-4M15 5h5m-5 5h4m-4 5h3"/></>}</svg>;
}
function ApplicantTools({query,onQuery,status,onStatus,waiting,onWaiting,stage,onStage,sort,onSort,extraFilters=0,onReset}:{query:string;onQuery:(s:string)=>void;status?:string;onStatus?:(s:string)=>void;waiting:string;onWaiting:(s:string)=>void;stage:string;onStage:(s:string)=>void;sort:string;onSort:(s:string)=>void;extraFilters?:number;onReset:()=>void}){
 const [panel,setPanel]=useState<ApplicantToolPanel|null>(null);
 const root=useRef<HTMLDivElement>(null),search=useRef<HTMLInputElement>(null),trigger=useRef<HTMLButtonElement|null>(null),panelRef=useRef<HTMLDivElement>(null);
 const filterCount=Number(Boolean(status&&status!=="active"))+Number(Boolean(waiting))+Number(Boolean(stage))+extraFilters;
 function close(restore=false){setPanel(null);if(restore)trigger.current?.focus({preventScroll:true});}
 useEffect(()=>{if(!panel)return;const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))setPanel(null);};const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"){event.preventDefault();setPanel(null);trigger.current?.focus({preventScroll:true});}};document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);if(panel==="search")search.current?.focus();else panelRef.current?.querySelector<HTMLElement>("select,button:not([disabled])")?.focus();return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};},[panel]);
 function toggle(kind:ApplicantToolPanel,button:HTMLButtonElement){trigger.current=button;setPanel(p=>p===kind?null:kind);}
 return <div className="cc-applicant-toolbar" ref={root}>
  <div className="cc-tool-buttons" role="group" aria-label="Applicant list controls">
   <button type="button" className="cc-tool-button" aria-expanded={panel==="search"} aria-controls="cc-applicant-tool-panel" aria-label={query?"Search applicants, search active":"Search applicants"} title={query?"Search active: "+query:"Search applicants"} onClick={e=>toggle("search",e.currentTarget)}><ApplicantToolIcon kind="search"/><span>Search</span>{query&&<span className="cc-tool-active-dot" aria-hidden="true"/>}</button>
   <button type="button" className="cc-tool-button" aria-expanded={panel==="filter"} aria-controls="cc-applicant-tool-panel" aria-label={filterCount?"Filters, "+filterCount+" active":"Filters"} onClick={e=>toggle("filter",e.currentTarget)}><ApplicantToolIcon kind="filter"/><span>Filters</span>{filterCount>0&&<small>{filterCount}</small>}</button>
   <button type="button" className="cc-tool-button" aria-expanded={panel==="sort"} aria-controls="cc-applicant-tool-panel" aria-label={"Sort applicants: "+APPLICANT_SORTS[validApplicantSort(sort)]} title={APPLICANT_SORTS[validApplicantSort(sort)]} onClick={e=>toggle("sort",e.currentTarget)}><ApplicantToolIcon kind="sort"/><span>Sort</span></button>
   {(query||filterCount>0)&&<button className="cc-tool-clear" type="button" onClick={()=>{onReset();close();}}>Clear filters</button>}
  </div>
  {panel&&<div className="cc-tool-popover" id="cc-applicant-tool-panel" ref={panelRef} aria-label={panel==="search"?"Search applicants":panel==="filter"?"Filter applicants":"Sort applicants"}>
   {panel==="search"?<form onSubmit={e=>{e.preventDefault();close(true);}}><label>Search applicants<input ref={search} type="search" value={query} placeholder="Name, email, district…" onChange={e=>onQuery(e.target.value)}/></label><div className="cc-tool-popover-actions">{query&&<button type="button" className="cc-tool-clear" onClick={()=>{onQuery("");search.current?.focus();}}>Clear</button>}<button className="cc-tool-done" type="submit">Done</button></div></form>:panel==="filter"?<>
    {onStatus&&<label>Status<select value={status||"active"} onChange={e=>onStatus(e.target.value)}><Choices labels={STATUSES}/></select></label>}
    <label>Waiting on<select value={waiting} onChange={e=>onWaiting(e.target.value)}><Choices labels={WAITING} empty="All owners"/></select></label>
    <label>Stage<select value={stage} onChange={e=>onStage(e.target.value)}><Choices labels={STAGES} empty="All stages"/></select></label>
    <div className="cc-tool-popover-actions"><button type="button" className="cc-tool-clear" onClick={()=>{onReset();close(true);}}>Reset filters</button><button type="button" className="cc-tool-done" onClick={()=>close(true)}>Done</button></div>
   </>:<><div className="cc-tool-popover-title">Sort by</div><div className="cc-sort-options">{Object.entries(APPLICANT_SORTS).map(([key,name])=><button type="button" key={key} className="cc-sort-option" aria-pressed={sort===key} onClick={()=>{onSort(key);close(true);}}><span>{name}</span>{sort===key&&<span aria-hidden="true">✓</span>}</button>)}</div><p className="cc-sort-note">Undated records appear last. Start dates use the recorded intake, not the import date.</p></>}
  </div>}
 </div>;
}
function DashboardPipeline({rows}:{rows:ApplicantWithRequirements[]}){
  const [query,setQuery]=useState(""),[stage,setStage]=useState(""),[waiting,setWaiting]=useState("");
  const [sort,setSort]=useApplicantSort();
  const visible=sortApplicants(filterApplicants(rows,{status:"active",query,stage,waiting}),sort) as ApplicantWithRequirements[];
  return <>
    <div className="cc-list-toolbar"><ProgressLegend/><ApplicantTools query={query} onQuery={setQuery} stage={stage} onStage={setStage} waiting={waiting} onWaiting={setWaiting} sort={sort} onSort={setSort} onReset={()=>{setQuery("");setStage("");setWaiting("");}}/></div>
    <PipelineMatrix rows={visible} showLegend={false}/>
  </>;
}
function DashboardSubmissionAttention({sources,sourceError,pipeline}:{sources:SourceRecord[]|null;sourceError:boolean;pipeline:boolean}){
 if(sourceError)return <section className="card cc-panel cc-section-head"><div><h2>Submission check unavailable</h2><p className="muted">The outstanding submission queue could not load.</p></div><Link className="btn btn-secondary" to={reviewUrl()}>Retry</Link></section>;
 if(!sources?.length)return null;
 const groups=[{title:"New inquiries",subtitle:"New East applicants awaiting a decision to begin.",records:sources.filter(s=>s.match_status==="new_intake")},{title:"Forms needing confirmation",subtitle:"Only submitted forms whose applicant identity needs confirmation.",records:sources.filter(s=>s.match_status==="needs_review")}].filter(g=>g.records.length);
 if(!groups.length)return null;
 if(pipeline)return <div className="cc-submission-alert"><span>{groups.map(g=>g.records.length+" "+g.title.toLowerCase()).join(" · ")}</span><Link className="cc-context-review" to={reviewUrl()}><span className="cc-review-indicator" aria-hidden="true">!</span>Review</Link></div>;
 return <>{groups.map(g=><section className="card cc-panel" key={g.title}><div className="cc-section-head"><div><h2>{g.title}</h2><p className="cc-subtitle">{g.subtitle}</p></div>{g.records.length>5&&<Link to={reviewUrl()}>View all</Link>}</div>{g.records.slice(0,5).map(s=><Link key={s.id} className="cc-work-item" to={reviewUrl(s.id)}><div><strong>{s.cc_applicants?.full_name||String(s.metadata.applicant_name||"Applicant")}</strong><span>{String(s.metadata.form_title||"Jotform submission")}</span></div><span className="cc-work-reason">{s.match_status==="new_intake"?"Decide on intake":"Verify identity"}</span><span className="cc-chevron" aria-hidden="true">›</span></Link>)}</section>)}</>;
}

const INTEGRATION_NAMES:Record<string,string>={jotform:"Jotform",gmail:"Credentialing email",pathwright:"Pathwright",background_check:"Background screening",payment:"Application payments",documents:"Original documents",worker:"Administrative worker"};
function OperationsOverview(){
 const [data,setData]=useState<Awaited<ReturnType<typeof loadOperationsOverview>>|null>(null),[error,setError]=useState(false);
 useEffect(()=>{let live=true;void loadOperationsOverview().then(r=>{if(live)setData(r);}).catch(()=>{if(live)setError(true);});return()=>{live=false;};},[]);
 if(error)return <section className="card cc-panel"><h2>Automation</h2><p className="muted">The integration status could not load.</p></section>;
 if(!data)return null;
 const blocked=data.integrations.filter(s=>s.status==="blocked");
 return <>
 {blocked.length>0&&<section className="card cc-panel"><h2>Integration issues</h2>{blocked.map(s=><div key={s.source} className="cc-stat-line"><div><strong>{INTEGRATION_NAMES[s.source]||s.source}</strong><p className="muted">{s.detail}</p></div><span className="cc-due">Blocked</span></div>)}</section>}
 <details className="card cc-panel"><summary>Automation and source checks</summary>{data.integrations.map(s=><div key={s.source} className="cc-stat-line"><div><strong>{INTEGRATION_NAMES[s.source]||s.source}</strong><p className="muted">{s.detail||"No detail yet."}</p></div><div><small>{({healthy:"Up to date",partial:"Partial",blocked:"Blocked",not_checked:"Not checked"})[s.status]}</small>{s.checked_at&&<small>{new Date(s.checked_at).toLocaleString()}</small>}</div></div>)}</details>
 {data.events.length>0&&<details className="card cc-panel" open><summary>Recent administrative activity</summary>{data.events.slice(0,8).map(e=><Link key={e.id} className="cc-work-item" to={profileUrl(e.applicant_id)}><div><strong>{e.cc_applicants?.full_name||"Applicant"}</strong><span>{String(e.details.summary||"Updated record")}</span></div><small>{new Date(e.created_at).toLocaleString()}</small></Link>)}</details>}
 </>;
}

function Dashboard(){
  const {rows,error,loading}=useApplicants();
  const [pipeline,setPipeline]=usePipelineView("cc-dashboard-view");
  const [sources,setSources]=useState<SourceRecord[]|null>(null),[sourceError,setSourceError]=useState(false),[launch,setLaunch]=useState<Awaited<ReturnType<typeof getLaunchConfig>>|undefined>(undefined),[launchError,setLaunchError]=useState(false);
  useEffect(()=>{let alive=true;void listSourceReview().then(r=>{if(alive)setSources(r);}).catch(()=>{if(alive)setSourceError(true);});return()=>{alive=false;};},[]);
  useEffect(()=>{let alive=true;void getLaunchConfig().then(r=>{if(alive)setLaunch(r);}).catch(()=>{if(alive)setLaunchError(true);});return()=>{alive=false;};},[]);
  const today=localDate(),attention=dashboardSummary(rows,today).attention as ApplicantWithRequirements[];
  const work=attention.filter(a=>!isInitialReview(a));
  return <div className="wrap wide page-shell page-workspace cc-page">
    <header className="cc-header"><div><h1>Credentialing overview</h1><p className="cc-subtitle">{pipeline?"Applicant progress at a glance.":"Your next steps, in one place."}</p></div><div className="cc-actions"><ViewSwitch pipeline={pipeline} onChange={setPipeline} defaultLabel="Work queue"/><Link className="btn btn-secondary" to="/staff/applicants">View applicants</Link></div></header>
    {!error&&!loading&&<DashboardSubmissionAttention sources={sources} sourceError={sourceError} pipeline={pipeline}/>}
    {error?<div className="errors" role="alert">{error}</div>:loading?<p className="muted">Loading credentialing work…</p>:pipeline?<DashboardPipeline rows={rows}/>:<>
      {launchError?<div className="errors">Initial import status could not load.</div>:launch===undefined?<p className="muted">Checking initial setup…</p>:launch===null?<section className="card cc-panel"><h2>Import existing applicants</h2><p className="muted">One-time import of active East applicants from the pipeline spreadsheet.</p><Link className="btn btn-primary cc-start" to="/staff/applicants?view=import">Initial pipeline import</Link></section>:null}
      {work.length>0&&<section className="card cc-panel"><h2>Needs your attention</h2><div className="cc-work-list">{work.map(a=><Link key={a.id} className="cc-work-item" to={profileUrl(a.id)}><div><strong>{a.full_name}</strong><span>{a.next_action||"Set next action"}</span>{a.assigned_to&&<small>{a.assigned_to}</small>}</div><div className="cc-work-reason">{a.follow_up_on&&a.follow_up_on<=today?<span className="cc-due">{a.follow_up_on===today?"Due today":"Overdue · "+a.follow_up_on}</span>:<span>{a.waiting_on==="ready"?"Ready to advance":"Staff action needed"}</span>}<small>{label(STAGES,a.stage)}</small></div><span className="cc-chevron" aria-hidden="true">›</span></Link>)}</div></section>}

      {launch&&work.length===0&&sources?.length===0&&!sourceError&&<section className="card cc-panel"><h2>No staff decisions queued</h2><p className="muted">See the integration status below for incomplete source checks.</p></section>}
      {launch&&<OperationsOverview/>}
    </>}
  </div>;
}
function Applicants(){
  const [pipeline,setPipeline]=usePipelineView("cc-applicants-view");
  const [sort,setSort]=useApplicantSort();
  const [params,setParams]=useSearchParams();const {rows,error,loading}=useApplicants(params.get("view")||"");const [query,setQuery]=useState("");const [launch,setLaunch]=useState<Awaited<ReturnType<typeof getLaunchConfig>>|undefined>(undefined);
  useEffect(()=>{let alive=true;void getLaunchConfig().then(r=>{if(alive)setLaunch(r);}).catch(()=>{});return()=>{alive=false;};},[]);
  const status=params.get("status")||"active",waiting=params.get("waiting")||"",stage=params.get("stage")||"";
  const view=params.get("view");
  function setFilter(key:string,value:string){const p=new URLSearchParams(params);if(value)p.set(key,value);else p.delete(key);setParams(p);}
  let visible=filterApplicants(rows,{status,query,waiting,stage}) as ApplicantWithRequirements[];
  if(params.has("attention"))visible=dashboardSummary(visible,localDate()).attention;
  if(params.has("due"))visible=visible.filter(a=>a.follow_up_on&&a.follow_up_on<=localDate());
  if(params.has("initial"))visible=visible.filter(isInitialReview);
  visible=sortApplicants(visible,sort) as ApplicantWithRequirements[];
  const extraFilters=["attention","due","initial"].filter(k=>params.has(k)).length;
  return <div className={"wrap wide page-shell page-workspace cc-page"+(!view?" cc-applicants-workspace"+(pipeline?" cc-applicants-pipeline":""):"")}>
  <header className="cc-header"><div><h1>{view==="review"?"Review submissions":view==="import"?"Initial import":"Applicants"}</h1>{!view&&<p className="cc-subtitle">See each applicant's progress and next step.</p>}</div><div className="cc-actions">{view?<Link className="btn btn-secondary" to={view==="review"&&params.get("applicant")?profileUrl(params.get("applicant")!):"/staff/applicants"}>{view==="review"&&params.get("applicant")?"Back to applicant":"Back to applicants"}</Link>:<><ViewSwitch pipeline={pipeline} onChange={setPipeline} defaultLabel="Cards"/>{launch===null&&<Link className="btn btn-secondary" to="/staff/applicants?view=import">Initial pipeline import</Link>}</>}</div></header>
  {error?<div className="errors" role="alert">{error}</div>:loading?<p className="muted">Loading applicants…</p>:view==="review"?<Review/>:view==="import"?<PipelineSeed/>:<>
    <div className="cc-list-toolbar"><ProgressLegend/><ApplicantTools query={query} onQuery={setQuery} status={status} onStatus={v=>setFilter("status",v)} waiting={waiting} onWaiting={v=>setFilter("waiting",v)} stage={stage} onStage={v=>setFilter("stage",v)} sort={sort} onSort={setSort} extraFilters={extraFilters} onReset={()=>{setParams({});setQuery("");}}/></div>
    {params.has("initial")&&<p className="cc-filter-note">Imported files needing an initial next action.</p>}
    {(params.has("attention")||params.has("due"))&&<p className="cc-filter-note">{params.has("attention")?"Applicants who need attention.":"Due follow-ups."}</p>}
    {pipeline?<PipelineMatrix rows={visible} showLegend={false}/>:<ApplicantCards rows={visible} showLegend={false}/>}
  </>}</div>;
}
function PipelineSeed(){
  const navigate=useNavigate(),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[paste,setPaste]=useState(""),[startDate,setStartDate]=useState(localDate()),[preview,setPreview]=useState<ReturnType<typeof parseActiveRoster>|null>(null),[launch,setLaunch]=useState<Awaited<ReturnType<typeof getLaunchConfig>>|undefined>(undefined);
  useEffect(()=>{let alive=true;void getLaunchConfig().then(r=>{if(alive)setLaunch(r);}).catch(e=>{if(alive)setError(message(e));});return()=>{alive=false;};},[]);
  function analyze(){setError("");setPreview(null);try{setPreview(parseActiveRoster(parseTabular(paste)));}catch(e){setError(message(e));}}
  async function save(){if(!preview||!startDate||busy)return;setBusy(true);setError("");try{const r=await seedInitialPipeline(paste,startDate);setNotice("Initial applicants imported. The Command Center now owns these records; the spreadsheet is no longer needed.");setLaunch({seeded_at:new Date().toISOString(),intake_start_date:r.intake_start_date});setPreview(null);setPaste("");}catch(e){setError(message(e));}finally{setBusy(false);}}
  return <section className="card cc-panel"><div className="cc-section-head"><h2>Initial pipeline import</h2><Link to="/staff/applicants">Back to applicants</Link></div>{error&&<div className="errors" role="alert">{error}</div>}{notice&&<p className="ok" role="status">{notice}</p>}{launch===undefined?<p className="muted">Checking setup…</p>:launch?<><p>The initial spreadsheet import is complete. New East inquiries are eligible from {launch.intake_start_date}. The spreadsheet is not synchronized.</p><button className="btn btn-secondary cc-start" onClick={()=>{navigate("/staff/applicants");window.location.reload();}}>View applicants</button></>:<><p className="muted">Copy columns A–T, including the header, from the main <a href="https://docs.google.com/spreadsheets/d/1ptxSLXjeozYmpgL2_1lwh4S_754dM9_sURwTAe0DjTc/edit" target="_blank" rel="noreferrer">Credentialing Pipeline</a> tab. Only Active rows are included. This is a one-time import; no ongoing Google connection is required.</p><label>Initial spreadsheet rows<textarea required rows={6} value={paste} disabled={busy} onChange={e=>{setPaste(e.target.value);setPreview(null);}}/></label><label>New East intake start date<input type="date" required value={startDate} disabled={busy} onChange={e=>setStartDate(e.target.value)}/></label><p className="muted">Choose the calendar date in Jotform from which new East inquiries may enter the review queue. Earlier inquiries will only be linked to existing active applicants.</p><button className="btn btn-secondary cc-start" disabled={busy||!paste.trim()} onClick={analyze}>Preview initial applicants</button>{preview&&<><div className="cc-table-scroll"><table className="table cc-table"><thead><tr><th>Applicant</th><th>Credential</th></tr></thead><tbody>{preview.map(a=><tr key={a.full_name}><td>{a.full_name}</td><td>{a.credential_type||"—"}</td></tr>)}</tbody></table></div><button className="btn btn-primary cc-start" disabled={busy||!startDate} onClick={()=>void save()}>{busy?"Importing…":"Import initial applicants"}</button></>}</>}</section>;
}

function Review(){
  const navigate=useNavigate(),[params,setParams]=useSearchParams();
  const [sources,setSources]=useState<SourceRecord[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[rejectId,setRejectId]=useState("");
  const [formId,setFormId]=useState(JOTFORM_FORMS[0].id),[since,setSince]=useState("");
  const selected=params.get("submission"),applicantScope=params.get("applicant")||undefined;
  const queueUrl=reviewUrl(undefined,applicantScope);
  async function refresh(){setLoading(true);setError("");try{setSources(await listSourceReview(applicantScope));}catch(e){setError(message(e));}finally{setLoading(false);}}
  useEffect(()=>{void refresh();},[applicantScope]);
  async function perform(work:()=>Promise<unknown>,success?:string){setBusy(true);setError("");setNotice("");try{await work();setRejectId("");if(success){setNotice(success);if(selected)setParams(applicantScope?{view:"review",applicant:applicantScope}:{view:"review"});}await refresh();}catch(e){setError(message(e));}finally{setBusy(false);}}
  const visible=selected?sources.filter(s=>s.id===selected):sources;
  return <div className="cc-review-page">
  <section className="cc-review-intro"><div><h2>{selected?"Confirm this submission":applicantScope?"Confirm this applicant's forms":"Submission confirmation queue"}</h2><p className="cc-subtitle">Verify identity here, not the applicant's eligibility or assessment results. Confirming links the form and records receipt.</p></div>{selected&&<Link to={queueUrl}>{applicantScope?"Other pending forms":"View all pending submissions"}</Link>}</section>
  {notice&&<p className="ok" role="status">{notice}</p>}{error&&<div className="errors" role="alert">{error}</div>}
  {loading?<p className="muted">Loading submissions…</p>:visible.length===0?<div className="card cc-panel"><p className="cc-empty">{selected?"This submission is no longer awaiting review.":"No submissions need confirmation."}</p>{applicantScope?<Link to={profileUrl(applicantScope)}>Back to applicant</Link>:selected&&<Link to={queueUrl}>Return to review queue</Link>}</div>:visible.map(s=>{
    const newIntake=s.match_status==="new_intake",applicant=s.cc_applicants,sourceName=String(s.metadata.applicant_name||"Not provided"),sourceEmail=String(s.metadata.applicant_email||"Not provided"),sourceTitle=String(s.metadata.form_title||"Jotform");
    return <article key={s.id} className="cc-review-card">
      <header className="cc-review-heading"><div><span className="cc-action-label">{newIntake?"New inquiry":"Identity check"}</span><h3>{applicant?.full_name||sourceName}</h3><p>{sourceTitle} · {String(s.metadata.source_date||"Date unknown")}</p></div></header>
      <div className="cc-review-reason"><strong>{newIntake?"Should we begin credentialing?":"Why this needs your attention"}</strong><p>{reviewExplanation(s)}</p></div>
      <div className="cc-compare">
        <div><h4>Submitted in Jotform</h4><dl><dt>Name</dt><dd>{sourceName}</dd><dt>Applicant email</dt><dd>{sourceEmail}</dd><dt>Region</dt><dd>{String(s.metadata.region||"Unknown")}</dd></dl><NativeSubmissionView source={s}/></div>
        {!newIntake&&<div><h4>Suggested applicant file</h4>{applicant?<><dl><dt>Name</dt><dd>{applicant.full_name}</dd><dt>Saved email</dt><dd>{applicant.email||"Not on file"}</dd></dl><Link to={profileUrl(applicant.id)} target="_blank" rel="noreferrer">Open applicant file ↗</Link></>:<p className="muted">Applicant information unavailable. Keep this item pending.</p>}</div>}
      </div>
      <div className="cc-review-decision"><p>{newIntake?"Add to the process only when you are ready to work with this applicant.": "If the form belongs to this person, confirm the match. This records receipt only; it does not approve references, grades or credentials."}</p>
      {rejectId===s.id?<div className="cc-dismiss"><p>{newIntake?"Dismiss this inquiry from the review queue?":"Dismiss this suggested match? It will no longer appear in the review queue, but the source record is preserved."}</p><div className="cc-actions"><button className="btn btn-secondary" disabled={busy} onClick={()=>setRejectId("")}>Cancel</button><button className="btn danger" disabled={busy} onClick={()=>void perform(()=>ignoreSource(s.id),"Review dismissed. The original submission was not changed.")}>Dismiss</button></div></div>:<div className="cc-actions cc-decision-actions">
      {newIntake?<button className="btn btn-primary" disabled={busy} onClick={()=>void perform(async()=>{const r=await enrollNewIntake(s.id);navigate(profileUrl(r.applicantId));})}>Add to process</button>:<button className="btn btn-primary" disabled={busy||!applicant} onClick={()=>void perform(()=>confirmSource(s.id),"Match confirmed. The form is linked to "+(applicant?.full_name||"the applicant")+" and receipt recorded.")}>Confirm — same applicant</button>}
      <button className="btn btn-secondary" disabled={busy} onClick={()=>setRejectId(s.id)}>{newIntake?"Do not enroll":"Not the same applicant"}</button>{selected&&<Link to={applicantScope?profileUrl(applicantScope):queueUrl} className="cc-later">Review later</Link>}</div>}</div>
    </article>;
  })}
  {!applicantScope&&<details className="card cc-panel cc-sync-panel"><summary>Retrieve additional Jotform submissions</summary><p className="muted">Scan only the current numbered East forms. Unknown historical inquiries and other regions are excluded.</p><form className="cc-filters" onSubmit={e=>{e.preventDefault();void perform(async()=>{const r=await syncJotform(formId,since);setNotice(r.inserted?"New eligible submissions retrieved.":"No new eligible submissions.");if(r.unclassified)setNotice(n=>n+" Some submissions had an unrecognized region and were excluded.");});}}><label>Form<select value={formId} onChange={e=>setFormId(e.target.value)}>{JOTFORM_FORMS.map(f=><option key={f.id} value={f.id}>{f.title}</option>)}</select></label><label>Optional historical cutoff<input type="date" value={since} max={localDate()} onChange={e=>setSince(e.target.value)}/></label><button className="btn btn-secondary" disabled={busy}>Scan form</button></form></details>}
  </div>;
}



function JotformSubmissionLink({source}:{source:SourceRecord}){
  const url=jotformSubmissionUrl(source);
  return url?<a className="btn btn-secondary cc-jotform-link" href={url} target="_blank" rel="noopener noreferrer" title="Open the original submission in Jotform (new tab)">View in Jotform ↗</a>:null;
}
function NativeSubmissionView({source,expanded=false}:{source:SourceRecord;expanded?:boolean}){
  const [opened,setOpened]=useState(expanded),[record,setRecord]=useState<NativeSubmission|null|undefined>(undefined),[error,setError]=useState("");
  useEffect(()=>{if(!opened||record!==undefined)return;let alive=true;void loadNativeSubmission(source.id).then(r=>{if(alive)setRecord(r);}).catch(e=>{if(alive)setError(message(e));});return()=>{alive=false;};},[opened,source.id,record]);
  return <details className="cc-native-submission" open={expanded||undefined} onToggle={e=>setOpened(e.currentTarget.open)}><summary><span>{String(source.metadata.form_title||"Submitted form")}</span><small>{String(source.metadata.source_date||"").slice(0,10)}</small></summary>{opened&&<div className="cc-native-answers">{jotformSubmissionUrl(source)&&<div className="cc-actions cc-native-source-actions"><JotformSubmissionLink source={source}/></div>}{error?<p className="errors">{error}</p>:record===undefined?<p className="muted">Loading imported answers…</p>:record===null?<p className="muted">Submission receipt is linked; its answers have not yet been imported.</p>:record.answers.length===0?<p className="muted">No text answers were recorded.</p>:record.answers.map(a=><div className="cc-native-answer" key={a.id}><strong>{a.question}</strong><p>{answerText(a.answer)}</p></div>)}</div>}</details>;
}
function RequirementRow({id,name,status,description,onOpen}:{id:string;name:string;status:string;description:string;onOpen:()=>void}){
  return <button type="button" id={id} className="cc-file-section cc-requirement-row" onClick={onOpen} aria-haspopup="dialog"><span className="cc-status-dot" data-state={status} aria-hidden="true"/><strong>{name}</strong><span className="cc-file-status">{description}</span><span className="cc-row-chevron" aria-hidden="true">›</span></button>;
}
function UploadedDocuments({sources,checks,requirements,backgroundOnly=false}:{sources:SourceRecord[];checks:ReconciliationCheck[];requirements:Requirement[];backgroundOnly?:boolean}){
  const inventory=documentInventory(sources),check=backgroundOnly?undefined:checks.find(c=>c.check_key==="jotform_uploads"),status=backgroundOnly?undefined:requirements.find(r=>r.requirement_key==="uploads");
  const groups=backgroundOnly?[{key:"background_report",label:"Confidential background screening reports",files:[]}]:inventory.groups;
  const originalUploads=backgroundOnly?[]:Array.from(new Map(sources.filter(s=>s.match_status==="matched"&&(s.external_form_id===UPLOAD_FORM_ID||sourceSection(s.metadata.kind)==="uploads")&&jotformSubmissionUrl(s)).map(s=>[jotformSubmissionUrl(s),s] as const)).values());
  const [stored,setStored]=useState<NativeDocument[]|null>(null),[error,setError]=useState(""),[preview,setPreview]=useState<{url:string;mediaType:string;filename:string}|null>(null);
  useEffect(()=>{let alive=true;void loadNativeDocuments(sources.filter(s=>s.match_status==="matched").map(s=>s.id),backgroundOnly).then(r=>{if(alive)setStored(r);}).catch(e=>{if(alive)setError(message(e));});return()=>{alive=false;};},[sources,backgroundOnly]);
  async function view(file:NativeDocument){setError("");try{const result=await openNativeDocument(file.id,backgroundOnly);setPreview({...result,filename:file.filename});}catch(e){setError(message(e));}}
  return <div id={backgroundOnly?"cc-background-documents":"cc-documents"} className="cc-documents-native">
    {error&&<p className="errors" role="alert">{error}</p>}
    {status?.status==="verified"&&<p className="cc-document-note">Previously marked complete. Imported files and the recorded completion status may come from different sources.</p>}
    {originalUploads.length>0&&<div className="cc-document-group"><div className="cc-document-heading"><strong>Original Jotform submissions</strong></div>{originalUploads.map(source=><div className="cc-document-row" key={source.id}><div><span>{String(source.metadata.form_title||"Upload Documents Form")}</span><small>{String(source.metadata.source_date||"").slice(0,10)}</small></div><JotformSubmissionLink source={source}/></div>)}</div>}
    {groups.map(group=>{const files=(stored||[]).filter(f=>f.category===group.key);const pending=group.files.filter(f=>!files.some(s=>s.filename===f.filename));return <div className="cc-document-group" key={group.key}><div className="cc-document-heading"><strong>{group.label}</strong>{files.length>0&&<span className="cc-document-received">Available</span>}</div>
      {stored===null?<p className="cc-document-empty">Loading file inventory…</p>:files.length===0&&pending.length===0?<p className="cc-document-empty">{backgroundOnly?"No report attached":check?"No file located":"Not yet checked"}</p>:null}
      {files.map(file=><div className="cc-document-row" key={file.id}><span>{file.filename}</span><button type="button" className="btn btn-secondary" onClick={()=>void view(file)}>View file</button></div>)}
      {pending.map(file=><div className="cc-document-row" key={file.url}><span>{file.filename}</span><small>File transfer pending</small></div>)}
    </div>;})}
    {preview&&<div className="cc-native-preview"><div className="cc-section-head"><strong>{preview.filename}</strong><button type="button" className="btn btn-secondary" onClick={()=>setPreview(null)}>Close preview</button></div>{preview.mediaType==="application/pdf"?<iframe title={preview.filename} src={preview.url} referrerPolicy="no-referrer"/>:["image/jpeg","image/png","image/webp","image/gif"].includes(preview.mediaType)?<img src={preview.url} alt={preview.filename} referrerPolicy="no-referrer"/>:<a className="btn btn-secondary" href={preview.url} download>Download imported file</a>}</div>}
    {check&&<p className="cc-document-note">Last checked {new Date(check.checked_at).toLocaleDateString("en-US")}{check.coverage==="partial"?" · Limited source coverage":""}.</p>}
  </div>;
}
function ProfileDialog({title,busy,onClose,children,wide=false,subtitle,status,footer}:{title:string;busy:boolean;onClose:()=>void;children:ReactNode;wide?:boolean;subtitle?:string;status?:string;footer?:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const dialog=ref.current;if(!dialog)return;const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;if(!dialog.open)dialog.showModal();document.documentElement.classList.add("cc-modal-open");return()=>{if(dialog.open)dialog.close();document.documentElement.classList.remove("cc-modal-open");if(previous?.isConnected)previous.focus({preventScroll:true});};},[]);
 return <dialog className={"cc-profile-dialog"+(wide?" cc-requirement-dialog":"")} ref={ref} aria-labelledby="cc-profile-dialog-title" onCancel={e=>{e.preventDefault();if(!busy)onClose();}} onClick={e=>{if(e.target!==e.currentTarget||busy)return;const {left,right,top,bottom}=e.currentTarget.getBoundingClientRect();if(e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom)onClose();}}>
 <div className="cc-dialog-inner"><div className="cc-dialog-heading"><div className="cc-dialog-title"><h2 id="cc-profile-dialog-title">{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>{status&&<span className="cc-dialog-status"><span className="cc-status-dot" data-state={status}/>{progressStatusLabel({status})}</span>}<button type="button" className="cc-dialog-close" aria-label="Close dialog" disabled={busy} onClick={onClose}>×</button></div>{wide?<div className="cc-requirement-dialog-body">{children}</div>:children}{footer&&<div className="cc-dialog-footer">{footer}</div>}</div></dialog>;
}
function Profile(){
  const {applicantId=""}=useParams();const [params,setParams]=useSearchParams();const selectedRequirement=params.get("requirement");
  const [data,setData]=useState<Awaited<ReturnType<typeof loadApplicant>>|null>(null),[draft,setDraft]=useState<Applicant|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[requirement,setRequirement]=useState(""),[saveFeedback,setSaveFeedback]=useState<{section:"action"|"contact";kind:"error"|"success";text:string}|null>(null);
  const [editor,setEditor]=useState<"action"|"contact"|null>(null);
  useEffect(()=>{setEditor(null);},[applicantId]);
  useEffect(()=>{let alive=true;setData(null);setDraft(null);setError("");void loadApplicant(applicantId).then(r=>{if(alive){setData(r);setDraft({...r.applicant,next_action:initialActionDraft(r.applicant,r.requirements)});}}).catch(e=>{if(alive)setError(message(e));});return()=>{alive=false;};},[applicantId]);
  async function perform(work:()=>Promise<unknown>,success:string){setBusy(true);setError("");setNotice("");setSaveFeedback(null);try{await work();const r=await loadApplicant(applicantId);setData(r);setNotice(success);}catch(e){setError(message(e));}finally{setBusy(false);}}
  async function saveSection(section:"action"|"contact"){
    if(!draft||!data||busy)return;
    setSaveFeedback(null);setError("");setNotice("");
    const patch=section==="action"?nextActionPatch(draft):contactPatch(draft);
    if(!patch){setSaveFeedback({section,kind:"error",text:section==="action"?"Enter a next action before saving.":"Enter the applicant's name before saving."});document.getElementById(section==="action"?"cc-next-action-input":"cc-contact-name")?.focus();return;}
    setBusy(true);
    try{
      await updateApplicant(draft.id,patch,draft.updated_at);
      const saved=await loadApplicant(applicantId);
      setData(saved);
      setDraft(previous=>previous?mergeSavedSection(previous,saved.applicant,section):previous);
      setEditor(null);setNotice(section==="contact"?"Contact details saved.":"Task saved.");
    }catch(e){setSaveFeedback({section,kind:"error",text:message(e)});}
    finally{setBusy(false);}
  }
  async function completeTask(){
    if(!draft||!data||busy||!cardNextAction(data.applicant))return;
    setBusy(true);setError("");setNotice("");setSaveFeedback(null);
    try{
      await updateApplicant(draft.id,{next_action:"",assigned_to:null,follow_up_on:null},draft.updated_at);
      const saved=await loadApplicant(applicantId);
      setData(saved);setDraft(previous=>previous?mergeSavedSection(previous,saved.applicant,"action"):previous);
      setEditor(null);setNotice("Task completed.");
    }catch(e){setSaveFeedback({section:"action",kind:"error",text:message(e)});}
    finally{setBusy(false);}
  }
  function openEditor(section:"action"|"contact"){
    if(!data)return;
    setSaveFeedback(null);
    const saved={...data.applicant,next_action:initialActionDraft(data.applicant,data.requirements)};
    setDraft(saved);setEditor(section);
  }
  function field<K extends keyof Applicant>(key:K,value:Applicant[K]){setDraft(d=>d?{...d,[key]:value}:d);}
  function openRequirement(key:string){const next=new URLSearchParams(params);next.set("requirement",key);setParams(next,{replace:true,preventScrollReset:true});}
  function closeRequirement(){const next=new URLSearchParams(params);next.delete("requirement");setParams(next,{replace:true,preventScrollReset:true});}

  if(!draft||!data)return <div className="wrap page-shell"><Link to="/staff/applicants">Back to applicants</Link>{error?<div className="errors">{error}</div>:<p className="muted">Loading applicant…</p>}</div>;

  const linked=data.sources.filter(s=>s.match_status==="matched");
  const groups=progressGroups(data.requirements,linked);
  const orderedKeys=groups.flatMap(g=>g.items.map(i=>i.key));
  const requirements=data.requirements;
  const task=cardNextAction(data.applicant);
  const extra=requirements.filter(r=>!orderedKeys.includes(r.requirement_key));
  const otherSources=linked.filter(s=>!orderedKeys.includes(sourceSection(s.metadata.kind)));
  const activeItem=groups.flatMap(g=>g.items).find(i=>i.key===selectedRequirement)||extra.filter(r=>r.requirement_key===selectedRequirement).map(r=>({key:r.requirement_key,shortLabel:r.label,requirement:r,...requirementPresentation(r,linked)}))[0];
  const activeSource=otherSources.find(s=>"source:"+s.id===selectedRequirement);
  const activeRecord=activeItem?.requirement;
  const activeSources=activeItem?linked.filter(s=>sourceSection(s.metadata.kind)===activeItem.key&&s.metadata.kind!=="background_report"):[];
  const refs=activeItem?.key==="references"?referenceProgress(linked):null;
  return <div className="wrap wide page-shell page-workspace cc-page cc-profile"><Link to="/staff/applicants" className="back-link">← Applicants</Link><header className="cc-header cc-profile-heading"><div><div className="cc-profile-name"><h1>{data.applicant.full_name}</h1><button type="button" className="cc-contact-icon" aria-label="Edit contact information, credentials and notes" title="Contact information and notes" onClick={()=>openEditor("contact")}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M5.5 16c.5-2 2-3 3.5-3s3 1 3.5 3M15 9h3M15 13h3"/></svg></button><ApplicantReviewLink applicant={data.applicant} sources={data.sources}/></div><p className="cc-subtitle">{[data.applicant.credential_type,label(STATUSES,data.applicant.status),label(STAGES,data.applicant.stage)].filter(Boolean).join(" · ")}</p></div><button type="button" className="btn btn-secondary cc-add-task" onClick={()=>openEditor("action")}>{task?"Edit task":"+ Add task"}</button></header>
  {error&&<div className="errors" role="alert">{error}</div>}{notice&&<p className="ok" role="status">{notice}</p>}
  <section className="card cc-panel cc-profile-progress"><ProgressLegend/><ProgressTrack applicantId={applicantId} requirements={data.requirements} sources={linked} onOpen={openRequirement}/></section>
  {task&&<div className="cc-profile-task"><div><strong>{task.text}</strong><span>{[task.owner,data.applicant.assigned_to,task.followUp?"Follow up "+task.followUp:null].filter(Boolean).join(" · ")}</span></div><button type="button" className="cc-task-edit" onClick={()=>openEditor("action")}>Manage task ›</button></div>}
  {editor==="action"&&<ProfileDialog title={task?"Edit task":"Add task"} busy={busy} onClose={()=>setEditor(null)}><form className="cc-form" onSubmit={e=>{e.preventDefault();void saveSection("action");}}>
    <div className="cc-fields cc-dialog-fields">
      <label className="cc-span-two">Task<input id="cc-next-action-input" placeholder="e.g. Call applicant about interview" value={draft.next_action} onChange={e=>{field("next_action",e.target.value);setSaveFeedback(null);}}/></label>
      <label>Waiting on<select value={draft.waiting_on} onChange={e=>field("waiting_on",e.target.value)}><Choices labels={WAITING}/></select></label>
      <label>Assigned to<input placeholder="Optional" value={draft.assigned_to||""} onChange={e=>field("assigned_to",e.target.value||null)}/></label>
      <label>Follow-up date<input type="date" value={draft.follow_up_on||""} onChange={e=>field("follow_up_on",e.target.value||null)}/></label>
    </div>
    <div className="cc-actions cc-save-row"><button type="submit" className="btn btn-primary" disabled={busy}>{busy?"Saving…":"Save task"}</button>{task&&<button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>void completeTask()}>Complete task</button>}<button type="button" className="btn btn-ghost" disabled={busy} onClick={()=>setEditor(null)}>Cancel</button></div>
    {saveFeedback?.section==="action"&&<p className={"cc-save-feedback "+(saveFeedback.kind==="error"?"errors":"ok")} role={saveFeedback.kind==="error"?"alert":"status"}>{saveFeedback.text}</p>}
  </form></ProfileDialog>}
  {editor==="contact"&&<ProfileDialog title="Contact, credentials and notes" busy={busy} onClose={()=>setEditor(null)}><form className="cc-form" onSubmit={e=>{e.preventDefault();void saveSection("contact");}}><div className="cc-fields cc-dialog-fields">
      <label>Full name<input id="cc-contact-name" value={draft.full_name} onChange={e=>field("full_name",e.target.value)}/></label>
      <label>Email<input type="email" value={draft.email||""} onChange={e=>field("email",e.target.value||null)}/></label>
      <label>Phone<input value={draft.phone||""} onChange={e=>field("phone",e.target.value||null)}/></label>
      <label>District<input value={draft.district||""} onChange={e=>field("district",e.target.value||null)}/></label>
      <label>Credential type<input value={draft.credential_type||""} onChange={e=>field("credential_type",e.target.value||null)}/></label>
      <label>Stage<select value={draft.stage} onChange={e=>field("stage",e.target.value)}><Choices labels={STAGES}/></select></label>
      <label>Status<select value={draft.status} onChange={e=>field("status",e.target.value)}><Choices labels={STATUSES}/></select></label>
    </div><label>Staff notes<textarea rows={4} value={draft.notes} onChange={e=>field("notes",e.target.value)}/></label><div className="cc-actions"><button type="submit" className="btn btn-primary" disabled={busy}>{busy?"Saving…" :"Save contact details"}</button><button type="button" className="btn btn-ghost" disabled={busy} onClick={()=>setEditor(null)}>Cancel</button></div>{saveFeedback?.section==="contact"&&<p className={"cc-save-feedback "+(saveFeedback.kind==="error"?"errors":"ok")} role={saveFeedback.kind==="error"?"alert":"status"}>{saveFeedback.text}</p>}</form></ProfileDialog>}



  <section id="cc-requirements" className="cc-requirement-sections" aria-label="Credentialing file">
    {groups.map(group=><div className="cc-file-group" key={group.title}><h2>{group.title}</h2>{group.items.map(item=><RequirementRow key={item.key} id={"cc-req-"+item.key} name={item.requirement?.label||item.shortLabel} status={item.status} description={progressDescription(item)} onOpen={()=>openRequirement(item.key)}/>)}</div>)}
    {(extra.length>0||otherSources.length>0)&&<div className="cc-file-group"><h2>Additional records</h2>{otherSources.map(s=><RequirementRow key={s.id} id={"cc-source-"+s.id} name={String(s.metadata.form_title||"Submitted form")} status="received" description={String(s.metadata.source_date||"").slice(0,10)||"Received"} onOpen={()=>openRequirement("source:"+s.id)}/>)}{extra.map(r=>{const item=requirementPresentation(r,linked);return <RequirementRow key={r.id} id={"cc-req-"+r.requirement_key} name={r.label} status={item.status} description={progressDescription(item)} onOpen={()=>openRequirement(r.requirement_key)}/>;})}</div>}
    {(activeItem||activeSource)&&!editor&&<ProfileDialog key={selectedRequirement||"record"} wide title={activeItem?(activeRecord?.label||activeItem.shortLabel):String(activeSource?.metadata.form_title||"Submitted form")} subtitle={data.applicant.full_name} status={activeItem?.status} busy={busy} onClose={closeRequirement} footer={activeRecord?<div className="cc-file-status-edit"><label>Requirement status<select aria-label={activeRecord.label+" status"} value={activeRecord.status} disabled={busy} onChange={e=>void perform(()=>updateRequirement(activeRecord.id,e.target.value),"Requirement updated.")}><Choices labels={REQUIREMENT_STATUSES}/></select></label>{activeRecord.evidence_note&&<small>{activeRecord.evidence_note}</small>}{error&&<p role="alert" className="errors">{error}</p>}</div>:undefined}>
      {refs&&(refs.received>0||refs.requested)&&<div className="cc-modal-progress"><strong>{refs.received} reference response{refs.received===1?"":"s"} received</strong><small>{refs.requested?"Reference request on file. ":""}Receipt counts are not an eligibility decision.</small></div>}
      {activeItem?.key==="background_check"&&<div className="cc-modal-progress"><strong>PeopleFacts / Trak-1</strong><div className="cc-actions"><a className="btn btn-secondary" href="https://portal.trak-1.com/" target="_blank" rel="noopener noreferrer">Open background check portal ↗</a></div><small>Send screening invitations and retrieve completed reports in the secure provider portal.</small></div>}
      {activeItem?.key==="background_check"&&<UploadedDocuments sources={data.sources} checks={data.checks} requirements={data.requirements} backgroundOnly/>}
      {activeItem?.key==="pathwright"&&<div className="cc-modal-progress"><strong>New Minister Orientation</strong><small>Completed through Pathwright (Acquire OBC).</small><div className="cc-actions"><a className="btn btn-secondary" href="https://acquire.pathwright.com/" target="_blank" rel="noopener noreferrer">Open Pathwright ↗</a></div></div>}
      {activeItem?.key==="uploads"?<UploadedDocuments sources={data.sources} checks={data.checks} requirements={data.requirements}/>:activeSource?<NativeSubmissionView source={activeSource} expanded/>:activeSources.length?activeSources.map(s=><NativeSubmissionView key={s.id} source={s} expanded={activeSources.length===1}/>):activeItem?.key==="background_check"||activeItem?.key==="pathwright"?null:<p className="muted">No imported submission for this section.</p>}
    </ProfileDialog>}
    <details className="cc-add-requirement"><summary>Add another requirement</summary><form className="cc-actions" onSubmit={e=>{e.preventDefault();if(requirement.trim())void perform(async()=>{await addRequirement(applicantId,requirement);setRequirement("");},"Requirement added.");}}><input required aria-label="Requirement name" placeholder="Requirement name" value={requirement} onChange={e=>setRequirement(e.target.value)}/><button className="btn btn-secondary" disabled={busy||!requirement.trim()}>Add</button></form></details>
  </section>
  <details className="card cc-panel"><summary>Activity history</summary>{data.activity.map(a=><div className="cc-stat-line" key={a.id}><span>{String(a.details.summary||a.event_type.replace("cc_applicants.","Applicant ").replace("cc_requirements.","Requirement "))}</span><small>{new Date(a.created_at).toLocaleString()}</small></div>)}</details>
  </div>;
}
export function CommandCenterDashboard(){return <Gate><Dashboard/></Gate>;}
export function CommandCenterApplicants(){return <Gate><Applicants/></Gate>;}
export function CommandCenterApplicant(){const {applicantId}=useParams();return <Gate><Profile key={applicantId}/></Gate>;}
