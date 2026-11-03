import {useEffect,useMemo,useState} from "react";
import {
  archivePathwayBlock,
  archivePathwayItem,
  createPathwayCorrectionDraft,
  createPathwayDraft,
  deleteArchivedPathwayBlock,
  deleteArchivedPathwayItem,
  getPathwayBuilder,
  getPathwayBuilderHistory,
  getPathwayVersionValidation,
  movePathwayBlock,
  movePathwayItem,
  publishPathwayVersion,
  reorderPathwaySections,
  reorderPathwaySteps,
  restorePathwayBlock,
  restorePathwayItem,
  savePathwayBlock,
  savePathwaySection,
  savePathwayStep,
  savePathwayStepAction,
  savePathwayStepSpecialAction,
  savePathwayStepVisibilityRule,
  setPathwayItemEnabled,
  type PathwayBlockType,
  type PathwayBuilderData,
  type PathwayContentBlock,
  type PathwayHistoryEvent,
  type PathwaySection,
  type PathwayValidationResult,
  type PathwayStep
} from "../lib/pathwayBuilder";
import PathwayContentBlocks from "../components/PathwayContentBlocks";
import { uploadPathwayAsset } from "../lib/pathwayAssets";
import {
  conditionField,
  fieldsForConditionSource,
  PATHWAY_CONDITION_SOURCE_LABELS,
  type PathwayConditionOperator,
  type PathwayConditionSource
} from "../lib/pathwayConditions";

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

const REGIONAL_PAYMENT_ACTION="__regional_credential_application_payment__";

const NATIVE_APPLICANT_ACTIONS=[
  ["","No native workflow"],
  ["/me/application","Ministerial application"],
  ["/me/uploads","Document uploads"],
  ["/me/references","References"],
  ["/me/doctrine","Doctrine assessment"],
  ["/me/sit-waiver","Secular Income Tithe Waiver"],
  [REGIONAL_PAYMENT_ACTION,"Credential application payment (applicant's region)"]
] as const;

const BLOCK_TYPES:Array<{key:PathwayBlockType;label:string}>=[
  {key:"heading",label:"Heading"},
  {key:"paragraph",label:"Paragraph"},
  {key:"image",label:"Image"},
  {key:"video",label:"Video"},
  {key:"file",label:"File / download"},
  {key:"link",label:"Link / button"},
  {key:"callout",label:"Callout"},
  {key:"checklist",label:"Checklist"},
  {key:"acknowledgement",label:"Applicant acknowledgement"}
];

function statusLabel(value:string){
  return value==="draft"?"Draft":value==="published"?"Published":"Retired";
}

function versionLabel(version:{label:string;revisionNumber:number;status:string;draftKind:string}){
  const kind=version.status==="draft"&&version.draftKind==="correction"?"Correction draft":statusLabel(version.status);
  return `${version.label} · r${version.revisionNumber} · ${kind}`;
}

function blockText(block:PathwayContentBlock){
  const content=block.content||{};
  return String(content.text||content.title||content.label||content.url||BLOCK_TYPES.find((item)=>item.key===block.blockType)?.label||"Content block");
}

function isApplicantPreviewStep(step:PathwayStep){
  return step.enabled
    && (step.ownerKind==="applicant" || step.ownerKind==="shared")
    && (step.blocks.length>0 || Boolean(step.config?.externalUrl));
}

function previewCompletionLabel(step:PathwayStep){
  const block=step.blocks.find((item)=>item.blockType==="acknowledgement");
  return String(block?.content?.buttonLabel||"Mark complete & continue");
}

const HISTORY_LABELS:Record<string,string>={
  draft_created:"Draft created",
  version_published:"Version published",
  correction_published:"Correction published",
  section_created:"Section created",
  section_updated:"Section updated",
  step_created:"Step created",
  step_updated:"Step updated",
  step_visibility_rule_updated:"Conditional rule updated",
  sections_reordered:"Sections reordered",
  steps_reordered:"Steps reordered",
  item_enabled:"Item enabled",
  item_disabled:"Item disabled",
  item_archived:"Item archived",
  item_restored:"Item restored",
  archived_item_deleted:"Archived item deleted",
  content_block_created:"Content block created",
  content_block_updated:"Content block updated",
  pathwright_content_imported:"Pathwright content imported",
  draft_review_note_internalized:"Draft review note updated",
  credential_levels_content_refreshed:"Credential-level content refreshed"
};

function historyLabel(action:string){
  return HISTORY_LABELS[action]||action.replace(/_/g," ").replace(/\b\w/g,(letter)=>letter.toUpperCase());
}

function historySummary(event:PathwayHistoryEvent){
  const details=event.details||{};
  return String(details.title||details.note||details.review||details.source||details.blockType||"");
}

