import { Link } from "react-router-dom";
import { credentialingProgress, nextApplicantAction, prettyWorkflow } from "../lib/credentialingProgress";
import type { LiveStaffApplicantRow } from "../lib/staffApplicants";
import CredentialingPhaseTrack from "./CredentialingPhaseTrack";

export default function ApplicantSummaryCard({ row }: { row: LiveStaffApplicantRow }) {
  const progress = credentialingProgress(row);
  const next = nextApplicantAction(row);
  const attentionLabel =
    next.attention === "staff" ? "Waiting on us" :
    next.attention === "applicant" ? "Waiting on applicant" :
    next.attention === "shared" ? "Shared next step" :
    next.attention === "complete" ? "Complete" :
    null;

  return <article className={"applicant-card applicant-summary-card"+(row.needsDistrict?" needs-region":"")+(next.attention==="staff"?" waiting-on-us":"")}>
    <Link className="applicant-summary-main" to={"/staff/"+row.applicationId} aria-label={"Open "+row.applicantName+"'s credentialing file"}>
      <header className="applicant-head">
        <div>
          <h2 className="applicant-card-name">{row.applicantName}</h2>
          <div className="meta applicant-location">
            <span>{row.regionName||"Region not set"}</span>
            {row.districtName&&<><span aria-hidden="true">·</span><span>{row.districtName}</span></>}
          </div>
          {row.hasOpenException&&<p className="region-flag">Additional regional review required</p>}
        </div>
        <div className="applicant-status-stack">
          {attentionLabel&&<span className={"attention-pill "+next.attention}>{attentionLabel}</span>}
          <div className="progress-num"><span>Status</span>{prettyWorkflow(row.workflowState)}</div>
        </div>
      </header>

      <div className="applicant-progress-wrap">
        <CredentialingPhaseTrack progress={progress} compact />
        <div className="applicant-progress-copy">
          <strong>{progress.completed?"Credentialing complete":"Current: "+progress.phaseLabel}</strong>
          <span>{progress.completed?"All five stages complete":"Stage "+progress.phaseNumber+" of 5"}</span>
        </div>
      </div>
    </Link>

    <div className="applicant-summary-next">
      <div><small>Do next</small><strong>{next.label}</strong><span>{next.owner}</span></div>
      <Link className="btn btn-secondary" to={"/staff/"+row.applicationId+"?step="+encodeURIComponent(next.step)}>Open</Link>
    </div>
  </article>;
}
