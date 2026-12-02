
import {useEffect,useState,type ReactNode} from "react";
import {Link,Navigate,useNavigate,useParams,useSearchParams} from "react-router-dom";
import {commandCenterAccess,listApplicants,loadApplicant,updateApplicant,addRequirement,updateRequirement,listSourceReview,confirmSource,ignoreSource,syncJotform,getLaunchConfig,seedInitialPipeline,enrollNewIntake,type Applicant,type SourceRecord} from "./commandCenterApi";
import {STAGES,STATUSES,WAITING,REQUIREMENT_STATUSES,closedRequirement,dashboardSummary,filterApplicants,localDate} from "./commandCenterModel.js";
import {JOTFORM_FORMS} from "@shared/command-center-jotform.js";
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
function useApplicants(){
  const [rows,setRows]=useState<Applicant[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(true);
  useEffect(()=>{let alive=true;void listApplicants().then(r=>{if(alive)setRows(r);}).catch(e=>{if(alive)setError(message(e));}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[]);
  return {rows,error,loading};
}
function ApplicantTable({rows}:{rows:Applicant[]}){
  if(!rows.length)return <p className="cc-empty muted">No applicants in this view.</p>;
  return <div className="cc-table-scroll"><table className="table cc-table"><thead><tr><th>Applicant</th><th>Stage</th><th>Waiting on</th><th>Next action</th><th>Follow-up</th></tr></thead>
  <tbody>{rows.map(a=><tr key={a.id}><td><Link to={"/staff/applicants/"+a.id}><strong>{a.full_name}</strong></Link>{a.district&&<small>{a.district}</small>}</td><td>{label(STAGES,a.stage)}</td><td>{label(WAITING,a.waiting_on)}</td><td>{a.next_action||"Not assigned"}{a.assigned_to&&<small>{a.assigned_to}</small>}</td><td>{a.follow_up_on||"—"}</td></tr>)}</tbody></table></div>;
}

function Dashboard(){
  const {rows,error,loading}=useApplicants();
  const [sources,setSources]=useState<SourceRecord[]|null>(null),[sourceError,setSourceError]=useState(false),[launch,setLaunch]=useState<Awaited<ReturnType<typeof getLaunchConfig>>|undefined>(undefined),[launchError,setLaunchError]=useState(false);
  useEffect(()=>{let alive=true;void listSourceReview().then(r=>{if(alive)setSources(r);}).catch(()=>{if(alive)setSourceError(true);});return()=>{alive=false;};},[]);
  useEffect(()=>{let alive=true;void getLaunchConfig().then(r=>{if(alive)setLaunch(r);}).catch(()=>{if(alive)setLaunchError(true);});return()=>{alive=false;};},[]);
  const today=localDate(),attention=dashboardSummary(rows,today).attention;
  return <div className="wrap wide page-shell page-workspace cc-page">
    <header className="cc-header"><h1>Credentialing overview</h1><Link className="btn btn-secondary" to="/staff/applicants">View applicants</Link></header>
    {error?<div className="errors" role="alert">{error}</div>:loading?<p className="muted">Loading credentialing work…</p>:<>
      {launchError?<div className="errors">Initial import status could not load.</div>:launch===undefined?<p className="muted">Checking initial setup…</p>:launch===null?<section className="card cc-panel"><h2>Import existing applicants</h2><p className="muted">One-time import of active East applicants from the pipeline spreadsheet. After this, the Command Center is the source of truth.</p><Link className="btn btn-primary cc-start" to="/staff/applicants?view=import">Initial pipeline import</Link></section>:
      <section className="card cc-panel"><h2>Needs your attention</h2>
        {attention.length===0?<p className="cc-empty muted">No staff actions or follow-ups due right now.</p>:<div className="cc-work-list">{attention.map(a=><Link key={a.id} className="cc-work-item" to={"/staff/applicants/"+a.id}><div><strong>{a.full_name}</strong><span>{a.next_action||"Review next step"}</span>{a.assigned_to&&<small>{a.assigned_to}</small>}</div><div className="cc-work-reason">{a.follow_up_on&&a.follow_up_on<=today?<span className="cc-due">{a.follow_up_on===today?"Due today":"Overdue · "+a.follow_up_on}</span>:<span>{a.waiting_on==="ready"?"Ready to advance":"Waiting on our office"}</span>}<small>{label(STAGES,a.stage)}</small></div></Link>)}</div>}
      </section>}
      {sourceError?<section className="card cc-panel cc-section-head"><div><h2>Submission review unavailable</h2><p className="muted">Review could not load. Open submissions to retry.</p></div><Link className="btn btn-secondary" to="/staff/applicants?view=review">Open submissions</Link></section>:sources&&sources.length>0?<section className="card cc-panel"><div className="cc-section-head"><h2>Submissions to confirm</h2><Link to="/staff/applicants?view=review">Review submissions</Link></div>{sources.slice(0,5).map(s=><Link key={s.id} className="cc-work-item" to="/staff/applicants?view=review"><div><strong>{String(s.metadata.applicant_name||"Applicant")}</strong><span>{String(s.metadata.form_title||"Jotform submission")}</span></div><span>{s.match_status==="new_intake"?"Review new inquiry":"Confirm match"}</span></Link>)}{sources.length>5&&<Link to="/staff/applicants?view=review">Review remaining submissions</Link>}</section>:null}
    </>}
  </div>;
}
function Applicants(){
  const {rows,error,loading}=useApplicants();const [params,setParams]=useSearchParams();const [query,setQuery]=useState("");const [launch,setLaunch]=useState<Awaited<ReturnType<typeof getLaunchConfig>>|undefined>(undefined);
  useEffect(()=>{let alive=true;void getLaunchConfig().then(r=>{if(alive)setLaunch(r);}).catch(()=>{});return()=>{alive=false;};},[]);
  const status=params.get("status")||"active",waiting=params.get("waiting")||"",stage=params.get("stage")||"";
  function setFilter(key:string,value:string){const p=new URLSearchParams(params);if(value)p.set(key,value);else p.delete(key);setParams(p);}
  let visible=filterApplicants(rows,{status,query,waiting,stage}) as Applicant[];
  if(params.has("attention"))visible=dashboardSummary(visible,localDate()).attention;
  if(params.has("due"))visible=visible.filter(a=>a.follow_up_on&&a.follow_up_on<=localDate());
  return <div className="wrap wide page-shell page-workspace cc-page"><header className="cc-header"><h1>Applicants</h1><div className="cc-actions"><Link className="btn btn-secondary" to="/staff/applicants?view=review">Jotform submissions</Link>{launch===null&&<Link className="btn btn-secondary" to="/staff/applicants?view=import">Initial pipeline import</Link>}</div></header>
  {error?<div className="errors" role="alert">{error}</div>:loading?<p className="muted">Loading applicants…</p>:params.get("view")==="review"?<Review/>:params.get("view")==="import"?<PipelineSeed/>:<>
    <div className="cc-filters"><input type="search" aria-label="Search applicants" placeholder="Search applicants" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Status" value={status} onChange={e=>setFilter("status",e.target.value)}><Choices labels={STATUSES}/></select><select aria-label="Waiting on" value={waiting} onChange={e=>setFilter("waiting",e.target.value)}><Choices labels={WAITING} empty="All owners"/></select><select aria-label="Stage" value={stage} onChange={e=>setFilter("stage",e.target.value)}><Choices labels={STAGES} empty="All stages"/></select><button className="btn btn-secondary" onClick={()=>{setParams({});setQuery("");}}>Clear filters</button></div>
    {(params.has("attention")||params.has("due"))&&<p className="muted">{params.has("attention")?"Showing applicants who need attention.":"Showing due follow-ups."}</p>}
    <section className="card cc-panel"><ApplicantTable rows={visible}/></section>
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
  const navigate=useNavigate();
  const [sources,setSources]=useState<SourceRecord[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
  const [formId,setFormId]=useState(JOTFORM_FORMS[0].id),[since,setSince]=useState("");
  async function refresh(){setLoading(true);try{setSources(await listSourceReview());}catch(e){setError(message(e));}finally{setLoading(false);}}
  useEffect(()=>{void refresh();},[]);
  async function perform(work:()=>Promise<unknown>){setBusy(true);setError("");setNotice("");try{await work();await refresh();}catch(e){setError(message(e));}finally{setBusy(false);}}
  return <section className="card cc-panel"><div className="cc-section-head"><h2>Jotform submissions</h2><Link to="/staff/applicants">Back to applicants</Link></div><p className="muted">Current numbered East forms enrich active applicant records. New East Getting Acquainted submissions from the launch date onward are reviewed for admission. Older unknown inquiries and all other regions are excluded.</p>
  <form className="cc-filters" onSubmit={e=>{e.preventDefault();void perform(async()=>{const r=await syncJotform(formId,since);setNotice(r.inserted?"New roster submissions recorded. Review any suggested matches below.":"No new eligible submissions." );if(r.unclassified)setNotice(n=>n+" Some submissions had an unrecognized region and were excluded.");});}}>
    <label>Form<select value={formId} onChange={e=>setFormId(e.target.value)}>{JOTFORM_FORMS.map(f=><option key={f.id} value={f.id}>{f.title}</option>)}</select></label><label>Optional historical cutoff<input type="date" value={since} max={localDate()} onChange={e=>setSince(e.target.value)}/></label><button className="btn btn-primary" disabled={busy}>Scan form</button>
  </form>{notice&&<p className="ok" role="status">{notice}</p>}{error&&<div className="errors" role="alert">{error}</div>}
  {loading?<p className="muted">Loading submissions…</p>:sources.length===0?<p className="cc-empty muted">No submissions need confirmation.</p>:sources.map(s=><div key={s.id} className="cc-source-row"><div>{s.applicant_id?<Link to={"/staff/applicants/"+s.applicant_id}><strong>{String(s.metadata.applicant_name||"Applicant")}</strong></Link>:<strong>{String(s.metadata.applicant_name||"New East inquiry")}</strong>}<small>{String(s.metadata.form_title||"Jotform")} · {String(s.metadata.source_date||"Date unknown")}</small><a href={"https://www.jotform.com/submission/"+encodeURIComponent(s.external_record_id)} target="_blank" rel="noreferrer">Open original submission</a></div>{s.match_status==="new_intake"?<button className="btn btn-primary" disabled={busy} onClick={()=>void perform(async()=>{const r=await enrollNewIntake(s.id);navigate("/staff/applicants/"+r.applicantId);})}>Add to process</button>:<button className="btn btn-secondary" disabled={busy} onClick={()=>void perform(()=>confirmSource(s.id))}>Confirm match</button>}<button className="link" disabled={busy} onClick={()=>void perform(()=>ignoreSource(s.id))}>{s.match_status==="new_intake"?"Do not enroll":"Not this applicant"}</button></div>)}</section>;
}
function Profile(){
  const {applicantId=""}=useParams();
  const [data,setData]=useState<Awaited<ReturnType<typeof loadApplicant>>|null>(null),[draft,setDraft]=useState<Applicant|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[requirement,setRequirement]=useState("");
  useEffect(()=>{let alive=true;setData(null);setDraft(null);setError("");void loadApplicant(applicantId).then(r=>{if(alive){setData(r);setDraft(r.applicant);}}).catch(e=>{if(alive)setError(message(e));});return()=>{alive=false;};},[applicantId]);
  async function perform(work:()=>Promise<unknown>,success:string,reloadApplicant=false){setBusy(true);setError("");setNotice("");try{await work();const r=await loadApplicant(applicantId);setData(r);if(reloadApplicant)setDraft(r.applicant);setNotice(success);}catch(e){setError(message(e));}finally{setBusy(false);}}
  function field<K extends keyof Applicant>(key:K,value:Applicant[K]){setDraft(d=>d?{...d,[key]:value}:d);}
  if(!draft||!data)return <div className="wrap page-shell"><Link to="/staff/applicants">Back to applicants</Link>{error?<div className="errors">{error}</div>:<p className="muted">Loading applicant…</p>}</div>;
  const completed=data.requirements.filter(r=>closedRequirement(r.status)).length;
  return <div className="wrap wide page-shell page-workspace cc-page"><Link to="/staff/applicants" className="back-link">← Applicants</Link><header className="cc-header"><div><p className="eyebrow">{label(STATUSES,data.applicant.status)} · {label(STAGES,data.applicant.stage)}</p><h1>{data.applicant.full_name}</h1><p className="muted">{data.applicant.next_action||"No next action assigned"}</p></div></header>
  {error&&<div className="errors" role="alert">{error}</div>}{notice&&<p className="ok" role="status">{notice}</p>}
  <form className="card cc-panel cc-form" onSubmit={e=>{e.preventDefault();const {id,updated_at}=draft;const patch={full_name:draft.full_name.trim(),email:draft.email,phone:draft.phone,district:draft.district,credential_type:draft.credential_type,status:draft.status,stage:draft.stage,waiting_on:draft.waiting_on,next_action:draft.next_action,follow_up_on:draft.follow_up_on,assigned_to:draft.assigned_to,notes:draft.notes};void perform(()=>updateApplicant(id,patch,updated_at),"Applicant saved.",true);}}>
    <h2>Applicant information and next action</h2><div className="cc-fields">
      <label>Full name<input required value={draft.full_name} onChange={e=>field("full_name",e.target.value)}/></label>
      <label>Email<input type="email" value={draft.email||""} onChange={e=>field("email",e.target.value||null)}/></label>
      <label>Phone<input value={draft.phone||""} onChange={e=>field("phone",e.target.value||null)}/></label>
      <label>District<input value={draft.district||""} onChange={e=>field("district",e.target.value||null)}/></label>
      <label>Credential type<input value={draft.credential_type||""} onChange={e=>field("credential_type",e.target.value||null)}/></label>
      <label>Status<select value={draft.status} onChange={e=>field("status",e.target.value)}><Choices labels={STATUSES}/></select></label>
      <label>Stage<select value={draft.stage} onChange={e=>field("stage",e.target.value)}><Choices labels={STAGES}/></select></label>
      <label>Waiting on<select value={draft.waiting_on} onChange={e=>field("waiting_on",e.target.value)}><Choices labels={WAITING}/></select></label>
      <label>Next action<input value={draft.next_action} onChange={e=>field("next_action",e.target.value)}/></label>
      <label>Assigned to<input value={draft.assigned_to||""} onChange={e=>field("assigned_to",e.target.value||null)}/></label>
      <label>Follow-up date<input type="date" value={draft.follow_up_on||""} onChange={e=>field("follow_up_on",e.target.value||null)}/></label>
    </div><label>Staff notes<textarea rows={4} value={draft.notes} onChange={e=>field("notes",e.target.value)}/></label><button className="btn btn-primary" disabled={busy||!draft.full_name.trim()}>Save changes</button>
  </form>
  <section className="card cc-panel"><div className="cc-section-head"><h2>Requirements</h2><span className="muted">{data.requirements.length?completed+" of "+data.requirements.length+" resolved":"Not configured"}</span></div><p className="muted">Mark a requirement complete directly. No additional evidence is required.</p>
    {data.requirements.map(r=><div className="cc-requirement" key={r.id}><div><strong>{r.label}</strong>{r.source&&<small>{r.source}</small>}{r.evidence_note&&<small>{r.evidence_note}</small>}</div><select aria-label={r.label+" status"} value={r.status} disabled={busy} onChange={e=>void perform(()=>updateRequirement(r.id,e.target.value),"Requirement updated.")}><Choices labels={REQUIREMENT_STATUSES}/></select></div>)}
    <form className="cc-actions" onSubmit={e=>{e.preventDefault();if(requirement.trim())void perform(async()=>{await addRequirement(applicantId,requirement);setRequirement("");},"Requirement added.");}}><input required aria-label="Requirement name" placeholder="Add a requirement" value={requirement} onChange={e=>setRequirement(e.target.value)}/><button className="btn btn-secondary" disabled={busy||!requirement.trim()}>Add</button></form>
  </section>
  <section className="card cc-panel"><h2>Linked submissions</h2>{data.sources.length===0?<p className="muted">No linked submissions yet.</p>:data.sources.map(s=><div key={s.id} className="cc-stat-line"><span>{String(s.metadata.form_title||s.source_system)}</span><span>{String(s.metadata.source_date||"—")} <a href={"https://www.jotform.com/submission/"+encodeURIComponent(s.external_record_id)} target="_blank" rel="noreferrer">Open source</a></span></div>)}</section>
  <details className="card cc-panel"><summary>Activity history ({data.activity.length})</summary>{data.activity.map(a=><div className="cc-stat-line" key={a.id}><span>{a.event_type.replace("cc_applicants.","Applicant ").replace("cc_requirements.","Requirement ")}</span><small>{new Date(a.created_at).toLocaleString()}</small></div>)}</details>
  </div>;
}
export function CommandCenterDashboard(){return <Gate><Dashboard/></Gate>;}
export function CommandCenterApplicants(){return <Gate><Applicants/></Gate>;}
export function CommandCenterApplicant(){const {applicantId}=useParams();return <Gate><Profile key={applicantId}/></Gate>;}