function ContentBlockEditor({
  versionId,
  stepId,
  block,
  index,
  count,
  onRefresh
}:{
  versionId:string;
  stepId:string;
  block:PathwayContentBlock;
  index:number;
  count:number;
  onRefresh:()=>Promise<void>;
}){
  const [type,setType]=useState<PathwayBlockType>(block.blockType);
  const [text,setText]=useState(String(block.content.text||""));
  const [title,setTitle]=useState(String(block.content.title||""));
  const [url,setUrl]=useState(String(block.content.url||""));
  const [label,setLabel]=useState(String(block.content.label||""));
  const [alt,setAlt]=useState(String(block.content.alt||""));
  const [items,setItems]=useState(Array.isArray(block.content.items)?block.content.items.map(String).join("\n"):"");
  const [buttonLabel,setButtonLabel]=useState(String(block.content.buttonLabel||"Mark complete & continue"));
  const [storagePath,setStoragePath]=useState(String(block.content.storagePath||""));
  const [filename,setFilename]=useState(String(block.content.filename||""));
  const [busy,setBusy]=useState(false);
  const [uploadBusy,setUploadBusy]=useState(false);
  const [uploadError,setUploadError]=useState("");

  useEffect(()=>{
    setType(block.blockType);
    setText(String(block.content.text||""));
    setTitle(String(block.content.title||""));
    setUrl(String(block.content.url||""));
    setLabel(String(block.content.label||""));
    setAlt(String(block.content.alt||""));
    setItems(Array.isArray(block.content.items)?block.content.items.map(String).join("\n"):"");
    setButtonLabel(String(block.content.buttonLabel||"Mark complete & continue"));
    setStoragePath(String(block.content.storagePath||""));
    setFilename(String(block.content.filename||""));
    setUploadError("");
  },[block]);

  function payload(){
    if(type==="heading"||type==="paragraph")return {text};
    if(type==="image")return {url,alt,storagePath:storagePath||undefined,filename:filename||undefined};
    if(type==="video")return {url,label,storagePath:storagePath||undefined,filename:filename||undefined};
    if(type==="file")return {url,label,storagePath:storagePath||undefined,filename:filename||undefined};
    if(type==="link")return {url,label};
    if(type==="callout")return {title,text};
    if(type==="checklist")return {items:items.split("\n").map((item)=>item.trim()).filter(Boolean)};
    return {text,buttonLabel:buttonLabel||"Mark complete & continue"};
  }

  async function save(){
    setBusy(true);
    try{
      await savePathwayBlock({stepId,blockId:block.id,blockType:type,content:payload()});
      await onRefresh();
    }finally{setBusy(false);}
  }

  async function uploadAsset(file:File|null){
    if(!file)return;
    setUploadBusy(true);
    setUploadError("");
    try{
      const uploaded=await uploadPathwayAsset({versionId,stepId,file});
      setUrl(uploaded.publicUrl);
      setStoragePath(uploaded.storagePath);
      setFilename(uploaded.filename);
      if((type==="file"||type==="video")&&!label.trim())setLabel(uploaded.filename);
    }catch(err){
      setUploadError(err instanceof Error?err.message:"Could not upload this pathway asset.");
    }finally{
      setUploadBusy(false);
    }
  }

  const assetType=type==="image"||type==="video"||type==="file";
  const accept=type==="image"?"image/jpeg,image/png,image/webp,image/gif":type==="video"?"video/mp4,video/webm":undefined;

  return <div className="pathway-content-block">
    <div className="pathway-content-block-head">
      <strong>{BLOCK_TYPES.find((item)=>item.key===block.blockType)?.label||block.blockType}</strong>
      <span className="supporting-meta">{blockText(block)}</span>
    </div>
    <div className="pathway-content-block-fields">
      <label>Block type<select value={type} onChange={(e)=>setType(e.target.value as PathwayBlockType)}>{BLOCK_TYPES.map((item)=><option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
      {(type==="heading"||type==="paragraph"||type==="acknowledgement")&&<label className="pathway-content-wide">Text<textarea value={text} onChange={(e)=>setText(e.target.value)}/></label>}
      {type==="callout"&&<>
        <label>Callout heading<input value={title} onChange={(e)=>setTitle(e.target.value)}/></label>
        <label className="pathway-content-wide">Callout text<textarea value={text} onChange={(e)=>setText(e.target.value)}/></label>
      </>}
      {assetType&&<div className="pathway-content-wide pathway-asset-upload">
        <label>Upload asset<input type="file" accept={accept} disabled={uploadBusy} onChange={(e)=>void uploadAsset(e.target.files?.[0]||null)}/></label>
        <div className="pathway-asset-upload-status">
          {uploadBusy?<span>Uploading…</span>:filename?<span>Uploaded: {filename}</span>:<span>Or paste a public URL below.</span>}
          {uploadError&&<span className="errors">{uploadError}</span>}
        </div>
      </div>}
      {["image","video","file","link"].includes(type)&&<label className="pathway-content-wide">URL<input value={url} onChange={(e)=>{setUrl(e.target.value);if(e.target.value!==url){setStoragePath("");setFilename("");}}} placeholder="https://…"/></label>}
      {type==="image"&&<label className="pathway-content-wide">Alt text<input value={alt} onChange={(e)=>setAlt(e.target.value)} placeholder="Describe the image"/></label>}
      {["video","file","link"].includes(type)&&<label className="pathway-content-wide">{type==="video"?"Caption":"Label"}<input value={label} onChange={(e)=>setLabel(e.target.value)}/></label>}
      {type==="checklist"&&<label className="pathway-content-wide">Checklist items<textarea value={items} onChange={(e)=>setItems(e.target.value)} placeholder={"One item per line"}/></label>}
      {type==="acknowledgement"&&<label className="pathway-content-wide">Completion button<input value={buttonLabel} onChange={(e)=>setButtonLabel(e.target.value)}/></label>}
    </div>
    <div className="pathway-builder-actions">
      <button className="btn btn-secondary" type="button" disabled={busy||index===0} onClick={()=>void movePathwayBlock(block.id,"up").then(onRefresh)}>Move up</button>
      <button className="btn btn-secondary" type="button" disabled={busy||index===count-1} onClick={()=>void movePathwayBlock(block.id,"down").then(onRefresh)}>Move down</button>
      <button className="btn btn-secondary" type="button" disabled={busy} onClick={()=>void archivePathwayBlock(block.id).then(onRefresh)}>Archive</button>
      <button className="btn btn-primary" type="button" disabled={busy} onClick={()=>void save()}>Save block</button>
    </div>
  </div>;
}

function ContentBuilder({
  versionId,
  step,
  onRefresh
}:{
  versionId:string;
  step:PathwayStep;
  onRefresh:()=>Promise<void>;
}){
  const [newType,setNewType]=useState<PathwayBlockType>("paragraph");
  const [busy,setBusy]=useState(false);

  async function add(){
    setBusy(true);
    try{
      const initial:Record<string,unknown>=newType==="checklist"
        ? {items:[]}
        : newType==="acknowledgement"
          ? {text:"I have reviewed this material.",buttonLabel:"Mark complete & continue"}
          : newType==="callout"
            ? {title:"",text:""}
            : ["image","video","file","link"].includes(newType)
              ? {url:"",label:""}
              : {text:""};
      await savePathwayBlock({stepId:step.id,blockType:newType,content:initial});
      await onRefresh();
    }finally{setBusy(false);}
  }

  return <details className="pathway-content-builder">
    <summary>Content builder <span>{step.blocks.length} block{step.blocks.length===1?"":"s"}</span></summary>
    <div className="pathway-content-builder-body">
      {step.blocks.length===0?<p className="muted">No native content blocks yet. Add the first block below.</p>:step.blocks.map((block,index)=><ContentBlockEditor
        key={block.id}
        versionId={versionId}
        stepId={step.id}
        block={block}
        index={index}
        count={step.blocks.length}
        onRefresh={onRefresh}
      />)}
      <div className="pathway-builder-add-row">
        <select aria-label="New content block type" value={newType} onChange={(e)=>setNewType(e.target.value as PathwayBlockType)}>{BLOCK_TYPES.map((item)=><option key={item.key} value={item.key}>{item.label}</option>)}</select>
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={()=>void add()}>Add content block</button>
      </div>
      {step.archivedBlocks.length>0&&<details className="pathway-builder-mini-archive">
        <summary>Archived content blocks ({step.archivedBlocks.length})</summary>
        <div className="pathway-builder-archive-list">
          {step.archivedBlocks.map((block)=><div key={block.id} className="pathway-builder-archive-row">
            <span><strong>{BLOCK_TYPES.find((item)=>item.key===block.blockType)?.label||block.blockType}</strong><small>{blockText(block)}</small></span>
            <div className="pathway-builder-actions">
              <button className="btn btn-secondary" type="button" onClick={()=>void restorePathwayBlock(block.id).then(onRefresh)}>Restore</button>
              <button className="btn btn-secondary danger" type="button" onClick={()=>{if(window.confirm("Permanently delete this archived content block?"))void deleteArchivedPathwayBlock(block.id).then(onRefresh);}}>Delete</button>
            </div>
          </div>)}
        </div>
      </details>}
    </div>
  </details>;
}

function StepEditor({
  versionId,
  sectionId,
  step,index,count,editable,onRefresh,onDragStart,onDrop
}:{
  versionId:string;
  sectionId:string;
  step:PathwayStep;
  index:number;
  count:number;
  editable:boolean;
  onRefresh:()=>Promise<void>;
  onDragStart:()=>void;
  onDrop:()=>void;
}){
  const initialRule=step.visibilityRule||{};
  const [title,setTitle]=useState(step.title);
  const [description,setDescription]=useState(step.description||"");
  const [owner,setOwner]=useState(step.ownerKind);
  const [type,setType]=useState(step.stepType);
  const [mode,setMode]=useState(step.requirementMode);
  const [nativeRoute,setNativeRoute]=useState(
    step.config?.actionKind==="credential_application_payment"
      ? REGIONAL_PAYMENT_ACTION
      : String(step.config?.nativeRoute||"")
  );
  const [externalUrl,setExternalUrl]=useState(String(step.config?.externalUrl||""));
  const [conditionSource,setConditionSource]=useState<PathwayConditionSource>(
    initialRule.source==="ministerial_application"?"ministerial_application":initialRule.source==="region"?"region":"getting_acquainted"
  );
  const [conditionFieldKey,setConditionFieldKey]=useState(String(initialRule.field||""));
  const [conditionOperator,setConditionOperator]=useState<PathwayConditionOperator>(
    ["equals","not_equals","is_true","is_false","is_set","is_not_set"].includes(String(initialRule.operator))
      ? String(initialRule.operator) as PathwayConditionOperator
      : "equals"
  );
  const [conditionValue,setConditionValue]=useState(
    typeof initialRule.value==="boolean"?String(initialRule.value):String(initialRule.value||"")
  );
  const [busy,setBusy]=useState(false);
  const [saveError,setSaveError]=useState("");

  useEffect(()=>{
    const rule=step.visibilityRule||{};
    setTitle(step.title);
    setDescription(step.description||"");
    setOwner(step.ownerKind);
    setType(step.stepType);
    setMode(step.requirementMode);
    setNativeRoute(
      step.config?.actionKind==="credential_application_payment"
        ? REGIONAL_PAYMENT_ACTION
        : String(step.config?.nativeRoute||"")
    );
    setExternalUrl(String(step.config?.externalUrl||""));
    setConditionSource(rule.source==="ministerial_application"?"ministerial_application":rule.source==="region"?"region":"getting_acquainted");
    setConditionFieldKey(String(rule.field||""));
    setConditionOperator(
      ["equals","not_equals","is_true","is_false","is_set","is_not_set"].includes(String(rule.operator))
        ? String(rule.operator) as PathwayConditionOperator
        : "equals"
    );
    setConditionValue(typeof rule.value==="boolean"?String(rule.value):String(rule.value||""));
    setSaveError("");
  },[step]);

  const availableConditionFields=fieldsForConditionSource(conditionSource);
  const selectedConditionField=conditionField(conditionSource,conditionFieldKey);
  const comparisonNeedsValue=conditionOperator==="equals"||conditionOperator==="not_equals";
  const showActionDestination=(owner==="applicant"||owner==="shared")
    && !["content","video","acknowledgement"].includes(type);

  function changeConditionSource(next:PathwayConditionSource){
    setConditionSource(next);
    const first=fieldsForConditionSource(next)[0];
    setConditionFieldKey(first?.key||"");
    setConditionOperator("equals");
    setConditionValue(first?.valueType==="boolean"?"true":first?.valueType==="yes_no"?"yes":first?.options?.[0]?.value||"");
  }

  function changeConditionField(next:string){
    setConditionFieldKey(next);
    const field=conditionField(conditionSource,next);
    setConditionOperator("equals");
    setConditionValue(field?.valueType==="boolean"?"true":field?.valueType==="yes_no"?"yes":field?.options?.[0]?.value||"");
  }

  function conditionRule(){
    if(mode!=="conditional")return {};
    const field=conditionField(conditionSource,conditionFieldKey);
    if(!field)throw new Error("Choose a condition field for this step.");

    const rule:Record<string,unknown>={
      source:conditionSource,
      field:field.key,
      operator:conditionOperator
    };

    if(comparisonNeedsValue){
      if(field.valueType==="boolean")rule.value=conditionValue==="true";
      else{
        if(!conditionValue.trim())throw new Error("Choose or enter the value for this conditional step.");
        rule.value=conditionValue;
      }
    }
    return rule;
  }

  async function save(){
    setBusy(true);
    setSaveError("");
    try{
      const rule=conditionRule();
      await savePathwayStep({sectionId,stepId:step.id,title,description,ownerKind:owner,stepType:type,requirementMode:mode});
      await savePathwayStepVisibilityRule(step.id,rule);
      if(showActionDestination&&nativeRoute===REGIONAL_PAYMENT_ACTION){
        await savePathwayStepSpecialAction(step.id,"credential_application_payment");
      }else{
        await savePathwayStepAction(step.id,{
          nativeRoute:showActionDestination?nativeRoute:null,
          externalUrl:showActionDestination?externalUrl:null
        });
      }
      await onRefresh();
    }catch(err){
      setSaveError(err instanceof Error?err.message:"Could not save this pathway step.");
    }finally{setBusy(false);}
  }

  return <div
    className={"pathway-builder-step"+(!step.enabled?" is-disabled":"")}
    onDragOver={(event)=>{if(!editable)return;event.preventDefault();event.stopPropagation();event.dataTransfer.dropEffect="move";}}
    onDrop={(event)=>{if(!editable)return;event.preventDefault();event.stopPropagation();onDrop();}}
  >
    <div className="pathway-builder-step-main">
      <span
        className="pathway-builder-handle"
        draggable={editable}
        role={editable?"button":undefined}
        tabIndex={editable?0:undefined}
        aria-label={editable?"Drag step to reorder":undefined}
        title={editable?"Drag to reorder":undefined}
        onDragStart={(event)=>{if(!editable)return;event.stopPropagation();event.dataTransfer.effectAllowed="move";onDragStart();}}
      >⋮⋮</span>
      <div className="pathway-builder-step-copy">
        {editable?<input aria-label="Step title" value={title} onChange={(e)=>setTitle(e.target.value)}/>:<strong>{step.title}</strong>}
        {editable?<textarea aria-label="Step description" value={description} onChange={(e)=>setDescription(e.target.value)} placeholder="Optional applicant/staff instructions"/>:step.description?<small>{step.description}</small>:null}
      </div>
      <span className="pathway-builder-type">{STEP_TYPES.find(([key])=>key===step.stepType)?.[1]||step.stepType}</span>
    </div>
    {editable&&<>
      <div className="pathway-builder-controls">
        <label>Owner<select value={owner} onChange={(e)=>setOwner(e.target.value)}>{OWNERS.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        <label>Type<select value={type} onChange={(e)=>setType(e.target.value)}>{STEP_TYPES.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        <label>Requirement<select value={mode} onChange={(e)=>setMode(e.target.value)}><option value="required">Required</option><option value="optional">Optional</option><option value="conditional">Conditional</option></select></label>

        {showActionDestination&&<div className="pathway-action-editor">
          <div className="pathway-condition-heading">
            <strong>Applicant action destination</strong>
            <span>Connect this step to a built-in applicant workflow, the applicant's regional credential-payment page, or an HTTPS external destination.</span>
          </div>
          <label>Native workflow
            <select value={nativeRoute} onChange={(e)=>{setNativeRoute(e.target.value);if(e.target.value)setExternalUrl("");}}>
              {NATIVE_APPLICANT_ACTIONS.map(([value,label])=><option key={value||"none"} value={value}>{label}</option>)}
            </select>
          </label>
          <label>External URL
            <input type="url" placeholder="https://…" value={externalUrl} disabled={Boolean(nativeRoute)} onChange={(e)=>{setExternalUrl(e.target.value);if(e.target.value)setNativeRoute("");}}/>
          </label>
          {(nativeRoute||externalUrl)&&<div className="pathway-action-summary">
            <span>Applicant action:</span>
            <strong>{nativeRoute?NATIVE_APPLICANT_ACTIONS.find(([value])=>value===nativeRoute)?.[1]||nativeRoute:externalUrl}</strong>
          </div>}
        </div>}

        {mode==="conditional"&&<div className="pathway-condition-editor">
          <div className="pathway-condition-heading">
            <strong>Show this step when…</strong>
            <span>Choose the relevant region or applicant response. More advanced multi-condition logic can be added later.</span>
          </div>
          <label>Source
            <select value={conditionSource} onChange={(e)=>changeConditionSource(e.target.value as PathwayConditionSource)}>
              {Object.entries(PATHWAY_CONDITION_SOURCE_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label>{conditionSource==="region"?"Region field":"Applicant answer"}
            <select value={conditionFieldKey} onChange={(e)=>changeConditionField(e.target.value)}>
              <option value="">Choose a field…</option>
              {availableConditionFields.map((field)=><option key={field.key} value={field.key}>{field.label.replace(/^.* · /,"")}</option>)}
            </select>
          </label>
          <label>Condition
            <select value={conditionOperator} onChange={(e)=>setConditionOperator(e.target.value as PathwayConditionOperator)}>
              <option value="equals">Equals</option>
              <option value="not_equals">Does not equal</option>
              {selectedConditionField?.valueType==="boolean"&&<option value="is_true">Is true</option>}
              {selectedConditionField?.valueType==="boolean"&&<option value="is_false">Is false</option>}
              <option value="is_set">Has an answer</option>
              <option value="is_not_set">Has no answer</option>
            </select>
          </label>
          {comparisonNeedsValue&&<label>Value
            {selectedConditionField?.valueType==="boolean"?<select value={conditionValue} onChange={(e)=>setConditionValue(e.target.value)}><option value="true">Yes</option><option value="false">No</option></select>
              :selectedConditionField?.valueType==="yes_no"?<select value={conditionValue} onChange={(e)=>setConditionValue(e.target.value)}><option value="yes">Yes</option><option value="no">No</option></select>
              :selectedConditionField?.valueType==="enum"?<select value={conditionValue} onChange={(e)=>setConditionValue(e.target.value)}>{selectedConditionField.options?.map((option)=><option key={option.value} value={option.value}>{option.label}</option>)}</select>
              :<input value={conditionValue} onChange={(e)=>setConditionValue(e.target.value)} placeholder="Value to match"/>}
          </label>}
        </div>}

        {saveError&&<div className="errors pathway-builder-control-error">{saveError}</div>}
        <div className="pathway-builder-actions">
          <button className="btn btn-secondary" type="button" disabled={busy||index===0} onClick={()=>void movePathwayItem("step",step.id,"up").then(onRefresh)}>↑</button>
          <button className="btn btn-secondary" type="button" disabled={busy||index===count-1} onClick={()=>void movePathwayItem("step",step.id,"down").then(onRefresh)}>↓</button>
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={()=>void setPathwayItemEnabled("step",step.id,!step.enabled).then(onRefresh)}>{step.enabled?"Disable":"Enable"}</button>
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={()=>void archivePathwayItem("step",step.id).then(onRefresh)}>Archive</button>
          <button className="btn btn-primary" type="button" disabled={busy||!title.trim()} onClick={()=>void save()}>Save</button>
        </div>
      </div>
      <ContentBuilder versionId={versionId} step={step} onRefresh={onRefresh}/>
    </>}
  </div>;
}

function SectionEditor({
  versionId,
  section,index,count,editable,onRefresh,onSectionDragStart,onSectionDrop
}:{
  versionId:string;
  section:PathwaySection;
  index:number;
  count:number;
  editable:boolean;
  onRefresh:()=>Promise<void>;
  onSectionDragStart:()=>void;
  onSectionDrop:()=>void;
}){
  const [title,setTitle]=useState(section.title);
  const [description,setDescription]=useState(section.description||"");
  const [phase,setPhase]=useState(section.staffPhaseKey);
  const [newStep,setNewStep]=useState("");
  const [busy,setBusy]=useState(false);
  const [draggedStepId,setDraggedStepId]=useState<string|null>(null);

  useEffect(()=>{setTitle(section.title);setDescription(section.description||"");setPhase(section.staffPhaseKey);},[section]);

  async function saveSection(){
    setBusy(true);
    try{
      await savePathwaySection({versionId,sectionId:section.id,title,description,staffPhaseKey:phase});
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

  async function dropStep(targetId:string){
    if(!editable||!draggedStepId||draggedStepId===targetId){setDraggedStepId(null);return;}
    const ids=section.steps.map((item)=>item.id);
    const from=ids.indexOf(draggedStepId);
    const to=ids.indexOf(targetId);
    if(from<0||to<0){setDraggedStepId(null);return;}
    const [moved]=ids.splice(from,1);
    ids.splice(to,0,moved);
    setDraggedStepId(null);
    setBusy(true);
    try{
      await reorderPathwaySteps(section.id,ids);
      await onRefresh();
    }finally{setBusy(false);}
  }

  return <section
    className={"pathway-builder-section"+(!section.enabled?" is-disabled":"")}
    onDragOver={(event)=>{if(!editable)return;event.preventDefault();event.dataTransfer.dropEffect="move";}}
    onDrop={(event)=>{if(!editable)return;event.preventDefault();onSectionDrop();}}
  >
    <header className="pathway-builder-section-head">
      <div>
        {editable?<input className="pathway-builder-section-title" aria-label="Section title" value={title} onChange={(e)=>setTitle(e.target.value)}/>:<h3>{section.title}</h3>}
        {editable?<textarea aria-label="Section description" value={description} onChange={(e)=>setDescription(e.target.value)} placeholder="Optional section description"/>:section.description?<p className="muted">{section.description}</p>:null}
      </div>
      <div className="pathway-builder-section-meta">
        {editable&&<span
          className="pathway-builder-section-handle"
          draggable
          role="button"
          tabIndex={0}
          aria-label="Drag section to reorder"
          title="Drag section to reorder"
          onDragStart={(event)=>{event.dataTransfer.effectAllowed="move";onSectionDragStart();}}
        >⋮⋮</span>}
        <span className="inline-status">{PHASES.find(([key])=>key===section.staffPhaseKey)?.[1]||section.staffPhaseKey}</span>
      </div>
    </header>

    {editable&&<div className="pathway-builder-section-controls">
      <label>Staff phase<select value={phase} onChange={(e)=>setPhase(e.target.value)}>{PHASES.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <div className="pathway-builder-actions">
        <button className="btn btn-secondary" type="button" disabled={busy||index===0} onClick={()=>void movePathwayItem("section",section.id,"up").then(onRefresh)}>Move up</button>
        <button className="btn btn-secondary" type="button" disabled={busy||index===count-1} onClick={()=>void movePathwayItem("section",section.id,"down").then(onRefresh)}>Move down</button>
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={()=>void setPathwayItemEnabled("section",section.id,!section.enabled).then(onRefresh)}>{section.enabled?"Disable section":"Enable section"}</button>
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={()=>void archivePathwayItem("section",section.id).then(onRefresh)}>Archive section</button>
        <button className="btn btn-primary" type="button" disabled={busy||!title.trim()} onClick={()=>void saveSection()}>Save section</button>
      </div>
    </div>}

    <div className="pathway-builder-step-list">
      {section.steps.map((step,stepIndex)=><StepEditor
        key={step.id}
        versionId={versionId}
        sectionId={section.id}
        step={step}
        index={stepIndex}
        count={section.steps.length}
        editable={editable}
        onRefresh={onRefresh}
        onDragStart={()=>setDraggedStepId(step.id)}
        onDrop={()=>void dropStep(step.id)}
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
  const [history,setHistory]=useState<PathwayHistoryEvent[]>([]);
  const [validation,setValidation]=useState<PathwayValidationResult|null>(null);
  const [selectedVersionId,setSelectedVersionId]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [newLabel,setNewLabel]=useState("");
  const [newNotes,setNewNotes]=useState("");
  const [correctionNote,setCorrectionNote]=useState("");
  const [newSection,setNewSection]=useState("");
  const [previewOpen,setPreviewOpen]=useState(false);
  const [draggedSectionId,setDraggedSectionId]=useState<string|null>(null);

  async function refresh(versionId?:string|null){
    setError("");
    try{
      const next=await getPathwayBuilder(versionId===undefined?selectedVersionId:versionId);
      setData(next);
      setSelectedVersionId(next.selectedVersion.id);
      try{
        setHistory(await getPathwayBuilderHistory(next.selectedVersion.id));
      }catch{
        setHistory([]);
      }
      try{
        setValidation(await getPathwayVersionValidation(next.selectedVersion.id));
      }catch{
        setValidation(null);
      }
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
      setNotice("New pathway-version draft created.");
    }catch(err){setError(err instanceof Error?err.message:"Could not create the draft.");}
    finally{setBusy(false);}
  }

  async function createCorrection(){
    if(!selected||selected.status!=="published"||!correctionNote.trim())return;
    setBusy(true);setError("");setNotice("");
    try{
      const id=await createPathwayCorrectionDraft(selected.id,correctionNote);
      setCorrectionNote("");
      await refresh(id);
      setNotice(`Correction draft created for ${selected.label}. The published revision remains unchanged until you publish this correction.`);
    }catch(err){setError(err instanceof Error?err.message:"Could not create the correction draft.");}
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
    setBusy(true);setError("");setNotice("");
    try{
      const latestValidation=await getPathwayVersionValidation(selected.id);
      setValidation(latestValidation);
      if(latestValidation.blockerCount>0){
        setError(`This draft has ${latestValidation.blockerCount} publish blocker${latestValidation.blockerCount===1?"":"s"}. Resolve the items in Publish readiness before publishing.`);
        return;
      }

      const correction=selected.draftKind==="correction";
      const prompt=correction
        ? `Publish correction revision ${selected.revisionNumber} of Pathway ${selected.label}? Applicants assigned to ${selected.label} will move to this corrected revision.`
        : `Publish Pathway ${selected.label}? New applicants will receive this version. Existing applicants on earlier version labels stay where they are.`;
      if(!window.confirm(prompt))return;

      await publishPathwayVersion(selected.id);
      await refresh(selected.id);
      setNotice(correction
        ? `Correction r${selected.revisionNumber} of Pathway ${selected.label} is published and assigned applicants were updated to the corrected revision.`
        : `Pathway ${selected.label} is now published.`);
    }catch(err){setError(err instanceof Error?err.message:"Could not publish the pathway.");}
    finally{setBusy(false);}
  }

  async function dropSection(targetId:string){
    if(!selected||!editable||!draggedSectionId||draggedSectionId===targetId){setDraggedSectionId(null);return;}
    const ids=selected.sections.map((item)=>item.id);
    const from=ids.indexOf(draggedSectionId);
    const to=ids.indexOf(targetId);
    if(from<0||to<0){setDraggedSectionId(null);return;}
    const [moved]=ids.splice(from,1);
    ids.splice(to,0,moved);
    setDraggedSectionId(null);
    setBusy(true);
    try{
      await reorderPathwaySections(selected.id,ids);
      await refresh(selected.id);
    }catch(err){
      setError(err instanceof Error?err.message:"Could not reorder pathway sections.");
    }finally{setBusy(false);}
  }

  if(!data||!selected)return <section className="settings-section-card"><h2>Pathway Builder</h2>{error?<div className="errors">{error}</div>:<p className="muted">Loading pathway…</p>}</section>;

  const archivedCount=selected.archivedSections.length+selected.archivedSteps.length;
  const previewSections=selected.sections
    .filter((section)=>section.enabled)
    .map((section)=>({...section,steps:section.steps.filter(isApplicantPreviewStep)}))
    .filter((section)=>section.steps.length>0);

  return <div className="page-section-stack pathway-builder">
    <section className="settings-section-card">
      <div className="settings-section-heading">
        <div><p className="eyebrow">Pathway administration</p><h2>Pathway Builder</h2><p className="muted">Build and publish credentialing pathways while preserving exactly what each applicant was assigned.</p></div>
        <span className={"inline-status "+(selected.status==="published"?"complete":selected.status==="draft"?"attention":"")}>{selected.status==="draft"&&selected.draftKind==="correction"?"Correction draft":statusLabel(selected.status)}</span>
      </div>

      {error&&<div className="errors">{error}</div>}
      {notice&&<div className="ok">{notice}</div>}

      <div className="pathway-builder-toolbar">
        <label>Version / revision<select value={selected.id} onChange={(e)=>void refresh(e.target.value)}>{data.versions.map((version)=><option key={version.id} value={version.id}>{versionLabel(version)}</option>)}</select></label>
        <div className="pathway-builder-version-meta">
          <strong>{data.pathwayName} · {selected.label} · Revision {selected.revisionNumber}</strong>
          <span>{selected.changeNotes||"No version notes."}</span>
        </div>
        <div className="pathway-builder-actions">
          <button className="btn btn-secondary" type="button" onClick={()=>setPreviewOpen((value)=>!value)}>{previewOpen?"Hide applicant preview":"Preview applicant view"}</button>
          {editable&&<button className="btn btn-primary" type="button" disabled={busy||!validation||validation.blockerCount>0} onClick={()=>void publish()}>{selected.draftKind==="correction"?"Publish correction":"Publish version"}</button>}
        </div>
      </div>
    </section>

    {editable&&<section className={"settings-section-card pathway-readiness-card "+(validation?.ready?"is-ready":"has-blockers")}>
      <div className="settings-section-heading">
        <div>
          <p className="eyebrow">Pre-publish check</p>
          <h3>Publish readiness</h3>
          <p className="muted">The platform checks for incomplete applicant learning steps, missing links/media, empty enabled sections, and conditional steps that do not have a rule.</p>
        </div>
        {validation
          ? <span className={"inline-status "+(validation.ready?"complete":"attention")}>{validation.ready?"Ready to publish":`${validation.blockerCount} blocker${validation.blockerCount===1?"":"s"}`}</span>
          : <span className="inline-status">Checking…</span>}
      </div>

      {!validation?<p className="muted">Checking this revision…</p>:<>
        {validation.blockers.length>0&&<div className="pathway-readiness-group">
          <strong>Must fix before publishing</strong>
          <div className="pathway-readiness-list">
            {validation.blockers.map((issue,index)=><div className="pathway-readiness-issue blocker" key={issue.blockId||issue.stepId||issue.sectionId||`blocker-${index}`}>
              <span aria-hidden="true">!</span>
              <div><strong>{issue.stepTitle||issue.sectionTitle||"Pathway"}</strong><p>{issue.message}</p></div>
            </div>)}
          </div>
        </div>}
        {validation.warnings.length>0&&<details className="pathway-readiness-group">
          <summary>Warnings ({validation.warningCount})</summary>
          <div className="pathway-readiness-list">
            {validation.warnings.map((issue,index)=><div className="pathway-readiness-issue warning" key={issue.blockId||issue.stepId||issue.sectionId||`warning-${index}`}>
              <span aria-hidden="true">•</span>
              <div><strong>{issue.stepTitle||issue.sectionTitle||"Pathway"}</strong><p>{issue.message}</p></div>
            </div>)}
          </div>
        </details>}
        {validation.ready&&validation.warningCount===0&&<div className="ok">No publish blockers or warnings were found for this revision.</div>}
      </>}
    </section>}

    {previewOpen&&<section className="settings-section-card pathway-builder-preview-shell">
      <div className="pathway-builder-preview-banner">
        <div>
          <p className="eyebrow">Master Administrator preview</p>
          <h3>Applicant view preview</h3>
          <p className="muted">This preview is not visible to applicants. It shows only enabled applicant/shared steps that currently contain native content.</p>
        </div>
        <div className="pathway-builder-preview-meta">
          <strong>Pathway {selected.label} · Revision {selected.revisionNumber}</strong>
          <span>{statusLabel(selected.status)}{selected.draftKind==="correction"?" correction":""}</span>
        </div>
      </div>
      <div className="pathway-builder-preview-applicant">
        {previewSections.length===0?<div className="pathway-builder-preview-empty"><strong>No applicant content to preview yet.</strong><p className="muted">Add native content blocks to an enabled Applicant or Shared step and it will appear here.</p></div>:previewSections.map((section)=><section className="pathway-builder-preview-section" key={section.id}>
          <header>
            <p className="eyebrow">{section.title}</p>
            {section.description&&<p className="muted">{section.description}</p>}
          </header>
          <div className="pathway-builder-preview-steps">
            {section.steps.map((step)=><article className="card pathway-builder-preview-step" key={step.id}>
              <h2>{step.title}</h2>
              {step.description&&<p className="lede">{step.description}</p>}
              <div className="pathway-content-surface pathway-builder-preview-content">
                <PathwayContentBlocks blocks={step.blocks}/>
                {step.config?.externalUrl&&<p className="pathway-content-link"><a className="btn btn-secondary" href={String(step.config.externalUrl)} target="_blank" rel="noreferrer">Open resource</a></p>}
              </div>
              <div className="pathway-content-completion pathway-builder-preview-completion">
                <span className="muted">Preview only — completion is disabled.</span>
                <button className="btn btn-primary" type="button" disabled>{previewCompletionLabel(step)}</button>
              </div>
            </article>)}
          </div>
        </section>)}
      </div>
    </section>}

    {!editable&&selected.status==="published"&&<section className="settings-section-card">
      <div className="settings-section-heading"><div><h3>Correct this published version</h3><p className="muted">Use a correction for a mistake, broken link, wrong document, or wording issue that should be fixed without changing the pathway version label. The current revision stays preserved in history.</p></div></div>
      <label>Required correction note<textarea value={correctionNote} onChange={(e)=>setCorrectionNote(e.target.value)} placeholder="What is wrong, and what needs to be corrected?"/></label>
      <div className="actions"><button className="btn btn-secondary" type="button" disabled={busy||!correctionNote.trim()} onClick={()=>void createCorrection()}>Create correction revision</button></div>
    </section>}

    {!editable&&<section className="settings-section-card pathway-builder-new-version">
      <h3>Create a new pathway version</h3>
      <p className="muted">Use a new version when requirements or the credentialing experience materially change.</p>
      <div className="row">
        <label>Version label<input placeholder="Example: 2027.1" value={newLabel} onChange={(e)=>setNewLabel(e.target.value)}/></label>
        <label>What is changing?<input placeholder="Short internal note" value={newNotes} onChange={(e)=>setNewNotes(e.target.value)}/></label>
      </div>
      <div className="actions"><button className="btn btn-primary" type="button" disabled={busy||!newLabel.trim()} onClick={()=>void createDraft()}>Create new-version draft</button></div>
    </section>}

    <section className="settings-section-card">
      <div className="settings-section-heading">
        <div><h3>Sections & steps</h3><p className="muted">{editable?"This draft is editable. Content blocks, ordering, ownership, and visibility status can be changed before publishing.":"Published and retired revisions are read-only."}</p></div>
        <span className="supporting-meta">{selected.sections.length} sections · {selected.sections.reduce((sum,item)=>sum+item.steps.length,0)} steps</span>
      </div>

      <div className="pathway-builder-section-list">
        {selected.sections.map((section,index)=><SectionEditor
          key={section.id}
          versionId={selected.id}
          section={section}
          index={index}
          count={selected.sections.length}
          editable={editable}
          onRefresh={()=>refresh(selected.id)}
          onSectionDragStart={()=>setDraggedSectionId(section.id)}
          onSectionDrop={()=>void dropSection(section.id)}
        />)}
      </div>

      {editable&&<div className="pathway-builder-add-row section-spaced">
        <input placeholder="New section title" value={newSection} onChange={(e)=>setNewSection(e.target.value)}/>
        <button className="btn btn-secondary" type="button" disabled={busy||!newSection.trim()} onClick={()=>void addSection()}>Add section</button>
      </div>}
    </section>

    <section className="settings-section-card">
      <details className="pathway-builder-archive" open={editable&&archivedCount>0}>
        <summary>Archive <span>{archivedCount}</span></summary>
        <div className="pathway-builder-archive-body">
          {archivedCount===0?<p className="muted">Nothing is archived in this revision.</p>:<>
            {selected.archivedSections.map((item)=><div key={item.id} className="pathway-builder-archive-row">
              <span><strong>Section · {item.title}</strong><small>{item.description||"No description"}</small></span>
              {editable&&<div className="pathway-builder-actions">
                <button className="btn btn-secondary" type="button" onClick={()=>void restorePathwayItem("section",item.id).then(()=>refresh(selected.id))}>Restore</button>
                <button className="btn btn-secondary danger" type="button" onClick={()=>{if(window.confirm(`Permanently delete archived section “${item.title}” and its draft steps?`))void deleteArchivedPathwayItem("section",item.id).then(()=>refresh(selected.id));}}>Delete</button>
              </div>}
            </div>)}
            {selected.archivedSteps.map((item)=><div key={item.id} className="pathway-builder-archive-row">
              <span><strong>Step · {item.title}</strong><small>{item.sectionTitle}</small></span>
              {editable&&<div className="pathway-builder-actions">
                <button className="btn btn-secondary" type="button" onClick={()=>void restorePathwayItem("step",item.id).then(()=>refresh(selected.id))}>Restore</button>
                <button className="btn btn-secondary danger" type="button" onClick={()=>{if(window.confirm(`Permanently delete archived step “${item.title}”?`))void deleteArchivedPathwayItem("step",item.id).then(()=>refresh(selected.id));}}>Delete</button>
              </div>}
            </div>)}
          </>}
        </div>
      </details>
    </section>
    <section className="settings-section-card">
      <details className="pathway-builder-archive" open={false}>
        <summary>Activity history <span>{history.length}</span></summary>
        <div className="pathway-history-list">
          {history.length===0?<p className="muted">No activity has been recorded for this revision yet.</p>:history.map((event)=><div className="pathway-history-row" key={event.id}>
            <div className="pathway-history-marker" aria-hidden="true">•</div>
            <div className="pathway-history-main">
              <strong>{historyLabel(event.action)}</strong>
              {historySummary(event)&&<span>{historySummary(event)}</span>}
              <small>{new Date(event.at).toLocaleString()} · {event.actorName}{event.actorEmail&&event.actorEmail!==event.actorName?` · ${event.actorEmail}`:""}</small>
            </div>
          </div>)}
        </div>
      </details>
    </section>
  </div>;
}
