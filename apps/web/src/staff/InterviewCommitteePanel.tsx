import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  cancelStaffCommittee,
  committeeAccessUrl,
  createStaffInterviewCommittee,
  getStaffInterviewCommittee,
  issueStaffCommitteeAccess,
  markStaffCommitteeReady,
  refreshStaffInterviewCommitteePacket,
  revokeStaffCommitteeAccess,
  type CommitteeAccess,
  type CommitteeMemberInput,
  type StaffCommitteeContext
} from "../lib/interviewCommittees";

const EMPTY_LEADER: CommitteeMemberInput = {
  name: "",
  email: "",
  phone: "",
  isRegionalBoardMember: false,
  isOpenBibleCredentialedMinister: true,
  isLocalOrApplicantChurch: false,
  qualificationNote: ""
};

function formatWhen(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function qualifications(member: StaffCommitteeContext["members"][number]) {
  const items: string[] = [];
  if (member.isLeader) items.push("Interview leader");
  if (member.isRegionalBoardMember) items.push("Regional Board");
  if (member.isOpenBibleCredentialedMinister) items.push("Open Bible credentialed minister");
  if (member.isLocalOrApplicantChurch) items.push("Applicant church / local area");
  if (member.additionalRoleLabel) items.push(member.additionalRoleLabel);
  return items;
}

export default function InterviewCommitteePanel({ applicationId,onChanged }: { applicationId: string;onChanged?:()=>void|Promise<void> }) {
  const [context, setContext] = useState<StaffCommitteeContext | null>(null);
  const [leader, setLeader] = useState<CommitteeMemberInput>(EMPTY_LEADER);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [access, setAccess] = useState<CommitteeAccess | null>(null);
  async function refreshParent(){
    // The saved result is already authoritative locally; a parent refresh
    // failure must never be reported as a failed committee action.
    try{await onChanged?.();}catch{}
  }

  async function refresh() {
    setContext(await getStaffInterviewCommittee(applicationId));
  }

  useEffect(() => {
    let current = true;
    void getStaffInterviewCommittee(applicationId)
      .then((next) => { if (current) setContext(next); })
      .catch((err) => { if (current) setError(err instanceof Error ? err.message : "Could not load interview committee setup."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [applicationId]);

  const leaderMember = useMemo(() => context?.members.find((member) => member.isLeader) || null, [context]);
  const newerPacketAvailable = Boolean(
    context?.committee && context.latestReadyPacket && context.latestReadyPacket.packetId !== context.committee.packetId
  );

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy("create"); setError(""); setNotice(""); setAccess(null);
    try {
      const result = await createStaffInterviewCommittee(applicationId, leader);
      setContext(result.context);
      setAccess(result.leaderAccess);
      setNotice("Interview leader assigned. Copy the private setup link below and send it only to the leader.");
      setLeader(EMPTY_LEADER);
      void refreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the interview committee.");
    } finally { setBusy(""); }
  }

  async function issue(memberId: string) {
    setBusy(`issue:${memberId}`); setError(""); setNotice(""); setAccess(null);
    try {
      const next = await issueStaffCommitteeAccess(applicationId, memberId);
      setAccess(next);
      setNotice(next.isLeader ? "A new leader setup link was issued; the prior link is revoked." : "A new participant packet link was issued; any prior link for this participant is revoked.");
      await refresh();
      void refreshParent();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not issue committee access."); }
    finally { setBusy(""); }
  }

  async function revoke(memberId: string) {
    setBusy(`revoke:${memberId}`); setError(""); setNotice(""); setAccess(null);
    try {
      setContext(await revokeStaffCommitteeAccess(applicationId, memberId));
      setNotice("Committee access revoked.");
      void refreshParent();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not revoke committee access."); }
    finally { setBusy(""); }
  }

  async function refreshPacket() {
    setBusy("packet"); setError(""); setNotice(""); setAccess(null);
    try {
      setContext(await refreshStaffInterviewCommitteePacket(applicationId));
      setNotice("Committee moved to the current interview packet. Participant links must be issued again after the roster is reconfirmed.");
      void refreshParent();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not refresh the committee packet."); }
    finally { setBusy(""); }
  }

  async function markReady() {
    setBusy("ready"); setError(""); setNotice(""); setAccess(null);
    try {
      setContext(await markStaffCommitteeReady(applicationId));
      setNotice("Committee roster is ready. Participant packet links can now be issued.");
      void refreshParent();
    } catch (err) { setError(err instanceof Error ? err.message : "Committee requirements are not yet satisfied."); }
    finally { setBusy(""); }
  }

  async function cancel() {
    if (!window.confirm("Cancel this interview committee and revoke all of its access links?")) return;
    setBusy("cancel"); setError(""); setNotice(""); setAccess(null);
    try {
      setContext(await cancelStaffCommittee(applicationId, "Cancelled during committee setup"));
      setNotice("Interview committee cancelled and access revoked.");
      void refreshParent();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not cancel the committee."); }
    finally { setBusy(""); }
  }

  async function copyAccess() {
    if (!access) return;
    const url = committeeAccessUrl(access.token);
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Private committee link copied to the clipboard.");
    } catch {
      setNotice("Copy the private link shown below.");
    }
  }

  if (loading) return <section className="card embedded-panel"><p className="muted">Loading interview committee…</p></section>;
  if (!context) return <section className="card embedded-panel"><p className="label">Credential interview</p><div className="errors">{error || "Committee data is unavailable."}</div></section>;

  return <section className="card committee-panel embedded-panel">
    <div className="packet-builder-head">
      <div>
        <p className="label">Credential interview</p>
        <h2 className="compact-heading">Interview Committee</h2>
        <p className="muted">Assign the interview leader, validate the committee makeup, and control temporary access to the frozen interview packet.</p>
      </div>
      {context.committee && <span className={`pill ${context.committee.status === "ready" ? "" : "warn"}`}>{context.committee.status.replace("_", " ")}</span>}
    </div>

    {error && <div className="errors section-spaced-sm">{error}</div>}
    {notice && <div className="ok section-spaced-sm">{notice}</div>}

    {access && <div className="committee-access-box section-spaced-sm">
      <strong>{access.isLeader ? "Private leader setup link" : "Private committee packet link"}</strong>
      <p className="muted">Expires {formatWhen(access.expiresAt)}. Issuing another link for this person automatically revokes this one.</p>
      <input readOnly value={committeeAccessUrl(access.token)} onFocus={(event) => event.currentTarget.select()} />
      <div className="actions"><button className="btn btn-secondary" type="button" onClick={() => void copyAccess()}>Copy private link</button></div>
    </div>}

    {!context.committee ? <>
      {!context.latestReadyPacket ? <div className="packet-note section-spaced">
        <strong>An interview-ready packet is required first.</strong> Finish the prerequisites and build a frozen interview-ready packet before assigning an interview leader.
      </div> : context.canManage ? <form onSubmit={(event) => void create(event)} className="committee-create-form section-spaced">
        <p className="muted">This committee will start on frozen interview packet <strong>v{context.latestReadyPacket.version}</strong>.</p>
        <div className="row">
          <label>Interview leader
            <input required value={leader.name} onChange={(event) => setLeader({ ...leader, name: event.target.value })} placeholder="Full name" />
          </label>
          <label>Email
            <input required type="email" value={leader.email} onChange={(event) => setLeader({ ...leader, email: event.target.value })} placeholder="leader@example.org" />
          </label>
        </div>
        <label>Phone
          <input value={leader.phone || ""} onChange={(event) => setLeader({ ...leader, phone: event.target.value })} placeholder="Optional" />
        </label>
        <fieldset className="committee-qualifications">
          <legend>Leader qualifications</legend>
          <label><input type="checkbox" checked={leader.isRegionalBoardMember} onChange={(event) => setLeader({ ...leader, isRegionalBoardMember: event.target.checked })} /> Regional Board member</label>
          <label><input type="checkbox" checked={leader.isOpenBibleCredentialedMinister} onChange={(event) => setLeader({ ...leader, isOpenBibleCredentialedMinister: event.target.checked })} /> Open Bible credentialed minister</label>
          <label><input type="checkbox" checked={leader.isLocalOrApplicantChurch} onChange={(event) => setLeader({ ...leader, isLocalOrApplicantChurch: event.target.checked })} /> From the applicant's church or local area</label>
        </fieldset>
        <label>Qualification / assignment note
          <textarea value={leader.qualificationNote || ""} onChange={(event) => setLeader({ ...leader, qualificationNote: event.target.value })} placeholder="Optional context about why this person is leading the interview." />
        </label>
        <div className="actions"><button className="btn btn-primary" disabled={busy === "create"}>{busy === "create" ? "Assigning…" : "Assign interview leader"}</button></div>
      </form> : <p className="muted">Your role can view committee status but cannot create the committee.</p>}
    </> : <>
      <div className="committee-summary-grid section-spaced">
        <div><span className="label">Packet</span><strong>Version {context.committee.packetVersion}</strong><small>{context.committee.packetStatus === "frozen" ? "Current frozen packet" : "Superseded — refresh required"}</small></div>
        <div><span className="label">Leader</span><strong>{leaderMember?.name || "Not assigned"}</strong><small>{leaderMember?.email || ""}</small></div>
        <div><span className="label">Roster</span><strong>{context.members.length} member{context.members.length === 1 ? "" : "s"}</strong><small>{context.committee.readyAt ? `Ready ${formatWhen(context.committee.readyAt)}` : "Not yet confirmed"}</small></div>
      </div>

      {context.validation && <div className="committee-requirements section-spaced">
        {context.validation.requirements.map((item) => <div className="packet-readiness-row" key={item.key}>
          <span aria-hidden="true">{item.complete ? "✓" : "○"}</span><strong>{item.label}</strong><span className="muted">{item.complete ? "Satisfied" : item.count !== undefined ? `${item.count} currently` : "Required"}</span>
        </div>)}
      </div>}

      {newerPacketAvailable && <div className="errors section-spaced-sm">
        A newer interview-ready packet v{context.latestReadyPacket?.version} exists. Refresh this committee before the interview so everyone reviews the same current record.
        {context.canManage && <div className="actions"><button className="btn btn-secondary" disabled={busy === "packet"} onClick={() => void refreshPacket()}>{busy === "packet" ? "Refreshing…" : "Move committee to current packet"}</button></div>}
      </div>}

      <div className="committee-members section-spaced">
        {context.members.map((member) => <div className="committee-member" key={member.memberId}>
          <div>
            <strong>{member.name}{member.isLeader ? " · Leader" : ""}</strong>
            <div className="muted supporting-meta">{member.email}</div>
            <div className="committee-tags">{qualifications(member).map((item) => <span className="pill" key={item}>{item}</span>)}</div>
            {member.qualificationNote && <div className="muted supporting-meta member-note">{member.qualificationNote}</div>}
          </div>
          <div className="committee-member-actions">
            <span className={`pill ${member.accessActive ? "" : "warn"}`}>{member.accessActive ? `Access through ${formatWhen(member.accessExpiresAt)}` : "No active link"}</span>
            {context.canManage && <div className="actions compact">
              {(member.isLeader || context.committee?.status === "ready") && <button className="btn btn-secondary" disabled={busy === `issue:${member.memberId}`} onClick={() => void issue(member.memberId)}>{member.isLeader ? "Reissue leader link" : "Issue packet link"}</button>}
              {member.accessActive && <button className="btn btn-ghost" disabled={busy === `revoke:${member.memberId}`} onClick={() => void revoke(member.memberId)}>Revoke access</button>}
            </div>}
          </div>
        </div>)}
      </div>

      <div className="actions">
        {context.canManage && context.committee.status === "draft" && context.validation?.valid && <button className="btn btn-primary" disabled={busy === "ready"} onClick={() => void markReady()}>{busy === "ready" ? "Confirming…" : "Confirm committee ready"}</button>}
        {context.canManage && context.committee.status === "draft" && leaderMember && <button className="btn btn-secondary" disabled={busy === `issue:${leaderMember.memberId}`} onClick={() => void issue(leaderMember.memberId)}>Reissue leader setup link</button>}
        {context.canManage && ["draft","ready"].includes(context.committee.status) && <button className="btn btn-ghost" disabled={busy === "cancel"} onClick={() => void cancel()}>Cancel committee</button>}
      </div>
    </>}
  </section>;
}
