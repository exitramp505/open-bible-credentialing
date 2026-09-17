import { FormEvent, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  addCommitteePortalMember,
  committeeAccessUrl,
  getCommitteePortalContext,
  getCommitteeTokenFromFragment,
  issueCommitteePortalAccess,
  markCommitteePortalReady,
  openCommitteePortalDocument,
  removeCommitteePortalMember,
  updateCommitteePortalMember,
  type CommitteeAccess,
  type CommitteeMember,
  type CommitteeMemberInput,
  type CommitteePortalContext
} from "../lib/interviewCommittees";
import type { PacketDocument } from "../lib/interviewPackets";
import InterviewWorkspacePortalSection from "./InterviewWorkspacePortalSection";

const EMPTY_MEMBER: CommitteeMemberInput = {
  name: "",
  email: "",
  phone: "",
  isRegionalBoardMember: false,
  isOpenBibleCredentialedMinister: true,
  isLocalOrApplicantChurch: false,
  additionalRoleLabel: "",
  qualificationNote: ""
};

function labelFor(key: string) {
  const text = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : key;
}

function scalar(value: unknown) {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value === null || value === undefined || value === "") return "—";
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.valueOf())) return date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  }
  return text;
}

function hasValue(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return false;
  if (Array.isArray(value)) return value.some(hasValue);
  if (typeof value === "object") return Object.values(value as Record<string, unknown>).some(hasValue);
  return true;
}

function RenderValue({ value }: { value: unknown }): ReactNode {
  if (Array.isArray(value)) {
    if (!value.length) return <span className="packet-empty">None recorded</span>;
    if (value.every((item) => typeof item !== "object" || item === null)) {
      return <ul className="packet-inline-list">{value.map((item, index) => <li key={index}>{scalar(item)}</li>)}</ul>;
    }
    return <div className="packet-nested-list">{value.map((item, index) => <div className="packet-nested-card" key={index}><RenderValue value={item} /></div>)}</div>;
  }
  if (value && typeof value === "object") {
    const rows = Object.entries(value as Record<string, unknown>).filter(([, item]) => hasValue(item));
    if (!rows.length) return <span className="packet-empty">None recorded</span>;
    return <dl className="packet-fields">{rows.map(([key, item]) => <div className="packet-field" key={key}><dt>{labelFor(key)}</dt><dd><RenderValue value={item} /></dd></div>)}</dl>;
  }
  return <>{scalar(value)}</>;
}

function qualifications(member: CommitteeMember) {
  const rows: string[] = [];
  if (member.isLeader) rows.push("Interview leader");
  if (member.isRegionalBoardMember) rows.push("Regional Board");
  if (member.isOpenBibleCredentialedMinister) rows.push("Open Bible credentialed minister");
  if (member.isLocalOrApplicantChurch) rows.push("Applicant church / local area");
  if (member.additionalRoleLabel) rows.push(member.additionalRoleLabel);
  return rows;
}

