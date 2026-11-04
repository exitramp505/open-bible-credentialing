import {formatStamp} from "../lib/format";
import {useEffect,useState} from "react";
import {saveStaffExternalVerification,type StaffExternalVerification,type StaffExternalStatus} from "../lib/staffExternalVerifications";

const STATUS_OPTIONS:Array<{value:StaffExternalStatus;label:string}>=[
  {value:"unverified",label:"Not yet verified"},
  {value:"verified",label:"Verified"},
  {value:"needs_follow_up",label:"Needs follow-up"},
  {value:"not_required",label:"Not required"}
];

export function externalStatusLabel(entry?:StaffExternalVerification|null) {
  if(!entry||entry.status==="unverified")return "Verify externally";
  return STATUS_OPTIONS.find(item=>item.value===entry.status)?.label||"Verify externally";
}

export default function StaffExternalRequirement({
  applicationId,requirementKey,entry,canVerify,onSaved,source
}:{
  applicationId:string;
  requirementKey:string;
  entry?:StaffExternalVerification|null;
  canVerify:boolean;
  onSaved:()=>Promise<void>|void;
  source:string;
}){
  const [status,setStatus]=useState<StaffExternalStatus>(entry?.status||"unverified");
  const [note,setNote]=useState(entry?.note||"");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [showEditor,setShowEditor]=useState(false);
  const finished=entry?.status==="verified"||entry?.status==="not_required";
  useEffect(()=>{
    setStatus(entry?.status||"unverified");
    setNote(entry?.note||"");
    setShowEditor(false);
  },[applicationId,requirementKey,entry?.status,entry?.note]);
  async function save(){
    setBusy(true);setError("");setNotice("");
    try {
      await saveStaffExternalVerification(applicationId,requirementKey,status,note.trim());
      await onSaved();
      setShowEditor(false);
      setNotice("Verification recorded.");
    } catch(err){setError(err instanceof Error?err.message:"Could not record verification.");}
    finally{setBusy(false);}
  }
  return <div className={"staff-external-review"+(entry?.status==="verified"?" is-verified":"")}>
    {(!finished||showEditor)&&<p className="muted">{source}</p>}
    <div className="staff-external-current">
      <strong>{externalStatusLabel(entry)}</strong>
      {entry?.recordedAt&&<small>Recorded by {entry.recordedBy} · {formatStamp(entry.recordedAt)}</small>}
      {entry?.note&&<p className="prewrap">{entry.note}</p>}
    </div>
    {canVerify&&finished&&!showEditor&&
      <button className="btn btn-secondary staff-review-change" type="button"
        onClick={()=>setShowEditor(true)}>Change verification</button>}
    {canVerify&&(!finished||showEditor)&&<div className="staff-external-controls">
      <label>Status
        <select value={status} onChange={(event)=>setStatus(event.target.value as StaffExternalStatus)}>
          {STATUS_OPTIONS.map(option=><option value={option.value} key={option.value}>{option.label}</option>)}
        </select>
      </label>
      <label>Verification note <span className="muted">(optional)</span>
        <textarea rows={2} maxLength={1500} value={note} onChange={(event)=>setNote(event.target.value)}
          placeholder="Source, outcome, or next steps"/>
      </label>
      <button className="btn btn-secondary" type="button" disabled={busy} onClick={()=>void save()}>
        {busy?"Saving…":"Save verification"}
      </button>
    </div>}
    {error&&<div className="errors" role="alert">{error}</div>}
    {notice&&!finished&&<div className="ok" role="status">{notice}</div>}
    {!canVerify&&!finished&&<p className="muted">An authorized regional reviewer records verification.</p>}
  </div>;
}
