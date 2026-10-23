import { Link, Navigate } from "react-router-dom";
import { JOURNEY_STAGES, STATE_LABELS, itemsForJourneyStage } from "@shared/pathway.js";
import { getSession } from "../lib/session";
import { listApplications, setRequirementStatus, subscribe } from "../lib/store";
import { useEffect, useState } from "react";
import PipelineBar from "../staff/PipelineBar";
import RequirementStrip from "../staff/RequirementStrip";

function fileForSession(session: { email: string; applicationId?: string | null }) {
  const rows = listApplications();
  return (
    rows.find((row) => session.applicationId && row.id === session.applicationId) ||
    rows.find((row) => row.invitedEmail === session.email) ||
    rows.find((row) => (row.answers as { email?: string }).email === session.email)
  );
}

export default function ApplicantHome() {
  const session = getSession();
  const [mine, setMine] = useState(() => (session ? fileForSession(session) : undefined));

  useEffect(
    () =>
      subscribe(() => {
        if (!session) return;
        setMine(fileForSession(session));
      }),
    [session]
  );

  if (!session) return <Navigate to="/login" replace />;
  if (session.role !== "applicant") return <Navigate to="/staff" replace />;
  if (!mine) {
    return (
      <div className="wrap">
        <h1>No pathway found for {session.email}</h1>
        <p className="muted">
          After the RED approves Getting Acquainted, use the link in your invite email to create an
          account. That account is attached to your existing file.
        </p>
      </div>
    );
  }

  const open = mine.requirements.filter(
    (item) =>
      item.owner === "applicant" &&
      item.status !== "complete" &&
      item.status !== "waived" &&
      item.status !== "not_applicable"
  );
  const application = mine.requirements.find((item) => item.key === "application_form");
  const uploads = mine.requirements.filter((item) => item.group === "documents");
  const applicationComplete = application?.status === "complete";

  return (
    <div className="wrap">
      <p className="eyebrow">Credentialing pathway</p>
      <h1>Welcome, {session.name}.</h1>
      <p className="lede">
        {STATE_LABELS[mine.workflowState]}. Complete the open items below. Staff will see each one as
        it lands.
      </p>
      <PipelineBar state={mine.workflowState} />
      <RequirementStrip requirements={mine.requirements} />

      <section className="card">
        <p className="label">Application</p>
        <p className="muted">
          Application for Ministerial Credentials. Your work saves automatically, so you can leave
          and return without using a Save button.
        </p>
        <div className="req-row">
          <span>{applicationComplete ? "✓" : "○"} Credential application</span>
          {!applicationComplete && mine.workflowState === "active_pathway" && (
            <Link className="btn btn-primary" to="/me/application">
              Start or continue application
            </Link>
          )}
          {applicationComplete && <span className="ok">Submitted</span>}
        </div>
      </section>

      {applicationComplete && (
        <section className="card">
          <p className="label">Uploads</p>
          <p className="muted">
            This is the next section after the application. The upload screen will collect the
            documents required for the applicant's credential file.
          </p>
          {uploads.map((item) => (
            <div key={item.key} className="req-row">
              <span>
                {item.status === "complete" ? "✓" : "○"} {item.label}
              </span>
            </div>
          ))}
        </section>
      )}

      {JOURNEY_STAGES.filter((stage) => stage.phase === "pathway" && stage.id !== "application").map(
        (stage) => {
          const items = itemsForJourneyStage(mine.requirements, stage.id).filter(
            (item) => item.owner === "applicant" || item.owner === "third_party"
          );
          if (!items.length) return null;
          return (
            <section key={stage.id} className="card">
              <p className="label">{stage.label}</p>
              {stage.subtitle && <p className="muted">{stage.subtitle}</p>}
              {items.map((item) => (
                <div key={item.key} className="req-row">
                  <span>
                    {item.status === "complete" ? "✓" : "○"} {item.label}
                  </span>
                  {item.status !== "complete" && mine.workflowState !== "awaiting_routing" && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setRequirementStatus(mine.id, item.key, "complete", session.email)}
                    >
                      Mark complete
                    </button>
                  )}
                </div>
              ))}
            </section>
          );
        }
      )}

      {open.length === 0 && (
        <p className="ok">You have no remaining applicant-owned items. Staff will take the next step.</p>
      )}
    </div>
  );
}
