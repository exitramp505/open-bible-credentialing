import { useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { getSession, isStaff } from "../lib/session";
import { personName, scopedApplications, type LocalApplication } from "../lib/store";
import { getApplicationDraft } from "../lib/applicationDrafts";
import {
  drStatusLabel,
  ensureDivorceRemarriageCases,
  listDivorceRemarriageCases,
  type DRCase
} from "../lib/divorceRemarriage";
import DivorceRemarriagePanel from "./DivorceRemarriagePanel";

type QueueRow = { application: LocalApplication; cases: DRCase[] };

export default function StaffDivorceRemarriage() {
  const session = getSession();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [, setVersion] = useState(0);

  const queue = useMemo<QueueRow[]>(() => {
    if (!session || !isStaff(session)) return [];
    return scopedApplications(session)
      .map((application) => {
        const draft = getApplicationDraft(application.id);
        ensureDivorceRemarriageCases(application, draft?.answers, session.email);
        return { application, cases: listDivorceRemarriageCases(application.id) };
      })
      .filter((row) => row.cases.length > 0)
      .sort((a, b) => b.application.updatedAt.localeCompare(a.application.updatedAt));
  }, [session, selectedId]);

  if (!session || !isStaff(session)) return <Navigate to="/login" replace />;

  const selected = queue.find((row) => row.application.id === selectedId) || null;
  const openCount = queue.reduce(
    (count, row) => count + row.cases.filter((item) => !["resolved_approved", "cancelled"].includes(item.status)).length,
    0
  );

  return (
    <div className="wrap wide">
      <p className="eyebrow">Regional credentialing</p>
      <h1>Divorce & Remarriage</h1>
      <p className="lede">
        Interview and RED review happen early in the process. Board action remains separate and is
        recorded before the applicant's credential vote.
      </p>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="row">
          <div><p className="label">Open D&R cases</p><h2>{openCount}</h2></div>
          <div><p className="label">Applicants with D&R dependency</p><h2>{queue.length}</h2></div>
        </div>
      </div>

      {queue.length === 0 ? (
        <section className="card">
          <h2>No D&R cases in your current scope</h2>
          <p className="muted">Cases appear automatically when prior divorce is reported in Getting Acquainted or the full credential application.</p>
        </section>
      ) : (
        <div className="row" style={{ alignItems: "flex-start", gap: 18 }}>
          <section className="card" style={{ flex: "0 0 340px" }}>
            <p className="label">Case queue</p>
            {queue.map(({ application, cases }) => (
              <button
                key={application.id}
                type="button"
                className="link"
                onClick={() => setSelectedId(application.id)}
                style={{ display: "block", width: "100%", textAlign: "left", padding: "12px 0", borderBottom: "1px solid var(--line, #ddd)" }}
              >
                <strong>{personName(application)}</strong><br />
                <span className="muted">{application.displayId}</span><br />
                {cases.map((item) => (
                  <span key={item.id} style={{ display: "block" }}>
                    {item.subjectType === "applicant" ? "Applicant" : "Spouse"}: {drStatusLabel(item.status)}
                  </span>
                ))}
              </button>
            ))}
          </section>

          <div style={{ flex: 1, minWidth: 0 }}>
            {selected ? (
              <>
                <div className="card" style={{ marginBottom: 18 }}>
                  <p className="eyebrow">{selected.application.displayId}</p>
                  <h2>{personName(selected.application)}</h2>
                  <Link to={`/staff/${selected.application.id}`}>Open full credential file</Link>
                </div>
                <DivorceRemarriagePanel
                  row={selected.application}
                  session={session}
                  key={`${selected.application.id}-${selected.cases.map((item) => item.updatedAt).join("-")}`}
                />
                <button type="button" className="btn btn-secondary" onClick={() => setVersion((value) => value + 1)}>
                  Refresh case queue
                </button>
              </>
            ) : (
              <section className="card">
                <h2>Select a case</h2>
                <p className="muted">Choose an applicant from the queue to work the interview, RED review, and D&R board action.</p>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
