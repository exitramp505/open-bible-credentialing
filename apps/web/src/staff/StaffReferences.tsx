import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { getLiveAuthSession } from "../lib/liveApplicant";
import { getLiveStaffContext, getStaffReferenceQueue, type LiveStaffContext, type StaffReferenceRow } from "../lib/references";

function prettyKey(key: string) {
  return key.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase());
}

function displayValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value).replaceAll("_", " ");
}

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
  const concerns = rows.filter((row) => row.flags && Object.values(row.flags).some(Boolean)).length;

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
            const flagged = row.flags && Object.values(row.flags).some(Boolean);
            return <button key={row.requestId} type="button" className="link" onClick={() => setSelectedId(row.requestId)} style={{ display: "block", width: "100%", textAlign: "left", padding: "12px 0", borderBottom: "1px solid var(--line, #ddd)" }}><strong>{row.applicantName}</strong> <span className="muted">{row.displayId}</span><br/><span>{row.referenceType.replaceAll("_", " ")} · {row.recipientName}</span><br/><span className={flagged ? "errors" : "muted"}>{row.status === "submitted" ? "Completed" : row.status.replaceAll("_", " ")}{flagged ? " · Review concern" : ""}</span></button>;
          })}
        </section>
        <div style={{ flex: 1, minWidth: 0 }}>
          {!selected ? <section className="card"><h2>Select a reference</h2><p className="muted">Choose a request to see delivery status and, after submission, the confidential response.</p></section> : <>
            <section className="card" style={{ marginBottom: 18 }}><p className="eyebrow">{selected.displayId}</p><h2>{selected.applicantName}</h2><div className="req-row"><span>{selected.referenceType.replaceAll("_", " ")} reference</span><strong>{selected.status.replaceAll("_", " ")}</strong></div><p className="muted">Reference: {selected.recipientName} · {selected.recipientEmail}</p>{selected.sentAt && <p className="muted">Sent {new Date(selected.sentAt).toLocaleString()}</p>}{selected.submittedAt && <p className="muted">Completed {new Date(selected.submittedAt).toLocaleString()}</p>}</section>
            {selected.flags && Object.values(selected.flags).some(Boolean) && <section className="card" style={{ marginBottom: 18 }}><p className="label">Attention flags</p>{Object.entries(selected.flags).filter(([, value]) => Boolean(value)).map(([key]) => <div key={key} className="errors">{prettyKey(key)}</div>)}</section>}
            <section className="card"><p className="label">Confidential response</p>{!selected.answers ? <p className="muted">This reference has not submitted yet.</p> : Object.entries(selected.answers).map(([key, value]) => <div key={key} style={{ marginBottom: 16 }}><strong>{prettyKey(key)}</strong><div>{displayValue(value)}</div></div>)}</section>
          </>}
        </div>
      </div>
    </div>
  );
}
