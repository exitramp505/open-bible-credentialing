import { Link } from "react-router-dom";
import { actionAttentionLabel, credentialingProgress, nextApplicantAction, prettyWorkflow } from "../lib/credentialingProgress";
import type { LiveStaffApplicantRow } from "../lib/staffApplicants";
import type {LiveStaffContext} from "../lib/references";
import ApplicantFileActions from "./ApplicantFileActions";
import CredentialingPhaseTrack from "./CredentialingPhaseTrack";

export default function ApplicantSummaryCard({row,staff,onChanged}:{
  row:LiveStaffApplicantRow;
  staff:LiveStaffContext;
  onChanged:(state:string)=>void|Promise<void>;
}) {
  const progress = credentialingProgress(row);
  const next = nextApplicantAction(row);
  const attentionLabel = actionAttentionLabel(next.attention);
  const paused=row.workflowState==="on_hold";
  const archived=["archived","withdrawn","declined"].includes(row.workflowState);
  const inactive=paused||archived;

  return <article className={"applicant-card applicant-summary-card"+(row.needsDistrict?" needs-region":"")+(next.attention==="staff"?" waiting-on-us":"")}>
    <Link className="applicant-summary-main" to={"/staff/"+row.applicationId} aria-label={"Open "+row.applicantName+"'s credentialing file"}>
      <header className="applicant-head">
        <div>
          <h2 className="applicant-card-name">{row.applicantName}</h2>
          <div className="meta applicant-location">
            <span>{row.regionName||"Region not set"}</span>
            {row.districtName&&<><span aria-hidden="true">·</span><span>{row.districtName}</span></>}
          </div>
          {row.pathwayVersionLabel&&<div className="applicant-pathway-version">Pathway {row.pathwayVersionLabel}</div>}
          {row.hasOpenException&&<p className="region-flag">Additional regional review required</p>}
        </div>
        <div className="applicant-status-stack">
          {attentionLabel&&<span className={"attention-pill "+next.attention}>{attentionLabel}</span>}
          <div className="progress-num"><span>Status</span>{prettyWorkflow(row.workflowState)}</div>
        </div>
      </header>

      {!inactive&&<div className="applicant-progress-wrap">
        <CredentialingPhaseTrack progress={progress} compact />
        <div className="applicant-progress-copy">
          <strong>{progress.completed?"Credentialing complete":"Current: "+progress.phaseLabel}</strong>
          <span>{progress.completed?"All five stages complete":"Stage "+progress.phaseNumber+" of 5"}</span>
        </div>
      </div>}
    </Link>

    <div className="applicant-summary-next">
      <div>
        <small>{inactive?"Status":"Do next"}</small>
        <strong>{paused?"Applicant on hold":archived?"File not in active pipeline":next.label}</strong>
        <span>{paused?"Progress saved · Resume when ready":archived?"Open the file to review or restore":next.owner}</span>
      </div>
      <div className="applicant-summary-actions">
        <ApplicantFileActions key={row.applicationId} row={row} staff={staff} compact onChanged={onChanged}/>
        <Link className="btn btn-secondary" to={"/staff/"+row.applicationId+(inactive?"":"?step="+encodeURIComponent(next.step))}>Open</Link>
      </div>
    </div>
  </article>;
}