function MemberForm({ initial, busy, onSave, onCancel }: { initial?: CommitteeMember | null; busy: boolean; onSave: (value: CommitteeMemberInput) => void; onCancel?: () => void }) {
  const [value, setValue] = useState<CommitteeMemberInput>(() => initial ? {
    name: initial.name,
    email: initial.email,
    phone: initial.phone || "",
    isRegionalBoardMember: initial.isRegionalBoardMember,
    isOpenBibleCredentialedMinister: initial.isOpenBibleCredentialedMinister,
    isLocalOrApplicantChurch: initial.isLocalOrApplicantChurch,
    additionalRoleLabel: initial.additionalRoleLabel || "",
    qualificationNote: initial.qualificationNote || ""
  } : EMPTY_MEMBER);

  function submit(event: FormEvent) {
    event.preventDefault();
    onSave(value);
  }

  return <form onSubmit={submit} className="committee-member-form">
    <div className="row">
      <label>Name<input required value={value.name} onChange={(event) => setValue({ ...value, name: event.target.value })} /></label>
      <label>Email<input required type="email" value={value.email} onChange={(event) => setValue({ ...value, email: event.target.value })} /></label>
    </div>
    <div className="row">
      <label>Phone<input value={value.phone || ""} onChange={(event) => setValue({ ...value, phone: event.target.value })} /></label>
      <label>Additional role / relationship<input value={value.additionalRoleLabel || ""} onChange={(event) => setValue({ ...value, additionalRoleLabel: event.target.value })} placeholder="Pastor's spouse, ministry leader, etc." /></label>
    </div>
    <fieldset className="committee-qualifications">
      <legend>Committee qualifications</legend>
      <label><input type="checkbox" checked={value.isRegionalBoardMember} onChange={(event) => setValue({ ...value, isRegionalBoardMember: event.target.checked })} /> Regional Board member</label>
      <label><input type="checkbox" checked={value.isOpenBibleCredentialedMinister} onChange={(event) => setValue({ ...value, isOpenBibleCredentialedMinister: event.target.checked })} /> Open Bible credentialed minister</label>
      <label><input type="checkbox" checked={value.isLocalOrApplicantChurch} onChange={(event) => setValue({ ...value, isLocalOrApplicantChurch: event.target.checked })} /> From the applicant's church or local area</label>
    </fieldset>
    <label>Qualification note<textarea value={value.qualificationNote || ""} onChange={(event) => setValue({ ...value, qualificationNote: event.target.value })} placeholder="Optional context for credentialing staff." /></label>
    <div className="actions">
      <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : initial ? "Save member" : "Add committee member"}</button>
      {onCancel && <button className="btn btn-secondary" type="button" onClick={onCancel}>Cancel</button>}
    </div>
  </form>;
}

