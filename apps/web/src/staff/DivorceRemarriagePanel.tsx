import { useEffect, useMemo, useRef, useState } from "react";
import type { SessionUser } from "../lib/session";
import type { LocalApplication } from "../lib/store";
import { getApplicationDraft } from "../lib/applicationDrafts";
import { listAccounts } from "../lib/accounts";
import {
  addDRMarriage,
  assignDRInterviewer,
  autosaveDRInterview,
  completeDRInterview,
  drStatusLabel,
  ensureDivorceRemarriageCases,
  recordDRBoardAction,
  recordDRReview,
  removeDRMarriage,
  requestDRClarification,
  type DRCase,
  type DRMarriage
} from "../lib/divorceRemarriage";

function numberOrNull(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function caseName(item: DRCase) {
  return item.subjectType === "applicant" ? "Applicant" : `Spouse${item.subjectName ? ` — ${item.subjectName}` : ""}`;
}

function CaseWorkspace({ item, session, onChanged }: { item: DRCase; session: SessionUser; onChanged: () => void }) {
  const canOversee = session.role === "red" || session.role === "credentialing_manager" || session.role === "national_administrator" || session.role === "regional_administrator";
  const isAssigned = item.assignedInterviewerEmail === session.email;
  const canInterview = canOversee || isAssigned;
  const accounts = useMemo(
    () => listAccounts().filter((account) => session.role === "national_administrator" || account.regionCode === session.regionCode),
    [session.regionCode, session.role]
  );
  const redAccount = accounts.find((account) => account.role === "red");
  const [interviewer, setInterviewer] = useState(item.assignedInterviewerEmail || "");
  const [scheduledAt, setScheduledAt] = useState(item.interviewScheduledAt?.slice(0, 16) || "");
  const [payload, setPayload] = useState(item.interviewPayload);
  const [marriages, setMarriages] = useState<DRMarriage[]>(item.marriages);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const initialized = useRef(false);
  const [clarification, setClarification] = useState("");
  const [review, setReview] = useState({
    recommendation: "",
    determinationCode: "",
    determinationLabel: "",
    policyVersion: "",
    notes: ""
  });
  const [vote, setVote] = useState({
    meetingDate: new Date().toISOString().slice(0, 10),
    eligibleVoters: "",
    membersPresent: "",
    yesVotes: "",
    noVotes: "",
    abstentions: "",
    result: "approved" as "approved" | "not_approved" | "tabled",
    notes: ""
  });
  const [error, setError] = useState("");

  useEffect(() => {
    if (!canInterview || ["awaiting_assignment", "awaiting_red_review", "board_ready", "resolved_approved", "resolved_not_approved", "cancelled"].includes(item.status)) return;
    if (!initialized.current) {
      initialized.current = true;
      return;
    }
    setSaveState("saving");
    const timer = window.setTimeout(() => {
      try {
        autosaveDRInterview(item.id, session.email, {
          interviewPayload: payload,
          marriages,
          interviewScheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null
        });
        setSaveState("saved");
        onChanged();
      } catch {
        setSaveState("error");
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [payload, marriages, scheduledAt, canInterview, item.id, item.status, onChanged, session.email]);

  function assign() {
    setError("");
    try {
      assignDRInterviewer(item.id, interviewer, session.email, redAccount?.email || (session.role === "red" ? session.email : null));
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign interviewer.");
    }
  }

  function changeMarriage(id: string, key: keyof DRMarriage, value: string) {
    setMarriages((current) => current.map((row) => (row.id === id ? { ...row, [key]: value } : row)));
  }

  function addMarriage() {
    try {
      const next = addDRMarriage(item.id, session.email);
      setMarriages(next.marriages);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add marriage.");
    }
  }

  function removeMarriage(id: string) {
    if (!window.confirm("Remove this previous-marriage record?")) return;
    try {
      const next = removeDRMarriage(item.id, id, session.email);
      setMarriages(next.marriages);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove marriage.");
    }
  }

  function finishInterview() {
    try {
      autosaveDRInterview(item.id, session.email, {
        interviewPayload: payload,
        marriages,
        interviewScheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null
      });
      completeDRInterview(item.id, session.email);
      setError("");
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete interview.");
    }
  }

  function requestClarification() {
    try {
      requestDRClarification(item.id, clarification, session.email);
      setClarification("");
      setError("");
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request clarification.");
    }
  }

  function markBoardReady() {
    try {
      if (!review.recommendation.trim()) throw new Error("Record the RED recommendation first.");
      recordDRReview(item.id, session.email, review);
      setError("");
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record RED review.");
    }
  }

  function recordVote() {
    try {
      recordDRBoardAction(item.id, session.email, {
        meetingDate: vote.meetingDate,
        eligibleVoters: numberOrNull(vote.eligibleVoters),
        membersPresent: numberOrNull(vote.membersPresent),
        yesVotes: numberOrNull(vote.yesVotes),
        noVotes: numberOrNull(vote.noVotes),
        abstentions: numberOrNull(vote.abstentions),
        result: vote.result,
        notes: vote.notes
      });
      setError("");
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record board action.");
    }
  }

  const editableInterview = canInterview && ["interview_assigned", "interview_in_progress", "clarification_requested"].includes(item.status);

  return (
    <div className="file-block" style={{ padding: 18, border: "1px solid var(--line, #ddd)", borderRadius: 10, marginBottom: 18 }}>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div>
          <p className="label">{caseName(item)}</p>
          <h3 style={{ marginTop: 4 }}>{drStatusLabel(item.status)}</h3>
        </div>
        <span className={item.status === "resolved_approved" ? "ok" : "muted"}>{drStatusLabel(item.status)}</span>
      </div>

      {error && <div className="errors">{error}</div>}

      {canOversee && !["resolved_approved", "resolved_not_approved", "cancelled"].includes(item.status) && (
        <div style={{ marginTop: 16 }}>
          <label>Interview assignment</label>
          <div className="row" style={{ alignItems: "end" }}>
            <select value={interviewer} onChange={(event) => setInterviewer(event.target.value)}>
              <option value="">Choose interviewer…</option>
              {accounts.map((account) => (
                <option value={account.email} key={account.id}>{account.name} — {account.email}</option>
              ))}
            </select>
            <button type="button" className="btn btn-secondary" onClick={assign}>
              {item.assignedInterviewerEmail ? "Reassign" : "Assign interviewer"}
            </button>
          </div>
          {item.assignedInterviewerEmail && <p className="muted">Assigned to {item.assignedInterviewerEmail}. RED oversight remains with the region.</p>}
        </div>
      )}

      {editableInterview && (
        <div style={{ marginTop: 20 }}>
          <div className="row" style={{ alignItems: "center" }}>
            <h3>Interview record</h3>
            <span className="muted" aria-live="polite">
              {saveState === "saving" ? "Saving…" : saveState === "error" ? "Unable to save — retrying when edited" : "Autosave on"}
            </span>
          </div>
          <label>Interview date/time</label>
          <input type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} />
          <label>Present spouse</label>
          <input value={payload.currentSpouseName} onChange={(event) => setPayload({ ...payload, currentSpouseName: event.target.value })} />
          <label>Date of present marriage</label>
          <input type="date" value={payload.presentMarriageDate} onChange={(event) => setPayload({ ...payload, presentMarriageDate: event.target.value })} />
          <label>Living with present spouse?</label>
          <select value={payload.livingWithPresentSpouse} onChange={(event) => setPayload({ ...payload, livingWithPresentSpouse: event.target.value })}>
            <option value="">Select…</option><option value="yes">Yes</option><option value="no">No</option>
          </select>

          {marriages.map((marriage, index) => (
            <div className="card" style={{ marginTop: 18 }} key={marriage.id}>
              <div className="row"><h3>Previous marriage {index + 1}</h3>{marriages.length > 1 && <button type="button" className="link" onClick={() => removeMarriage(marriage.id)}>Remove</button>}</div>
              <label>Former spouse</label><input value={marriage.formerSpouseName} onChange={(e) => changeMarriage(marriage.id, "formerSpouseName", e.target.value)} />
              <div className="row"><div><label>Date married</label><input type="date" value={marriage.marriedAt} onChange={(e) => changeMarriage(marriage.id, "marriedAt", e.target.value)} /></div><div><label>Date ended</label><input type="date" value={marriage.endedAt} onChange={(e) => changeMarriage(marriage.id, "endedAt", e.target.value)} /></div></div>
              <label>How the marriage ended</label><input value={marriage.endedBy} onChange={(e) => changeMarriage(marriage.id, "endedBy", e.target.value)} />
              <label>Counseling / reconciliation efforts</label><textarea value={marriage.counselingSought} onChange={(e) => changeMarriage(marriage.id, "counselingSought", e.target.value)} />
              <label>Circumstances</label><textarea value={marriage.circumstances} onChange={(e) => changeMarriage(marriage.id, "circumstances", e.target.value)} />
              <label>Policy / scriptural basis</label><input value={marriage.basisLabel} placeholder="Configurable pending policy clarification" onChange={(e) => changeMarriage(marriage.id, "basisLabel", e.target.value)} />
              <label>Why this basis applies</label><textarea value={marriage.basisExplanation} onChange={(e) => changeMarriage(marriage.id, "basisExplanation", e.target.value)} />
            </div>
          ))}
          <button type="button" className="btn btn-secondary" onClick={addMarriage}>Add previous marriage</button>

          <label style={{ marginTop: 18 }}>Interviewer summary</label><textarea value={payload.summary} onChange={(e) => setPayload({ ...payload, summary: e.target.value })} />
          <label>Unresolved questions</label><textarea value={payload.unresolvedQuestions} onChange={(e) => setPayload({ ...payload, unresolvedQuestions: e.target.value })} />
          <label>Documents still needed</label><textarea value={payload.documentsNeeded} onChange={(e) => setPayload({ ...payload, documentsNeeded: e.target.value })} />
          <label>Recommendation to RED</label><textarea value={payload.recommendationToRed} onChange={(e) => setPayload({ ...payload, recommendationToRed: e.target.value })} />
          <button type="button" className="btn btn-primary" onClick={finishInterview}>Complete interview and send to RED</button>
        </div>
      )}

      {item.status === "awaiting_red_review" && canOversee && (
        <div style={{ marginTop: 20 }}>
          <h3>RED review</h3>
          <label>RED recommendation</label><textarea value={review.recommendation} onChange={(e) => setReview({ ...review, recommendation: e.target.value })} />
          <label>Policy / determination label</label><input value={review.determinationLabel} placeholder="Configurable pending policy clarification" onChange={(e) => setReview({ ...review, determinationLabel: e.target.value })} />
          <label>Internal RED notes</label><textarea value={review.notes} onChange={(e) => setReview({ ...review, notes: e.target.value })} />
          <div className="actions"><button type="button" className="btn btn-primary" onClick={markBoardReady}>Mark board ready</button></div>
          <label>Or request clarification</label><textarea value={clarification} onChange={(e) => setClarification(e.target.value)} />
          <button type="button" className="btn btn-secondary" onClick={requestClarification}>Return to interviewer</button>
        </div>
      )}

      {item.status === "board_ready" && canOversee && (
        <div style={{ marginTop: 20 }}>
          <h3>Regional board — Divorce & Remarriage action</h3>
          <p className="muted">Record this action separately. After an approval, the credential vote becomes available.</p>
          <label>Meeting date</label><input type="date" value={vote.meetingDate} onChange={(e) => setVote({ ...vote, meetingDate: e.target.value })} />
          <div className="row">
            <div><label>Eligible voters</label><input type="number" min="0" value={vote.eligibleVoters} onChange={(e) => setVote({ ...vote, eligibleVoters: e.target.value })} /></div>
            <div><label>Members present</label><input type="number" min="0" value={vote.membersPresent} onChange={(e) => setVote({ ...vote, membersPresent: e.target.value })} /></div>
          </div>
          <div className="row">
            <div><label>Yes</label><input type="number" min="0" value={vote.yesVotes} onChange={(e) => setVote({ ...vote, yesVotes: e.target.value })} /></div>
            <div><label>No</label><input type="number" min="0" value={vote.noVotes} onChange={(e) => setVote({ ...vote, noVotes: e.target.value })} /></div>
            <div><label>Abstain</label><input type="number" min="0" value={vote.abstentions} onChange={(e) => setVote({ ...vote, abstentions: e.target.value })} /></div>
          </div>
          <label>Result</label><select value={vote.result} onChange={(e) => setVote({ ...vote, result: e.target.value as typeof vote.result })}><option value="approved">Approved</option><option value="not_approved">Not approved</option><option value="tabled">Tabled</option></select>
          <label>Board note / minute reference</label><textarea value={vote.notes} onChange={(e) => setVote({ ...vote, notes: e.target.value })} />
          <button type="button" className="btn btn-primary" onClick={recordVote}>Record D&R board action</button>
        </div>
      )}

      {item.boardActions.length > 0 && (
        <div style={{ marginTop: 18 }}><p className="label">Board action history</p>{item.boardActions.map((action) => <p className="muted" key={action.id}>{action.meetingDate}: {action.result.replaceAll("_", " ")} — Yes {action.yesVotes ?? "—"}, No {action.noVotes ?? "—"}</p>)}</div>
      )}
    </div>
  );
}

export default function DivorceRemarriagePanel({ row, session }: { row: LocalApplication; session: SessionUser }) {
  const draft = getApplicationDraft(row.id);
  const [cases, setCases] = useState(() => ensureDivorceRemarriageCases(row, draft?.answers, session.email));

  function refresh() {
    setCases(ensureDivorceRemarriageCases(row, getApplicationDraft(row.id)?.answers, session.email).map((item) => ({ ...item, marriages: [...item.marriages], reviews: [...item.reviews], boardActions: [...item.boardActions] })));
  }

  useEffect(() => {
    const handler = () => refresh();
    window.addEventListener("obe-store-changed", handler);
    return () => window.removeEventListener("obe-store-changed", handler);
  });

  if (cases.length === 0) return null;

  return (
    <section className="card">
      <p className="label">Divorce & Remarriage dependency</p>
      <h2>Divorce & Remarriage</h2>
      <p className="muted">This review runs in parallel with credentialing. Interview and RED review happen early; the regional D&R action is recorded separately immediately before the credential vote.</p>
      {cases.map((item) => <CaseWorkspace key={`${item.id}-${item.updatedAt}`} item={item} session={session} onChanged={refresh} />)}
    </section>
  );
}
