import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { STATE_LABELS, credentialTypeLabel } from "@shared/pathway.js";
import { REGION_NAMES, REGION_ORDER } from "@shared/regions.js";
import { canFullyManage, getSession, isStaff, roleLabel } from "../lib/session";
import {
  canViewApplicant,
  dashboardRow,
  fileBucket,
  listApplications,
  regionLabel,
  setFileBucket,
  subscribe,
  type FileBucket,
  type LocalApplication
} from "../lib/store";
import PipelineBar from "./PipelineBar";
import RequirementStrip from "./RequirementStrip";

const TABS: { id: FileBucket; label: string }[] = [
  { id: "in_process", label: "In process" },
  { id: "on_hold", label: "On hold" },
  { id: "completed", label: "Completed" },
  { id: "archived", label: "Archived" }
];

const EMPTY: Record<FileBucket, string> = {
  in_process: "No applicants in process.",
  on_hold: "No files are on hold.",
  completed: "No completed credentials yet.",
  archived: "No archived files."
};

export default function StaffHome() {
  const session = getSession();
  const [rows, setRows] = useState(() => listApplications().map(dashboardRow));
  const [tab, setTab] = useState<FileBucket>("in_process");
  const [regionFilter, setRegionFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(
    () =>
      subscribe(() => {
        setRows(listApplications().map(dashboardRow));
      }),
    []
  );

  const scoped = useMemo(
    () => rows.filter((row) => canViewApplicant(session, row)),
    [rows, session]
  );

  const counts = useMemo(() => {
    const next = { in_process: 0, on_hold: 0, completed: 0, archived: 0 };
    for (const row of scoped) next[fileBucket(row.workflowState)] += 1;
    return next;
  }, [scoped]);

  const visible = useMemo(() => {
    if (!session) return [];
    return scoped.filter((row) => {
      if (regionFilter !== "all" && row.regionCode !== regionFilter) return false;
      if (query) {
        const hay = `${row.name} ${row.displayId} ${row.districtName || ""} ${row.regionCode || ""}`.toLowerCase();
        if (!hay.includes(query.toLowerCase())) return false;
      }
      return fileBucket(row.workflowState) === tab;
    });
  }, [scoped, tab, query, regionFilter, session]);

  if (!isStaff(session) || !session) return <Navigate to="/login" replace />;

  const manage = canFullyManage(session);

  function changeStatus(row: LocalApplication, bucket: FileBucket) {
    setError("");
    try {
      setFileBucket(row.id, bucket, session.email);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update status.");
    }
  }

  return (
    <div className="wrap staff-wrap">
      <div className="dash-head">
        <div>
          <p className="eyebrow">{roleLabel(session)}</p>
          <h1>Applicants</h1>
        </div>
        <input
          className="search"
          placeholder="Search name or ID"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="dash-controls">
        <div className="seg">
          {TABS.map((item) => (
            <button key={item.id} className={tab === item.id ? "on" : ""} onClick={() => setTab(item.id)}>
              {item.label} <strong>{counts[item.id]}</strong>
            </button>
          ))}
        </div>
        {session.role === "national_administrator" && (
          <select value={regionFilter} onChange={(e) => setRegionFilter(e.target.value)}>
            <option value="all">All regions</option>
            {REGION_ORDER.map((code) => (
              <option key={code} value={code}>
                {REGION_NAMES[code as keyof typeof REGION_NAMES]}
              </option>
            ))}
          </select>
        )}
      </div>

      {error && <div className="errors">{error}</div>}

      {visible.length === 0 ? (
        <div className="card">
          <p className="muted">{EMPTY[tab]}</p>
        </div>
      ) : (
        <div className="applicant-list">
          {visible.map((row) => (
            <article key={row.id} className={`applicant-card${row.needsRegion ? " needs-region" : ""}`}>
              <div className="applicant-head">
                <div>
                  <Link to={`/staff/${row.id}`} className="name-link">
                    {row.name}
                  </Link>
                  <div className="meta">
                    {regionLabel(row.regionCode)}
                    {row.districtName ? ` · ${row.districtName}` : ""} · {credentialTypeLabel(row.credentialType)} ·{" "}
                    {row.displayId}
                  </div>
                  {row.needsRegion && (
                    <p className="region-flag">
                      Needs region
                      {row.attention[0] ? ` · ${row.attention[0]}` : ""}
                    </p>
                  )}
                </div>
                <div className="progress-num">
                  {row.progress.done}/{row.progress.total}
                  <span>complete</span>
                </div>
              </div>
              <PipelineBar state={row.workflowState} />
              <RequirementStrip requirements={row.requirements} />
              <div className="applicant-foot">
                <span className="next">
                  {STATE_LABELS[row.workflowState]} — {row.next}
                </span>
                {manage && (
                  <label className="card-status">
                    <span>Status</span>
                    <select
                      value={fileBucket(row.workflowState)}
                      onClick={(event) => event.stopPropagation()}
                      onChange={(event) => changeStatus(row, event.target.value as FileBucket)}
                    >
                      {TABS.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <Link className="btn btn-primary" to={`/staff/${row.id}`}>
                  {manage ? "Manage" : "Open"}
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
