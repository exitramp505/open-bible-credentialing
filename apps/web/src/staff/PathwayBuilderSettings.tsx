import {useEffect,useMemo,useState} from "react";
import {
  createPathwayDraft,
  getPathwayBuilder,
  movePathwayItem,
  publishPathwayVersion,
  savePathwaySection,
  savePathwayStep,
  setPathwayItemEnabled,
  type PathwayBuilderData,
  type PathwaySection,
  type PathwayStep
} from "../lib/pathwayBuilder";

const PHASES=[
  ["entry_approval","Entry & approval"],
  ["applicant_requirements","Applicant requirements"],
  ["interview_readiness","Interview readiness"],
  ["regional_decision","Regional decision"],
  ["national_completion","National & completion"]
] as const;

const OWNERS=[
  ["applicant","Applicant"],
  ["regional_staff","Regional staff"],
  ["district_director","District Director"],
  ["red","Regional Executive Director"],
  ["doctrine_reviewer","Doctrine reviewer"],
  ["interview_team","Interview team"],
  ["regional_board","Regional Board"],
  ["national","National"],
  ["system","System"],
  ["shared","Shared"]
] as const;

const STEP_TYPES=[
  ["content","Information / content"],
  ["external_link","External link"],
  ["video","Video / learning lesson"],
  ["form","Form"],
  ["upload","Document upload"],
  ["payment","Payment"],
  ["acknowledgement","Applicant acknowledgement"],
  ["staff_review","Staff review"],
  ["approval","Approval / decision"],
  ["background_check","Background check"],
  ["assessment","Assessment"],
  ["interview","Interview"],
  ["manual_verification","Manual verification"]
] as const;

function statusLabel(value:string){
  return value==="draft"?"Draft":value==="published"?"Published":"Retired";
}

