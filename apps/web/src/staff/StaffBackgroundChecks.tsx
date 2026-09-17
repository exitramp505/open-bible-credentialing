import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { getLiveAuthSession } from "../lib/liveApplicant";
import { getLiveStaffContext } from "../lib/references";
import { getStaffBackgroundCheckQueue, type BackgroundQueueRow } from "../lib/backgroundChecks";
import BackgroundCheckPanel from "./BackgroundCheckPanel";

function pretty(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function StaffBackgroundChecks() {
  const { id } = useParams();
  const [rows, setRows] = useState<BackgroundQueueRow[]>([]);
  const [signedIn, setSignedIn] = useState(true);
  const [authorized, setAuthorized] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const auth = await getLiveAuthSession();
        if (!current) return;
        if (!auth) { setSignedIn(false); return; }
        const staff = await getLiveStaffContext();
        if (!current) return;
        const roles = new Set(staff?.roles.map((item) => item.role) || []);
        const ok = roles.has("national_administrator") || roles.has("credentialing_manager") || roles.has("regional_administrator") || roles.has("red");
        setAuthorized(ok);
        if (ok && !id) setRows(await getStaffBackgroundCheckQueue());
      } catch (err) { if (current) setError(err instanceof Error ? err.message : "Could not load background checks."); }
      finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, [id]);

  const visible = useMemo(() => rows.filter((row) => {
    if (!query.trim()) return true;
    const text = `${row.applicantName} ${row.email} ${row.displayId} ${row.regionName || ""} ${row.status}`.toLowerCase();
    return text.includes(query.trim().toLowerCase());
  }), [rows, query]);

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) return <div className="wrap"><p className="muted">Loading background checks…</p></div>;
  if (!authorized) return <div className="wrap"><div className="errors">Your staff role does not include access to background-check reports.</div></div>;
  if (id) return <div className="wrap wide"><div className="actions" style={{ marginBottom: 16 }}><Link className="btn btn-secondary" to="/staff/background-checks">Back to background checks</Link><Link className="btn btn-secondary" to={`/staff/${id}`}>Open applicant file</Link></div><BackgroundCheckPanel applicationId={id} /></div>;

  return <div className="wrap staff-wrap">
    <div className="dash-head"><div><p className="eyebrow">Credentialing operations</p><h1>Background checks</h1><p className="muted">Initiate provider requests, track applicant completion, receive reports, and resolve follow-up.</p></div><input className="search" placeholder="Search name, email, or ID" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
    {error && <div className="errors">{error}</div>}
    {visible.length === 0 ? <div className="card"><p className="muted">No background checks in this view.</p></div> : <div className="applicant-list">
      {visible.map((row) => <article className="applicant-card" key={row.applicationId}>
        <div className="applicant-head"><div><Link className="name-link" to={`/staff/background-checks/${row.applicationId}`}>{row.applicantName}</Link><div className="meta">{row.regionName || "Region pending"} · {row.displayId}</div><div className="muted">{row.email}</div></div><div className="progress-num"><span>Background check</span>{pretty(row.status)}</div></div>
        {row.status === "applicant_reported_complete" && <p className="region-flag">Applicant reported completion — provider report is needed.</p>}
        {row.status === "follow_up_required" && <p className="region-flag">Internal follow-up required.</p>}
        <div className="applicant-foot"><span className="next">{row.requestedAt ? `Requested ${new Date(row.requestedAt).toLocaleDateString()}` : "Not requested"}</span><Link className="btn btn-primary" to={`/staff/background-checks/${row.applicationId}`}>Open</Link></div>
      </article>)}
    </div>}
  </div>;
}