export default function InterviewCommitteePortal() {
  const token = useMemo(() => getCommitteeTokenFromFragment(), []);
  const [context, setContext] = useState<CommitteePortalContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<CommitteeMember | null>(null);
  const [access, setAccess] = useState<CommitteeAccess | null>(null);

  useEffect(() => {
    let current = true;
    if (!token) { setLoading(false); setError("This committee link is incomplete."); return; }
    void getCommitteePortalContext(token)
      .then((next) => { if (current) setContext(next); })
      .catch((err) => { if (current) setError(err instanceof Error ? err.message : "This committee link could not be opened."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [token]);

  async function add(value: CommitteeMemberInput) {
    setBusy("save"); setError(""); setNotice("");
    try { setContext(await addCommitteePortalMember(token, value)); setNotice("Committee member added."); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not add the committee member."); }
    finally { setBusy(""); }
  }

  async function update(value: CommitteeMemberInput) {
    if (!editing) return;
    setBusy("save"); setError(""); setNotice("");
    try { setContext(await updateCommitteePortalMember(token, editing.memberId, value)); setEditing(null); setNotice("Committee member updated. If the roster had been ready, participant links were revoked and the committee must be reconfirmed."); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not update the committee member."); }
    finally { setBusy(""); }
  }

  async function remove(member: CommitteeMember) {
    if (!window.confirm(`Remove ${member.name} from this interview committee?`)) return;
    setBusy(`remove:${member.memberId}`); setError(""); setNotice("");
    try { setContext(await removeCommitteePortalMember(token, member.memberId)); setNotice("Committee member removed. The roster must be reconfirmed before participant packet access resumes."); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not remove the committee member."); }
    finally { setBusy(""); }
  }

  async function markReady() {
    setBusy("ready"); setError(""); setNotice("");
    try { setContext(await markCommitteePortalReady(token)); setNotice("Committee roster confirmed. You can now issue private packet links to participants."); }
    catch (err) { setError(err instanceof Error ? err.message : "Committee requirements are not yet satisfied."); }
    finally { setBusy(""); }
  }

  async function issue(member: CommitteeMember) {
    setBusy(`issue:${member.memberId}`); setError(""); setNotice(""); setAccess(null);
    try {
      const next = await issueCommitteePortalAccess(token, member.memberId);
      setAccess(next);
      setNotice(`A private packet link was created for ${member.name}.`);
      setContext(await getCommitteePortalContext(token));
    } catch (err) { setError(err instanceof Error ? err.message : "Could not issue participant access."); }
    finally { setBusy(""); }
  }

  async function copyAccess() {
    if (!access) return;
    try { await navigator.clipboard.writeText(committeeAccessUrl(access.token)); setNotice("Private packet link copied to the clipboard."); }
    catch { setNotice("Copy the private link shown below."); }
  }

  async function openDocument(document: PacketDocument) {
    setError("");
    try { await openCommitteePortalDocument(token, document.storagePath); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not open this document."); }
  }

  if (loading) return <div className="wrap"><p className="muted">Opening confidential interview committee workspace…</p></div>;
  if (!context) return <div className="wrap committee-public"><p className="label">Credential interview</p><h1>Committee access</h1><div className="errors">{error || "This committee link is unavailable."}</div><p className="muted">Ask the interview leader or credentialing staff for a new private link if this one has expired or been revoked.</p></div>;

  const isLeader = context.member.isLeader;
  const packet = context.packet;
  const applicant = packet?.snapshot.applicant || {};

  return <main className="wrap wide committee-public">
    <header className="committee-public-head">
      <div>
        <p className="label">Open Bible Credentialing · Confidential</p>
        <h1>{isLeader ? "Interview Committee Setup" : "Credential Interview Packet"}</h1>
        <p className="lede">{isLeader ? `You are the interview leader. Build and confirm the committee before the interview.` : `You have been granted temporary read-only access to this applicant's interview packet.`}</p>
      </div>
      <span className={`pill ${context.committee.status === "ready" ? "" : "warn"}`}>{context.committee.status.replace("_", " ")}</span>
    </header>

    {error && <div className="errors" style={{ marginTop: 14 }}>{error}</div>}
    {notice && <div className="ok" style={{ marginTop: 14 }}>{notice}</div>}
    <p className="muted" style={{ fontSize: 12 }}>This private link expires {new Date(context.expiresAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}. Do not forward it.</p>

    {access && <section className="card committee-access-box" style={{ marginTop: 18 }}>
      <strong>Private participant packet link</strong>
      <p className="muted">Expires {new Date(access.expiresAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}. Creating another link for this participant revokes this one.</p>
      <input readOnly value={committeeAccessUrl(access.token)} onFocus={(event) => event.currentTarget.select()} />
      <div className="actions"><button className="btn btn-secondary" onClick={() => void copyAccess()}>Copy private link</button></div>
    </section>}

    {isLeader && <section className="card" style={{ marginTop: 18 }}>
      <div className="packet-builder-head"><div><p className="label">Committee requirements</p><h2 style={{ marginTop: 4 }}>Roster validation</h2></div><span className={`pill ${context.validation.valid ? "" : "warn"}`}>{context.validation.valid ? "Requirements satisfied" : "Setup incomplete"}</span></div>
      <div className="committee-requirements" style={{ marginTop: 14 }}>
        {context.validation.requirements.map((item) => <div className="packet-readiness-row" key={item.key}><span>{item.complete ? "✓" : "○"}</span><strong>{item.label}</strong><span className="muted">{item.complete ? "Satisfied" : item.count !== undefined ? `${item.count} currently` : "Required"}</span></div>)}
      </div>
      {context.validation.reasons.length > 0 && <div className="packet-note" style={{ marginTop: 12 }}><strong>Still needed</strong><ul>{context.validation.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></div>}
    </section>}

    <section className="card" style={{ marginTop: 18 }}>
      <p className="label">Interview committee</p>
      <div className="committee-members" style={{ marginTop: 12 }}>
        {context.members.map((member) => <div className="committee-member" key={member.memberId}>
          <div><strong>{member.name}{member.isLeader ? " · Leader" : ""}</strong><div className="muted" style={{ fontSize: 12 }}>{member.email}</div><div className="committee-tags">{qualifications(member).map((item) => <span className="pill" key={item}>{item}</span>)}</div>{member.qualificationNote && <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>{member.qualificationNote}</div>}</div>
          {isLeader && !member.isLeader && <div className="committee-member-actions">
            {context.committee.status === "ready" && <button className="btn btn-secondary" disabled={busy === `issue:${member.memberId}`} onClick={() => void issue(member)}>{member.accessActive ? "Reissue packet link" : "Create packet link"}</button>}
            {["draft","ready"].includes(context.committee.status) && <><button className="btn btn-ghost" onClick={() => setEditing(member)}>Edit</button><button className="btn btn-ghost" disabled={busy === `remove:${member.memberId}`} onClick={() => void remove(member)}>Remove</button></>}
          </div>}
        </div>)}
      </div>
    </section>

    {isLeader && ["draft","ready"].includes(context.committee.status) && <section className="card" style={{ marginTop: 18 }}>
      <p className="label">{editing ? "Edit member" : "Add member"}</p>
      <h2 style={{ marginTop: 4 }}>{editing ? editing.name : "Add an interviewer"}</h2>
      {editing ? <MemberForm key={editing.memberId} initial={editing} busy={busy === "save"} onSave={(value) => void update(value)} onCancel={() => setEditing(null)} /> : <MemberForm busy={busy === "save"} onSave={(value) => void add(value)} />}
      {context.committee.status === "ready" && <p className="muted">Changing the roster reopens committee setup and automatically revokes participant packet links.</p>}
      {context.committee.status === "draft" && context.validation.valid && <div className="actions"><button className="btn btn-primary" disabled={busy === "ready"} onClick={() => void markReady()}>{busy === "ready" ? "Confirming…" : "Confirm committee ready"}</button></div>}
    </section>}

    <InterviewWorkspacePortalSection
      token={token}
      workspace={context.workspace}
      members={context.members}
      currentMemberId={context.member.memberId}
      isLeader={isLeader}
      onWorkspace={(workspace) => setContext((current) => current ? { ...current, workspace } : current)}
    />

    {packet ? <article className="packet-sheet committee-packet" style={{ marginTop: 22 }}>
      <header className="packet-cover">
        <img src="/brand/obe-east-wordmark.webp" alt="Open Bible East" />
        <p className="packet-confidential">CONFIDENTIAL · READ ONLY · INTERVIEW COMMITTEE</p>
        <h1>Credential Applicant Interview Packet</h1>
        <h2>{String(applicant.name || "Applicant")}</h2>
        <div className="packet-cover-meta"><span>Packet version <strong>{packet.version}</strong></span><span>Status <strong>{packet.ready ? "Interview-ready" : "Review copy"}</strong></span></div>
        <div className="packet-actions actions"><button className="btn btn-primary" onClick={() => window.print()}>Print / Save as PDF</button></div>
      </header>
      <section className="packet-section"><h2>Applicant profile</h2><RenderValue value={packet.snapshot.applicant} /></section>
      <section className="packet-section"><h2>Getting Acquainted</h2><RenderValue value={packet.snapshot.gettingAcquainted} /></section>
      <section className="packet-section"><h2>Application for Ministerial Credentials</h2><RenderValue value={packet.snapshot.credentialApplication} /></section>
      <section className="packet-section"><h2>Supporting documents</h2>{packet.snapshot.documents.length ? <div className="packet-documents">{packet.snapshot.documents.map((document) => <div className="packet-document" key={document.storagePath}><div><strong>{labelFor(document.kind)}</strong><div className="muted">{document.filename}</div></div><button className="btn btn-secondary packet-doc-button" onClick={() => void openDocument(document)}>Open secure source</button></div>)}</div> : <p className="packet-empty">No packet-eligible documents were captured.</p>}</section>
      <section className="packet-section"><h2>References</h2><RenderValue value={packet.snapshot.references} /></section>
      <section className="packet-section"><h2>Doctrinal assessment</h2><RenderValue value={packet.snapshot.doctrine} /></section>
      <section className="packet-section"><h2>Background check review</h2><RenderValue value={packet.snapshot.backgroundCheck} /></section>
      <section className="packet-section"><h2>Divorce & Remarriage review</h2><RenderValue value={packet.snapshot.divorceRemarriage} /></section>
      <section className="packet-section"><h2>Secular Income Tithe Waiver</h2><RenderValue value={packet.snapshot.sitWaiver} /></section>
      <section className="packet-section"><h2>Interview preparation</h2><p>{packet.snapshot.interviewPreparation.instructions}</p><ul>{(packet.snapshot.interviewPreparation.focusAreas || []).map((item) => <li key={item}>{item}</li>)}</ul><div className="packet-notes-area"><strong>Committee notes / questions</strong>{Array.from({ length: 8 }).map((_, index) => <div className="packet-note-line" key={index} />)}</div></section>
    </article> : <section className="card" style={{ marginTop: 18 }}><p className="muted">The packet becomes available to participants after the interview leader confirms a compliant committee roster. Leaders may review it during setup.</p></section>}
  </main>;
}