function StepEditor({
  step,index,count,editable,onRefresh
}:{
  step:PathwayStep;
  index:number;
  count:number;
  editable:boolean;
  onRefresh:()=>Promise<void>;
}){
  const [title,setTitle]=useState(step.title);
  const [description,setDescription]=useState(step.description||"");
  const [owner,setOwner]=useState(step.ownerKind);
  const [type,setType]=useState(step.stepType);
  const [mode,setMode]=useState(step.requirementMode);
  const [busy,setBusy]=useState(false);

  useEffect(()=>{setTitle(step.title);setDescription(step.description||"");setOwner(step.ownerKind);setType(step.stepType);setMode(step.requirementMode);},[step]);

  async function save(){
    setBusy(true);
    try{
      await savePathwayStep({sectionId:(step as PathwayStep&{sectionId?:string}).sectionId||"",stepId:step.id,title,description,ownerKind:owner,stepType:type,requirementMode:mode});
      await onRefresh();
    }finally{setBusy(false);}
  }

  return <div className={"pathway-builder-step"+(!step.enabled?" is-disabled":"")}>
    <div className="pathway-builder-step-main">
      <span className="pathway-builder-handle" aria-hidden="true">⋮⋮</span>
      <div className="pathway-builder-step-copy">
        {editable?<input aria-label="Step title" value={title} onChange={(e)=>setTitle(e.target.value)}/>:<strong>{step.title}</strong>}
        {editable?<textarea aria-label="Step description" value={description} onChange={(e)=>setDescription(e.target.value)} placeholder="Optional applicant/staff instructions"/>:step.description?<small>{step.description}</small>:null}
      </div>
      <span className="pathway-builder-type">{STEP_TYPES.find(([key])=>key===step.stepType)?.[1]||step.stepType}</span>
    </div>
    {editable&&<div className="pathway-builder-controls">
      <label>Owner<select value={owner} onChange={(e)=>setOwner(e.target.value)}>{OWNERS.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label>Type<select value={type} onChange={(e)=>setType(e.target.value)}>{STEP_TYPES.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label>Requirement<select value={mode} onChange={(e)=>setMode(e.target.value)}><option value="required">Required</option><option value="optional">Optional</option><option value="conditional">Conditional</option></select></label>
      <div className="pathway-builder-actions">
        <button className="btn btn-secondary" type="button" disabled={busy||index===0} onClick={()=>void movePathwayItem("step",step.id,"up").then(onRefresh)}>↑</button>
        <button className="btn btn-secondary" type="button" disabled={busy||index===count-1} onClick={()=>void movePathwayItem("step",step.id,"down").then(onRefresh)}>↓</button>
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={()=>void setPathwayItemEnabled("step",step.id,!step.enabled).then(onRefresh)}>{step.enabled?"Disable":"Enable"}</button>
        <button className="btn btn-primary" type="button" disabled={busy||!title.trim()} onClick={()=>void save()}>Save</button>
      </div>
    </div>}
  </div>;
}

function SectionEditor({
  section,index,count,editable,onRefresh
}:{
  section:PathwaySection;
  index:number;
  count:number;
  editable:boolean;
  onRefresh:()=>Promise<void>;
}){
  const [title,setTitle]=useState(section.title);
  const [description,setDescription]=useState(section.description||"");
  const [phase,setPhase]=useState(section.staffPhaseKey);
  const [newStep,setNewStep]=useState("");
  const [busy,setBusy]=useState(false);

  useEffect(()=>{setTitle(section.title);setDescription(section.description||"");setPhase(section.staffPhaseKey);},[section]);

  async function saveSection(){
    setBusy(true);
    try{
      await savePathwaySection({versionId:(section as PathwaySection&{versionId?:string}).versionId||"",sectionId:section.id,title,description,staffPhaseKey:phase});
      await onRefresh();
    }finally{setBusy(false);}
  }

  async function addStep(){
    if(!newStep.trim())return;
    setBusy(true);
    try{
      await savePathwayStep({sectionId:section.id,title:newStep,ownerKind:"applicant",stepType:"content",requirementMode:"required"});
      setNewStep("");
      await onRefresh();
    }finally{setBusy(false);}
  }

  return <section className={"pathway-builder-section"+(!section.enabled?" is-disabled":"")}>
    <header className="pathway-builder-section-head">
      <div>
        {editable?<input className="pathway-builder-section-title" aria-label="Section title" value={title} onChange={(e)=>setTitle(e.target.value)}/>:<h3>{section.title}</h3>}
        {editable?<textarea aria-label="Section description" value={description} onChange={(e)=>setDescription(e.target.value)} placeholder="Optional section description"/>:section.description?<p className="muted">{section.description}</p>:null}
      </div>
      <span className="inline-status">{PHASES.find(([key])=>key===section.staffPhaseKey)?.[1]||section.staffPhaseKey}</span>
    </header>

    {editable&&<div className="pathway-builder-section-controls">
      <label>Staff phase<select value={phase} onChange={(e)=>setPhase(e.target.value)}>{PHASES.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <div className="pathway-builder-actions">
        <button className="btn btn-secondary" type="button" disabled={busy||index===0} onClick={()=>void movePathwayItem("section",section.id,"up").then(onRefresh)}>Move up</button>
        <button className="btn btn-secondary" type="button" disabled={busy||index===count-1} onClick={()=>void movePathwayItem("section",section.id,"down").then(onRefresh)}>Move down</button>
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={()=>void setPathwayItemEnabled("section",section.id,!section.enabled).then(onRefresh)}>{section.enabled?"Disable section":"Enable section"}</button>
        <button className="btn btn-primary" type="button" disabled={busy||!title.trim()} onClick={()=>void saveSection()}>Save section</button>
      </div>
    </div>}

    <div className="pathway-builder-step-list">
      {section.steps.map((step,stepIndex)=><StepEditor
        key={step.id}
        step={{...step,sectionId:section.id} as PathwayStep}
        index={stepIndex}
        count={section.steps.length}
        editable={editable}
        onRefresh={onRefresh}
      />)}
    </div>

    {editable&&<div className="pathway-builder-add-row">
      <input placeholder="New step title" value={newStep} onChange={(e)=>setNewStep(e.target.value)}/>
      <button className="btn btn-secondary" type="button" disabled={busy||!newStep.trim()} onClick={()=>void addStep()}>Add step</button>
    </div>}
  </section>;
}

export default function PathwayBuilderSettings(){
  const [data,setData]=useState<PathwayBuilderData|null>(null);
  const [selectedVersionId,setSelectedVersionId]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [newLabel,setNewLabel]=useState("");
  const [newNotes,setNewNotes]=useState("");
  const [newSection,setNewSection]=useState("");

  async function refresh(versionId?:string|null){
    setError("");
    try{
      const next=await getPathwayBuilder(versionId===undefined?selectedVersionId:versionId);
      setData(next);
      setSelectedVersionId(next.selectedVersion.id);
    }catch(err){setError(err instanceof Error?err.message:"Could not load the pathway builder.");}
  }

  useEffect(()=>{void refresh(null);},[]);

  const selected=data?.selectedVersion;
  const editable=selected?.status==="draft";
  const published=useMemo(()=>data?.versions.find((item)=>item.status==="published")||null,[data]);

  async function createDraft(){
    if(!newLabel.trim()||!data)return;
    setBusy(true);setError("");setNotice("");
    try{
      const id=await createPathwayDraft({label:newLabel,changeNotes:newNotes,sourceVersionId:selected?.id||published?.id||null});
      setNewLabel("");setNewNotes("");
      await refresh(id);
      setNotice("Draft created. Existing applicants remain on their assigned version.");
    }catch(err){setError(err instanceof Error?err.message:"Could not create the draft.");}
    finally{setBusy(false);}
  }

  async function addSection(){
    if(!selected||!newSection.trim())return;
    setBusy(true);
    try{
      await savePathwaySection({versionId:selected.id,title:newSection,staffPhaseKey:"applicant_requirements"});
      setNewSection("");
      await refresh(selected.id);
    }catch(err){setError(err instanceof Error?err.message:"Could not add the section.");}
    finally{setBusy(false);}
  }

  async function publish(){
    if(!selected||selected.status!=="draft")return;
    if(!window.confirm(`Publish pathway ${selected.label}? New applicants will receive this version. Existing applicants stay on their current version.`))return;
    setBusy(true);setError("");setNotice("");
    try{
      await publishPathwayVersion(selected.id);
      await refresh(selected.id);
      setNotice(`Pathway ${selected.label} is now published. Existing applicant assignments were not changed.`);
    }catch(err){setError(err instanceof Error?err.message:"Could not publish the pathway.");}
    finally{setBusy(false);}
  }

  if(!data||!selected)return <section className="settings-section-card"><h2>Pathway Builder</h2>{error?<div className="errors">{error}</div>:<p className="muted">Loading pathway…</p>}</section>;

  return <div className="page-section-stack pathway-builder">
    <section className="settings-section-card">
      <div className="settings-section-heading">
        <div><p className="eyebrow">Pathway administration</p><h2>Pathway Builder</h2><p className="muted">Build future credentialing pathways without changing existing applicants mid-process.</p></div>
        <span className={"inline-status "+(selected.status==="published"?"complete":selected.status==="draft"?"attention":"")}>{statusLabel(selected.status)}</span>
      </div>

      {error&&<div className="errors">{error}</div>}
      {notice&&<div className="ok">{notice}</div>}

      <div className="pathway-builder-toolbar">
        <label>Version<select value={selected.id} onChange={(e)=>void refresh(e.target.value)}>{data.versions.map((version)=><option key={version.id} value={version.id}>{version.label} · {statusLabel(version.status)}</option>)}</select></label>
        <div className="pathway-builder-version-meta">
          <strong>{data.pathwayName} · {selected.label}</strong>
          <span>{selected.changeNotes||"No version notes."}</span>
        </div>
        {editable&&<button className="btn btn-primary" type="button" disabled={busy} onClick={()=>void publish()}>Publish version</button>}
      </div>
    </section>

    {!editable&&<section className="settings-section-card pathway-builder-new-version">
      <h3>Create a new version</h3>
      <p className="muted">Published versions are locked. A new draft copies the selected version so you can safely change it.</p>
      <div className="row">
        <label>Version label<input placeholder="Example: 2027.1" value={newLabel} onChange={(e)=>setNewLabel(e.target.value)}/></label>
        <label>What is changing?<input placeholder="Short internal note" value={newNotes} onChange={(e)=>setNewNotes(e.target.value)}/></label>
      </div>
      <div className="actions"><button className="btn btn-primary" type="button" disabled={busy||!newLabel.trim()} onClick={()=>void createDraft()}>Create draft from {selected.label}</button></div>
    </section>}

    <section className="settings-section-card">
      <div className="settings-section-heading">
        <div><h3>Sections & steps</h3><p className="muted">{editable?"This draft is editable. Reorder, rename, disable, or add sections and steps.":"This published version is read-only. Create a draft to make changes."}</p></div>
        <span className="supporting-meta">{selected.sections.length} sections · {selected.sections.reduce((sum,item)=>sum+item.steps.length,0)} steps</span>
      </div>

      <div className="pathway-builder-section-list">
        {selected.sections.map((section,index)=><SectionEditor
          key={section.id}
          section={{...section,versionId:selected.id} as PathwaySection}
          index={index}
          count={selected.sections.length}
          editable={editable}
          onRefresh={()=>refresh(selected.id)}
        />)}
      </div>

      {editable&&<div className="pathway-builder-add-row section-spaced">
        <input placeholder="New section title" value={newSection} onChange={(e)=>setNewSection(e.target.value)}/>
        <button className="btn btn-secondary" type="button" disabled={busy||!newSection.trim()} onClick={()=>void addSection()}>Add section</button>
      </div>}
    </section>
  </div>;
}
