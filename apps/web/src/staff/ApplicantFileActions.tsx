import {useState} from "react";
import type {LiveStaffContext} from "../lib/references";
import type {LiveStaffApplicantRow} from "../lib/staffApplicants";
import {setStaffApplicantArchive,setStaffApplicantHold,deleteArchivedStaffApplicant} from "../lib/staffApplicants";
import "./staff-applicant-overview.css";

type FileAction="hold"|"resume"|"archive"|"restore"|"delete";

export function canManageApplicantFile(row:LiveStaffApplicantRow,staff:LiveStaffContext){
  return staff.roles.some(assignment=>
    assignment.role==="national_administrator"&&!assignment.regionId
  )||staff.roles.some(assignment=>
    assignment.role==="credentialing_manager"
      &&Boolean(row.regionId)&&assignment.regionId===row.regionId
  );
}

function fileActionError(err:unknown){
  const code=typeof err==="object"&&err!==null&&"code" in err?String(err.code):"";
  const message=err instanceof Error?err.message:String(err||"");
  if(code==="PGRST202"||/function .*does not exist|could not find the function|schema cache/i.test(message)){
    return "This action is not active in the database yet. Ask the credentialing administrator to activate the applicant file update.";
  }
  return message||"Could not update this applicant. Please try again.";
}

function actionLabel(action:FileAction){
  return {hold:"Put on hold",resume:"Resume applicant",archive:"Archive file",restore:"Restore file",delete:"Permanently delete file"}[action];
}

export default function ApplicantFileActions({
  row,staff,compact=false,embedded=false,allowDelete=false,onChanged,onDeleted
}:{
  row:LiveStaffApplicantRow;
  staff:LiveStaffContext;
  compact?:boolean;
  embedded?:boolean;
  allowDelete?:boolean;
  onChanged:(state:string)=>void|Promise<void>;
  onDeleted?:()=>void;
}){
  const [action,setAction]=useState<FileAction|null>(null);
  const [reason,setReason]=useState("");
  const [confirmName,setConfirmName]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const isNational=staff.roles.some(assignment=>assignment.role==="national_administrator"&&!assignment.regionId);
  const canManage=canManageApplicantFile(row,staff);
  if(!canManage)return null;

  const closed=["awaiting_national","approved","credentialed"].includes(row.workflowState);
  const archived=row.workflowState==="archived";
  const held=row.workflowState==="on_hold";
  const canChange=!closed;
  const canDelete=allowDelete&&isNational&&archived;
  const requiresReason=action==="archive";
  const requiresName=action==="delete";
  const disabled=busy||(requiresReason&&!reason.trim())||
    (requiresName&&confirmName.trim().toLowerCase()!==row.applicantName.trim().toLowerCase());

  function choose(next:FileAction){
    setAction(next);setError("");setReason("");setConfirmName("");setNotice("");
  }
  function cancel(){
    setAction(null);setError("");setReason("");setConfirmName("");
  }

  async function submit(){
    if(!action||disabled)return;
    setBusy(true);setError("");
    try{
      if(action==="delete"){
        await deleteArchivedStaffApplicant(row.applicationId,confirmName.trim());
        onDeleted?.();
        return;
      }
      const result=action==="hold"||action==="resume"
        ?await setStaffApplicantHold(row.applicationId,action==="hold",reason)
        :await setStaffApplicantArchive(row.applicationId,action==="archive",reason);
      cancel();
      setNotice({
        on_hold:"Applicant is now on hold.",
        archived:"Applicant archived. Their file and progress are preserved."
      }[result.workflowState]||(action==="resume"?"Applicant resumed.":"Applicant restored."));
      await onChanged(result.workflowState);
    }catch(err){
      setError(fileActionError(err));
    }finally{
      setBusy(false);
    }
  }

  const content=<div className="staff-file-actions-body">
      {!action&&<div className="staff-file-action-options">
        {canChange&&!archived&&(held
          ?<button type="button" className="btn btn-secondary" onClick={()=>choose("resume")}>Resume applicant</button>
          :<button type="button" className="btn btn-secondary" onClick={()=>choose("hold")}>Put on hold</button>)}
        {canChange&&(archived
          ?<button type="button" className="btn btn-secondary" onClick={()=>choose("restore")}>Restore applicant</button>
          :<button type="button" className="btn btn-secondary" onClick={()=>choose("archive")}>Archive applicant</button>)}
        {canDelete&&<button type="button" className="link danger-link" onClick={()=>choose("delete")}>Delete applicant file permanently</button>}
      </div>}
      {action&&<div className="staff-file-action-confirm">
        <strong>{actionLabel(action)}</strong>
        <p>{action==="hold"
          ?"Pause this applicant's pathway without losing completed work. You can resume it later."
          :action==="resume"
          ?"Return this applicant to the stage where their pathway was paused."
          :action==="archive"
          ?"Remove this applicant from active work. Their progress and documents will be preserved."
          :action==="restore"
          ?"Return this applicant to the stage they were in before archiving."
          :"This cannot be undone. The credentialing file and its private uploads will be deleted. The shared login account will remain."}</p>
        {(action==="archive"||action==="hold")&&<label>
          {action==="archive"?"Reason for archiving":"Reason for hold (optional)"}
          <textarea rows={2} maxLength={600} value={reason} disabled={busy}
            placeholder="Short note for the record…"
            onChange={event=>setReason(event.target.value)}/>
        </label>}
        {action==="delete"&&<label>
          Type <strong>{row.applicantName}</strong> to confirm deletion
          <input value={confirmName} disabled={busy} autoComplete="off"
            onChange={event=>setConfirmName(event.target.value)}
            placeholder={row.applicantName}/>
        </label>}
        {error&&<p className="errors" role="alert">{error}</p>}
        <div className="actions">
          <button type="button"
            className={"btn "+(action==="delete"?"staff-file-action-danger":"btn-primary")}
            disabled={disabled} onClick={()=>void submit()}>
            {busy?"Updating…":actionLabel(action)}
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={cancel}>Cancel</button>
        </div>
      </div>}
      {!action&&notice&&<p className="ok" role="status">{notice}</p>}
    </div>;
  if(embedded)return <div className="staff-file-actions staff-file-actions-embedded">{content}</div>;
  return <details className={"staff-file-actions"+(compact?" staff-file-actions-compact":"")} open={action?true:undefined}>
    <summary>{compact?"Manage":"File actions"}</summary>
    {content}
  </details>;
}
