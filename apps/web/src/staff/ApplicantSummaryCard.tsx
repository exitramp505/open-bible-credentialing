import { Link } from "react-router-dom";
import { credentialingProgress, nextApplicantAction, prettyWorkflow } from "../lib/credentialingProgress";
import type { LiveStaffApplicantRow } from "../lib/staffApplicants";

export default function ApplicantSummaryCard({ row }: { row: LiveStaffApplicantRow }) {
  const progress = credentialingProgress(row);
  const next = nextApplicantAction(row);

  return <article className={"applicant-card applicant-summary-card"+(row.needsDistrict?" needs-region":"")}>
    <Link className="applicant-summary-main" to={"/staff/"+row.applicationId} aria-label={"Open "+row.applicantName+"'s credentialing file"}>
      <header className="applicant-head">
        <div>
          <h2 className="applicant-card-name">{row.applicantName}</h2>
          <div className="meta">{row.regionName||"Region not set"}{row.districtCode?" · "+row.districtCode:""}{" · "}{row.credentialTypeName||"Credential type pending"}{" · "}{row.displayId}</div>
          <div className="muted">{row.email}</div>
          {row.hasOpenException&&<p className="region-flag">Additional regional review required</p>}
        </div>
        <div className="progress-num"><span>Status</span>{prettyWorkflow(row.workflowState)}</div>
      </header>

      <div className="applicant-progress-wrap">
        <div className="progress applicant-phase-progress" aria-label={"Phase "+progress.phaseNumber+" of 5"}>
          {progress.segments.map((on,index)=><span key={index} className={on?"on":""}/>)}
        </div>
        <div className="applicant-progress-copy">
          <strong>{progress.completed?"Complete":"Phase "+progress.phaseNumber+" of 5"}</strong>
          <span>{progress.phaseLabel}</span>
        </div>
      </div>
    </Link>

    <div className="applicant-summary-next">
      <div><small>Do next</small><strong>{next.label}</strong><span>{next.owner}</span></div>
      <Link className="btn btn-secondary" to={"/staff/"+row.applicationId+"?step="+encodeURIComponent(next.step)}>Open</Link>
    </div>
  </article>;
}
