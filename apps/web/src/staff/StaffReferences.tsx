import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { getLiveAuthSession } from "../lib/liveApplicant";
import { getLiveStaffContext, getStaffReferenceQueue, type LiveStaffContext, type StaffReferenceRow } from "../lib/references";
import {referenceAttentionReasons,referenceAttentionState,referenceQuestions} from "@shared/reference-review.js";
import ReferenceAttentionReview from "./ReferenceAttentionReview";
import {ResponseField,ResponseSection,StaffResponseView} from "../components/StaffResponseView";

export default function StaffReferences() {
  const [staff, setStaff] = useState<LiveStaffContext | null>(null);
  const [rows, setRows] = useState<StaffReferenceRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function refresh() {
    setRows(await getStaffReferenceQueue());
  }

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const auth = await getLiveAuthSession();
        if (!current) return;
        if (!auth) { setSignedIn(false); return; }
        const staffContext = await getLiveStaffContext();
        if (!current) return;
        if (!staffContext) { setStaff(null); return; }
        setStaff(staffContext);
        const queue = await getStaffReferenceQueue();
        if (current) setRows(queue);
      } catch (err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load the reference queue.");
      } finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, []);

  const selected = useMemo(() => rows.find((row) => row.requestId === selectedId) || null, [rows, selectedId]);
  const completed = rows.filter((row) => row.status === "submitted").length;
  const concerns = rows.filter((row) => referenceAttentionState(row).needsAction).length;
  const canReview=Boolean(staff?.roles.some(item=>["national_administrator","credentialing_manager","red","regional_administrator","district_director"].includes(item.role)));

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) return <div className="wrap"><p className="muted">Loading confidential references…</p></div>;
  if (!staff) return <div className="wrap"><h1>References</h1><div className="errors">This signed-in account does not have a live credentialing staff role.</div></div>;

  return (
    <div className="wrap wide">
      <p className="eyebrow">Regional credentialing · Confidential</p>
      <h1>References</h1>
      <p className="lede">Reference responses are confidential credentialing records. Applicant access is limited to sent/opened/completed status.</p>
      {error && <div className="errors">{error}</div>}
      <div className="card" style={{ marginBottom: 18 }}><div className="row"><div><p className="label">Requests in scope</p><h2>{rows.length}</h2></div><div><p className="label">Completed</p><h2>{completed}</h2></div><div><p className="label">Flagged for attention</p><h2>{concerns}</h2></div></div></div>
      <div className="row" style={{ alignItems: "flex-start", gap: 18 }}>
        <section className="card" style={{ flex: "0 0 380px" }}>
          <div className="req-row"><p className="label">Reference queue</p><button type="button" className="link" onClick={() => void refresh()}>Refresh</button></div>
          {rows.length === 0 ? <p className="muted">No reference requests are currently visible to this role.</p> : rows.map((row) => {
            const attention = referenceAttentionState(row);
            return <button key={row.requestId} type="button" className="link" onClick={() => setSelectedId(row.requestId)} style={{ display: "block", width: "100%", textAlign: "left", padding: "12px 0", borderBottom: "1px solid var(--line, #ddd)" }}><strong>{row.applicantName}</strong><br/><span>{row.referenceType.replaceAll("_", " ")} · {row.recipientName}</span><br/><span className={attention.needsAction ? "errors" : "muted"}>{attention.label}</span></button>;
          })}
        </section>
        <div style={{ flex: 1, minWidth: 0 }}>
          {!selected ? <section className="card"><h2>Select a reference</h2><p className="muted">Choose a request to see delivery status and, after submission, the confidential response.</p></section> : <>
            <section className="card" style={{ marginBottom: 18 }}><p className="eyebrow">Confidential reference</p><h2>{selected.applicantName}</h2><div className="req-row"><span>{selected.referenceType.replaceAll("_", " ")} reference</span><strong>{selected.status.replaceAll("_", " ")}</strong></div><p className="muted">Reference: {selected.recipientName} · {selected.recipientEmail}</p>{selected.sentAt && <p className="muted">Sent {new Date(selected.sentAt).toLocaleString()}</p>}{selected.submittedAt && <p className="muted">Completed {new Date(selected.submittedAt).toLocaleString()}</p>}</section>
            {referenceAttentionReasons(selected.flags||{},selected.answers||{}).length>0&&<section className="staff-reference-attention">
              <strong>Why this reference needs attention</strong>
              <ul>{referenceAttentionReasons(selected.flags||{},selected.answers||{}).map(reason=><li key={reason.key}>
                <strong>{reason.title}</strong>{reason.detail&&<p>{reason.detail}</p>}
              </li>)}</ul>
            </section>}
            {referenceAttentionReasons(selected.flags||{},selected.answers||{}).length>0&&selected.status==="submitted"&&
              <ReferenceAttentionReview reference={selected} canReview={canReview} onSaved={refresh}/>}
            {selected.answers?
              <StaffResponseView title="Confidential reference responses" meta={selected.submittedAt?new Date(selected.submittedAt).toLocaleString():null}>
                <ResponseSection title="Reference answers">
                  {referenceQuestions(selected.referenceType,selected.answers).map(field=><ResponseField key={field.key} label={field.label} value={field.value}/>)}
                </ResponseSection>
              </StaffResponseView>:
              <section className="card"><p className="muted">This reference has not submitted yet.</p></section>}
          </>}
        </div>
      </div>
    </div>
  );
}
