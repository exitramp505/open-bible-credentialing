import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { getLiveAuthSession } from "../lib/liveApplicant";
import { getLiveStaffContext, type LiveStaffContext } from "../lib/references";
import { getStaffApplicantQueue, type LiveStaffApplicantRow } from "../lib/staffApplicants";

type Bucket = "in_process" | "on_hold" | "completed" | "archived";
const TABS: Array<{ id: Bucket; label: string }> = [
  { id: "in_process", label: "In process" },
  { id: "on_hold", label: "On hold" },
  { id: "completed", label: "Completed" },
  { id: "archived", label: "Archived" }
];

function bucketFor(state: string): Bucket {
  if (state === "on_hold") return "on_hold";
  if (state === "credentialed") return "completed";
  if (["archived", "declined", "withdrawn"].includes(state)) return "archived";
  return "in_process";
}

function pretty(value: string | null | undefined) {
  return String(value || "Not set").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function staffLabel(staff: LiveStaffContext) {
  const roles = staff.roles.map((item) => item.role);
  if (roles.includes("national_administrator")) return "National · all regions";
  if (roles.includes("credentialing_manager")) return "Credentialing Manager";
  if (roles.includes("red")) return "Regional Executive Director";
  if (roles.includes("regional_administrator")) return "Regional Administrator";
  if (roles.includes("district_director")) return "District Director";
  return "Credentialing staff";
}

export default function LiveStaffHome() {
  const [staff, setStaff] = useState<LiveStaffContext | null>(null);
  const [rows, setRows] = useState<LiveStaffApplicantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Bucket>("in_process");
  const [query, setQuery] = useState("");
  const [regionFilter, setRegionFilter] = useState("all");

  async function refresh() {
    setError("");
    try { setRows(await getStaffApplicantQueue()); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load applicants."); }
  }

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const auth = await getLiveAuthSession();
        if (!current) return;
        if (!auth) { setSignedIn(false); return; }
        const nextStaff = await getLiveStaffContext();
        if (!current) return;
        setStaff(nextStaff);
        if (nextStaff) setRows(await getStaffApplicantQueue());
      } catch (err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load the staff workspace.");
      } finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, []);

  const counts = useMemo(() => {
    const next: Record<Bucket, number> = { in_process: 0, on_hold: 0, completed: 0, archived: 0 };
    for (const row of rows) next[bucketFor(row.workflowState)] += 1;
    return next;
  }, [rows]);

  const regions = useMemo(() => Array.from(new Map(rows.filter((row) => row.regionCode).map((row) => [row.regionCode!, row.regionName || row.regionCode!])).entries()), [rows]);
  const isNational = Boolean(staff?.roles.some((item) => item.role === "national_administrator"));
  const visible = useMemo(() => rows.filter((row) => {
    if (bucketFor(row.workflowState) !== tab) return false;
    if (isNational && regionFilter !== "all" && row.regionCode !== regionFilter) return false;
    if (!query.trim()) return true;
    const haystack = `${row.applicantName} ${row.displayId} ${row.email} ${row.regionName || ""} ${row.districtCode || ""} ${row.districtName || ""}`.toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  }), [rows, tab, isNational, regionFilter, query]);

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) return <div className="wrap"><p className="muted">Loading live applicants…</p></div>;
  if (!staff) return <div className="wrap"><h1>Applicants</h1><div className="errors">This account does not have credentialing staff access.</div></div>;

  return <div className="wrap staff-wrap">
    <div className="dash-head">
      <div><p className="eyebrow">{staffLabel(staff)}</p><h1>Applicants</h1><p className="muted">Live credentialing records from Supabase.</p></div>
      <input className="search" placeholder="Search name, email, or ID" value={query} onChange={(event) => setQuery(event.target.value)} />
    </div>

    <div className="dash-controls">
      <div className="seg">{TABS.map((item) => <button key={item.id} className={tab === item.id ? "on" : ""} onClick={() => setTab(item.id)}>{item.label} <strong>{counts[item.id]}</strong></button>)}</div>
      {isNational && <select value={regionFilter} onChange={(event) => setRegionFilter(event.target.value)}><option value="all">All regions</option>{regions.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select>}
      <button className="btn btn-secondary" type="button" onClick={() => void refresh()}>Refresh</button>
    </div>

    {error && <div className="errors">{error}</div>}
    {visible.length === 0 ? <div className="card"><p className="muted">No applicants in this view.</p></div> : <div className="applicant-list">
      {visible.map((row) => <article key={row.applicationId} className={`applicant-card${row.needsDistrict ? " needs-region" : ""}`}>
        <div className="applicant-head">
          <div>
            <Link to={`/staff/${row.applicationId}`} className="name-link">{row.applicantName}</Link>
            <div className="meta">{row.regionName || "Region not set"}{row.districtCode ? ` · ${row.districtCode}` : ""} · {row.credentialTypeName || "Credential type pending"} · {row.displayId}</div>
            <div className="muted">{row.email}</div>
            {row.hasOpenException && <p className="region-flag">Additional regional review required</p>}
          </div>
          <div className="progress-num"><span>Status</span>{pretty(row.workflowState)}</div>
        </div>
        <div className="req-row"><span>References</span><strong>{pretty(row.referencesStatus || "not started")}</strong></div>
        <div className="req-row"><span>Doctrine</span><strong>{pretty(row.doctrineStatus || "not started")}</strong></div>
        <div className="applicant-foot"><span className="next">Submitted {row.submittedAt ? new Date(row.submittedAt).toLocaleString() : "—"}</span><Link className="btn btn-primary" to={`/staff/${row.applicationId}`}>Open</Link></div>
      </article>)}
    </div>}
  </div>;
}
