
import {useEffect,useState,type FormEvent,type ReactNode} from "react";
import {Link,Navigate,useNavigate,useParams,useSearchParams} from "react-router-dom";
import {commandCenterAccess,listApplicants,addApplicant,loadApplicant,updateApplicant,addRequirement,updateRequirement,listSourceReview,linkSource,ignoreSource,syncJotform,importPipeline,createFromIntake,type Applicant,type SourceRecord} from "./commandCenterApi";
import {STAGES,STATUSES,WAITING,REQUIREMENT_STATUSES,closedRequirement,dashboardSummary,filterApplicants,localDate} from "./commandCenterModel.js";
import {JOTFORM_FORMS} from "@shared/command-center-jotform.js";
import {parsePipelinePaste} from "@shared/command-center-pipeline.js";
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
  const [unmatched,setUnmatched]=useState<number|null>(null);const [sourceError,setSourceError]=useState(false);
  useEffect(()=>{let alive=true;void listSourceReview().then(r=>{if(alive)setUnmatched(r.length);}).catch(()=>{if(alive)setSourceError(true);});return()=>{alive=false;};},[]);
  const summary=dashboardSummary(rows,localDate());
  return <div className="wrap wide page-shell page-workspace cc-page"><header className="cc-header"><div><p className="eyebrow">Open Bible East</p><h1>Credentialing overview</h1><p className="muted">Who needs our attention and what happens next.</p></div><Link className="btn btn-secondary" to="/staff/applicants">View applicants</Link></header>
  {error?<div className="errors" role="alert">{error}</div>:loading?<p className="muted">Loading applicants…</p>:<>
    <div className="cc-metrics">{[[summary.active,"Active applicants","/staff/applicants"],[summary.attention.length,"Needs attention","/staff/applicants?attention=1"],[summary.due,"Follow-ups due","/staff/applicants?due=1"],[summary.ready,"Ready to advance","/staff/applicants?waiting=ready"]].map(([count,title,to])=><Link className="card cc-metric" key={String(title)} to={String(to)}><strong>{count}</strong><span>{title}</span></Link>)}</div>
    <section className="card cc-panel"><div className="cc-section-head"><h2>Needs attention</h2><span className="muted">{summary.attention.length} applicants</span></div><ApplicantTable rows={summary.attention}/></section>
    <div className="cc-two"><section className="card cc-panel"><h2>Waiting on</h2>{Object.entries(summary.waiting).map(([key,count])=><Link className="cc-stat-line" key={key} to={"/staff/applicants?waiting="+key}><span>{label(WAITING,key)}</span><strong>{count as number}</strong></Link>)}</section>
    <section className="card cc-panel"><h2>Pipeline</h2>{Object.entries(summary.stages).map(([key,count])=><Link className="cc-stat-line" key={key} to={"/staff/applicants?stage="+key}><span>{label(STAGES,key)}</span><strong>{count as number}</strong></Link>)}</section></div>
    <section className="card cc-panel cc-section-head"><div><h2>Incoming Jotform submissions</h2><p className="muted">{sourceError?"Source review could not load":unmatched===null?"Loading source review…":unmatched+" submissions in review"+(unmatched===200?" (first 200)":"")}</p></div><Link className="btn btn-secondary" to="/staff/applicants?view=review">Review submissions</Link></section>
  </>}</div>;
}
function Applicants(){
  const {rows,error,loading}=useApplicants(); const navigate=useNavigate(); const [params,setParams]=useSearchParams();
  const [query,setQuery]=useState(""),[showAdd,setShowAdd]=useState(false),[name,setName]=useState(""),[email,setEmail]=useState(""),[busy,setBusy]=useState(false),[writeError,setWriteError]=useState("");
  const status=params.get("status")||"active",waiting=params.get("waiting")||"",stage=params.get("stage")||"";
  function setFilter(key:string,value:string){const p=new URLSearchParams(params);if(value)p.set(key,value);else p.delete(key);setParams(p);}
  let visible=filterApplicants(rows,{status,query,waiting,stage}) as Applicant[];
  if(params.has("attention"))visible=dashboardSummary(visible,localDate()).attention;
  if(params.has("due"))visible=visible.filter(a=>a.follow_up_on&&a.follow_up_on<=localDate());
  async function submit(e:FormEvent){e.preventDefault();if(!name.trim())return;setBusy(true);setWriteError("");try{const a=await addApplicant(name,email);navigate("/staff/applicants/"+a.id);}catch(err){setWriteError(message(err));}finally{setBusy(false);}}
  return <div className="wrap wide page-shell page-workspace cc-page"><header className="cc-header"><div><h1>Applicants</h1><p className="muted">Manage the existing Jotform and Pathwright process.</p></div><div className="cc-actions"><button type="button" className="btn btn-primary" onClick={()=>setShowAdd(x=>!x)}>{showAdd?"Cancel":"Add applicant"}</button><Link className="btn btn-secondary" to="/staff/applicants?view=review">Submission review</Link><Link className="btn btn-secondary" to="/staff/applicants?view=import">Import pipeline</Link></div></header>
  {showAdd&&<form className="card cc-panel cc-form" onSubmit={submit}><h2>New applicant</h2><div className="cc-two"><label>Full name<input required value={name} onChange={e=>setName(e.target.value)}/></label><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label></div>{writeError&&<div className="errors">{writeError}</div>}<button className="btn btn-primary" disabled={busy||!name.trim()}>Create applicant</button></form>}
  {error?<div className="errors" role="alert">{error}</div>:loading?<p className="muted">Loading applicants…</p>:params.get("view")==="review"?<Review rows={rows}/>:params.get("view")==="import"?<PipelineImport existing={rows}/>:<>
    <div className="cc-filters"><input type="search" aria-label="Search applicants" placeholder="Search applicants" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Status" value={status} onChange={e=>setFilter("status",e.target.value)}><Choices labels={STATUSES}/></select><select aria-label="Waiting on" value={waiting} onChange={e=>setFilter("waiting",e.target.value)}><Choices labels={WAITING} empty="All owners"/></select><select aria-label="Stage" value={stage} onChange={e=>setFilter("stage",e.target.value)}><Choices labels={STAGES} empty="All stages"/></select><button className="btn btn-secondary" onClick={()=>{setParams({});setQuery("");}}>Clear filters</button></div>
    {(params.has("attention")||params.has("due"))&&<p className="muted">{params.has("attention")?"Showing applicants who need attention.":"Showing due follow-ups."}</p>}
    <section className="card cc-panel"><div className="cc-section-head"><h2>{label(STATUSES,status)}</h2><span className="muted">{visible.length} applicants</span></div><ApplicantTable rows={visible}/></section>
  </>}</div>;
}
function PipelineImport({existing}:{existing:Applicant[]}){
  const navigate=useNavigate();const [paste,setPaste]=useState(""),[preview,setPreview]=useState<ReturnType<typeof parsePipelinePaste>|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
  function analyze(e:FormEvent){e.preventDefault();setError("");setNotice("");setPreview(null);try{setPreview(parsePipelinePaste(paste,existing));}catch(err){setError(message(err));}}
  async function commit(){if(!preview||!preview.rows.length||busy)return;setBusy(true);setError("");try{const result=await importPipeline(preview.rows);setNotice(result.inserted+" applicant records imported. "+result.skipped+" skipped because a matching identity already exists. Original spreadsheet unchanged.");setPreview(null);setPaste("");}catch(err){setError(message(err));}finally{setBusy(false);}}
  return <section className="card cc-panel"><div className="cc-section-head"><h2>Import the existing pipeline</h2><Link to="/staff/applicants">Back to applicants</Link></div><p className="muted">Open the <a href="https://docs.google.com/spreadsheets/d/1ptxSLXjeozYmpgL2_1lwh4S_754dM9_sURwTAe0DjTc/edit" target="_blank" rel="noreferrer">Credentialing Pipeline spreadsheet</a>. Copy the active tab’s header and populated rows (columns A–T), then paste here. Review the import before saving. Ambiguous statuses stay as original notes and are not marked complete.</p><form className="cc-form" onSubmit={analyze}><label>Paste rows from Google Sheets<textarea rows={6} required value={paste} onChange={e=>{setPaste(e.target.value);setPreview(null);setNotice("");}} placeholder="Name   Status   License Type   Email   …"/></label><button className="btn btn-secondary" disabled={busy||!paste.trim()}>Preview import</button></form>{error&&<div className="errors" role="alert">{error}</div>}{notice&&<div className="ok" role="status">{notice} <button className="link" onClick={()=>{navigate("/staff/applicants");window.location.reload();}}>View applicants</button></div>}{preview&&<><p>{preview.rows.length} new records ready for review; {preview.skipped.length} skipped. Existing records are not overwritten.</p><div className="cc-table-scroll"><table className="table cc-table"><thead><tr><th>Name</th><th>Credential type</th><th>Requirements</th></tr></thead><tbody>{preview.rows.map((a,i)=><tr key={i}><td>{a.full_name}</td><td>{a.credential_type||"—"}</td><td>{a.requirements.filter(r=>closedRequirement(r.status)).length} recorded complete · {a.requirements.length} tracked</td></tr>)}</tbody></table></div>{preview.skipped.length>0&&<details><summary>Skipped rows</summary>{preview.skipped.map((s,i)=><p key={i}>{s}</p>)}</details>}<button className="btn btn-primary" disabled={busy||!preview.rows.length} onClick={()=>void commit()}>Import {preview.rows.length} applicants</button></>}</section>;
}
function Review({rows}:{rows:Applicant[]}){
  const navigate=useNavigate();
  const [sources,setSources]=useState<SourceRecord[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
  const [formId,setFormId]=useState(JOTFORM_FORMS[0].id),[since,setSince]=useState(""),[selection,setSelection]=useState<Record<string,string>>({});
  async function refresh(){setLoading(true);try{setSources(await listSourceReview());}catch(e){setError(message(e));}finally{setLoading(false);}}
  useEffect(()=>{void refresh();},[]);
  async function perform(work:()=>Promise<unknown>){setBusy(true);setError("");setNotice("");try{await work();await refresh();}catch(e){setError(message(e));}finally{setBusy(false);}}
  return <section className="card cc-panel"><div className="cc-section-head"><h2>Jotform submission review</h2><Link to="/staff/applicants">Back to applicants</Link></div><p className="muted">Scan a current numbered form for East submissions. Choose a historical cutoff deliberately. Matched submissions record receipt. Unmatched intake records can be used to create an applicant; no credentialing decision is approved automatically.</p>
  <form className="cc-filters" onSubmit={e=>{e.preventDefault();void perform(async()=>{const r=await syncJotform(formId,since);setNotice("Scanned "+r.scanned+" records; "+r.east+" East, "+r.inserted+" new, "+r.existing+" already recorded, "+r.unclassified+" with no recognized region.");});}}>
    <label>Form<select value={formId} onChange={e=>setFormId(e.target.value)}>{JOTFORM_FORMS.map(f=><option key={f.id} value={f.id}>{f.title}</option>)}</select></label><label>Submissions after<input type="date" required value={since} max={localDate()} onChange={e=>setSince(e.target.value)}/></label><button className="btn btn-primary" disabled={busy||!since}>Scan form</button>
  </form>{notice&&<p className="ok" role="status">{notice}</p>}{error&&<div className="errors" role="alert">{error}</div>}
  {loading?<p className="muted">Loading submissions…</p>:sources.length===0?<p className="cc-empty muted">No submissions currently need matching.</p>:sources.map(s=><div key={s.id} className="cc-source-row"><div><strong>{String(s.metadata.applicant_name||"Applicant not identified")}</strong><small>{String(s.metadata.form_title||"Jotform")} · {String(s.metadata.source_date||"Date unknown")}</small>{Boolean(s.metadata.applicant_email)&&<small>{String(s.metadata.applicant_email)}</small>}</div><select aria-label="Match to applicant" value={selection[s.id]||""} onChange={e=>setSelection(old=>({...old,[s.id]:e.target.value}))}><option value="">Select applicant…</option>{rows.filter(a=>a.status!=="archived").map(a=><option key={a.id} value={a.id}>{a.full_name}</option>)}</select><button className="btn btn-secondary" disabled={busy||!selection[s.id]} onClick={()=>void perform(()=>linkSource(s.id,selection[s.id]))}>Link</button>{s.metadata.kind==="intake"&&Boolean(s.metadata.applicant_name)&&<button className="btn btn-secondary" disabled={busy} onClick={()=>void perform(async()=>{const id=await createFromIntake(s.id);navigate("/staff/applicants/"+id);})}>Create applicant</button>}<button className="link" disabled={busy} onClick={()=>void perform(()=>ignoreSource(s.id))}>Ignore</button></div>)}</section>;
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
  <form className="card cc-panel cc-form" onSubmit={e=>{e.preventDefault();const {id,updated_at}=draft;const patch={full_name:draft.full_name,email:draft.email,phone:draft.phone,district:draft.district,credential_type:draft.credential_type,status:draft.status,stage:draft.stage,waiting_on:draft.waiting_on,next_action:draft.next_action,follow_up_on:draft.follow_up_on,assigned_to:draft.assigned_to,notes:draft.notes};void perform(()=>updateApplicant(id,{...patch,full_name:patch.full_name.trim()},updated_at),"Applicant saved.",true);}}>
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
