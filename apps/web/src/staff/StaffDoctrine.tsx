import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import {
  createOralDoctrineAttempt,
  finalizeDoctrineGrading,
  getStaffDoctrineAttempt,
  getStaffDoctrineQueue,
  resolveDoctrineRedReview,
  saveDoctrineEssayReview,
  saveOralDoctrineResponse,
  submitOralDoctrineAttempt,
  type DoctrineResponse,
  type StaffDoctrineAttempt,
  type StaffDoctrineQueueRow,
  type StaffDoctrineQuestion
} from "../lib/doctrine";
import {downloadDoctrineGradingPacket} from "../lib/doctrineGradingPacket";
import { getLiveAuthSession } from "../lib/liveApplicant";
import { getLiveStaffContext, type LiveStaffContext } from "../lib/references";

type ReviewDraft = { score: number | null; graderNote: string; doctrinalConcern: boolean; concernNote: string };
type OralAnswerMap = Record<string, DoctrineResponse>;

function emptyAnswer(): DoctrineResponse {
  return { selectedOptionKeys: [], essayOptionKey: null, essayText: "", savedAt: null };
}

function prettyStatus(status: string) {
  const labels: Record<string, string> = {
    not_started: "Not started",
    in_progress: "In progress",
    awaiting_grading: "Awaiting essay grading",
    grading_in_progress: "Grading in progress",
    referred_to_red: "RED review required",
    retake_authorized: "Retake authorized",
    completed: "Complete",
    cancelled: "Cancelled"
  };
  return labels[status] || status.replaceAll("_", " ");
}

function resultText(code: string) {
  const labels: Record<string, string> = {
    pending: "Pending",
    met_requirement: "Requirement met",
    red_review_required: "RED review required",
    manual_threshold_review: "Manual threshold review",
    clarification_required: "Clarification required",
    resolved_after_red: "Resolved after RED review",
    retake_authorized: "Retake authorized",
    doctrinal_alignment_not_resolved: "Alignment not resolved",
    cancelled: "Cancelled"
  };
  return labels[code] || code.replaceAll("_", " ");
}

function selectedText(question: StaffDoctrineQuestion) {
  const selected = new Set(question.response?.selectedOptionKeys || []);
  return question.options.filter((option) => selected.has(option.key));
}

export default function StaffDoctrine() {
  const [staff, setStaff] = useState<LiveStaffContext | null>(null);
  const [rows, setRows] = useState<StaffDoctrineQueueRow[]>([]);
  const [selected, setSelected] = useState<StaffDoctrineQueueRow | null>(null);
  const [detail, setDetail] = useState<StaffDoctrineAttempt | null>(null);
  const [reviews, setReviews] = useState<Record<string, ReviewDraft>>({});
  const [oralAnswers, setOralAnswers] = useState<OralAnswerMap>({});
  const [signedIn, setSignedIn] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [redOutcome, setRedOutcome] = useState<"cleared" | "retake_authorized" | "clarification_required" | "not_aligned">("cleared");
  const [redNotes, setRedNotes] = useState("");

  const canResolveRed = useMemo(() => Boolean(staff?.roles.some((item) => ["national_administrator", "credentialing_manager", "regional_administrator", "red"].includes(item.role))), [staff]);

  async function refreshQueue() {
    const next = await getStaffDoctrineQueue();
    setRows(next);
    if (selected) {
      const replacement = next.find((row) => row.applicationId === selected.applicationId) || null;
      setSelected(replacement);
    }
  }

  function hydrateDetail(next: StaffDoctrineAttempt | null) {
    setDetail(next);
    if (!next) { setReviews({}); setOralAnswers({}); return; }
    const nextReviews: Record<string, ReviewDraft> = {};
    const nextAnswers: OralAnswerMap = {};
    for (const question of next.questions) {
      nextAnswers[question.id] = question.response || emptyAnswer();
      if (question.questionType === "essay") {
        nextReviews[question.id] = {
          score: question.review?.score ?? null,
          graderNote: question.review?.graderNote || "",
          doctrinalConcern: question.review?.doctrinalConcern || false,
          concernNote: question.review?.concernNote || ""
        };
      }
    }
    setReviews(nextReviews);
    setOralAnswers(nextAnswers);
  }

  async function loadDetail(attemptId: string) {
    const next = await getStaffDoctrineAttempt(attemptId);
    hydrateDetail(next);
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
        setStaff(staffContext);
        if (staffContext) setRows(await getStaffDoctrineQueue());
      } catch (err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load the doctrine workspace.");
      } finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, []);

  async function choose(row: StaffDoctrineQueueRow) {
    setSelected(row); setError(""); setNotice("");
    if (!row.attemptId) { hydrateDetail(null); return; }
    try { await loadDetail(row.attemptId); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load this doctrine attempt."); }
  }

  async function createOral(applicationId: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const created = await createOralDoctrineAttempt(applicationId);
      await refreshQueue();
      await loadDetail(created.attemptId);
      const refreshed = (await getStaffDoctrineQueue()).find((row) => row.applicationId === applicationId) || null;
      setRows(await getStaffDoctrineQueue());
      setSelected(refreshed);
      setNotice("Oral / accommodated doctrine attempt opened. Record the applicant’s answers below.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not open an oral attempt."); }
    finally { setBusy(false); }
  }

  async function saveOral(question: StaffDoctrineQuestion, answer: DoctrineResponse) {
    if (!detail) return;
    setOralAnswers((current) => ({ ...current, [question.id]: answer }));
    try {
      await saveOralDoctrineResponse(detail.attemptId, question.id, answer.selectedOptionKeys, answer.essayOptionKey, answer.essayText || null);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save the oral assessment response."); }
  }

  const oralComplete = useMemo(() => {
    if (!detail || detail.mode !== "oral" || detail.status !== "in_progress") return false;
    return detail.questions.every((question) => {
      const answer = oralAnswers[question.id] || emptyAnswer();
      return question.questionType === "objective"
        ? answer.selectedOptionKeys.length === (question.expectedSelectionCount || 0)
        : Boolean(answer.essayOptionKey && answer.essayText.trim());
    });
  }, [detail, oralAnswers]);

  async function submitOral() {
    if (!detail) return;
    setBusy(true); setError("");
    try {
      await submitOralDoctrineAttempt(detail.attemptId);
      await loadDetail(detail.attemptId);
      await refreshQueue();
      setNotice("Oral doctrine assessment submitted. Objective answers were scored and the essays are ready for grading.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not submit the oral assessment."); }
    finally { setBusy(false); }
  }

  async function saveReview(questionId: string) {
    if (!detail) return;
    const draft = reviews[questionId];
    if (!draft?.score) { setError("Choose a 1–7 essay score before saving."); return; }
    if (draft.doctrinalConcern && !draft.concernNote.trim()) { setError("Describe the doctrinal concern before saving this review."); return; }
    setBusy(true); setError("");
    try {
      await saveDoctrineEssayReview(detail.attemptId, questionId, draft.score, draft.graderNote, draft.doctrinalConcern, draft.concernNote);
      await loadDetail(detail.attemptId);
      await refreshQueue();
      setNotice("Essay review saved.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save the essay review."); }
    finally { setBusy(false); }
  }

  const essayQuestions = detail?.questions.filter((question) => question.questionType === "essay") || [];
  const locallyGradedCount = essayQuestions.filter((question) => Boolean(reviews[question.id]?.score)).length;

  async function finalizeGrading() {
    if (!detail) return;
    if (locallyGradedCount !== essayQuestions.length) { setError("Grade and save all eight essays before finalizing the assessment."); return; }
    setBusy(true); setError("");
    try {
      const result = await finalizeDoctrineGrading(detail.attemptId);
      await loadDetail(detail.attemptId);
      await refreshQueue();
      setNotice(result.status === "completed" ? "Doctrine grading finalized. The requirement is complete." : "Doctrine grading finalized and referred to the RED for review.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not finalize doctrine grading."); }
    finally { setBusy(false); }
  }

  async function resolveRed() {
    if (!detail) return;
    if ((redOutcome === "retake_authorized" || redOutcome === "not_aligned") && !redNotes.trim()) { setError("Add a RED note explaining this decision."); return; }
    setBusy(true); setError("");
    try {
      await resolveDoctrineRedReview(detail.attemptId, redOutcome, redNotes);
      await loadDetail(detail.attemptId);
      await refreshQueue();
      setNotice("RED doctrine decision recorded.");
      setRedNotes("");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not record the RED decision."); }
    finally { setBusy(false); }
  }

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) return <div className="wrap"><p className="muted">Loading doctrine workspace…</p></div>;
  if (!staff) return <div className="wrap"><h1>Doctrine</h1><div className="errors">This account does not have a live credentialing staff role.</div></div>;

  const waiting = rows.filter((row) => row.status === "awaiting_grading" || row.status === "grading_in_progress").length;
  const redReview = rows.filter((row) => row.status === "referred_to_red").length;
  const testing = rows.filter((row) => row.status === "in_progress").length;

  return (
    <div className="wrap wide">
      <p className="eyebrow">Regional credentialing · Doctrine</p>
      <h1>Doctrine Assessment</h1>
      <p className="lede">Administer written or accommodated oral assessments, grade all eight essays, and route flagged results to the Regional Executive Director without leaving the credentialing platform.</p>
      {error && <div className="errors" style={{ marginBottom: 18 }}>{error}</div>}
      {notice && <div className="ok" style={{ marginBottom: 18 }}>{notice}</div>}

      <div className="grid-3">
        <div className="card"><p className="label">Testing now</p><div className="stat">{testing}</div></div>
        <div className="card"><p className="label">Essay grading</p><div className="stat">{waiting}</div></div>
        <div className="card"><p className="label">RED review</p><div className="stat">{redReview}</div></div>
      </div>

      <div className="row" style={{ alignItems: "flex-start", gap: 18 }}>
        <section className="card" style={{ flex: "0 0 390px" }}>
          <div className="req-row"><p className="label">Doctrine queue</p><button className="link" type="button" onClick={() => void refreshQueue()}>Refresh</button></div>
          {rows.length === 0 ? <p className="muted">No applicants have doctrine open yet.</p> : rows.map((row) => <button key={row.applicationId} className="link" type="button" onClick={() => void choose(row)} style={{ display: "block", width: "100%", textAlign: "left", padding: "13px 0", borderBottom: "1px solid var(--obe-line)" }}>
            <strong>{row.applicantName}</strong><br />
            <span>{row.credentialType}</span><br />
            <span className={row.status === "referred_to_red" ? "errors" : "muted"}>{prettyStatus(row.status)}{row.attemptNumber ? ` · Attempt ${row.attemptNumber}` : ""}{row.mode === "oral" ? " · Oral" : ""}</span>
          </button>)}
        </section>

        <div style={{ flex: 1, minWidth: 0 }}>
          {!selected ? <section className="card"><h2>Select an applicant</h2><p className="muted">Choose an applicant to administer or review the doctrine assessment.</p></section> : !selected.attemptId ? <section className="card"><p className="eyebrow">Doctrine assessment</p><h2>{selected.applicantName}</h2><p className="muted">The applicant’s references are underway, so Doctrine is open. They may begin the written three-hour assessment from their portal.</p><div className="actions"><button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void createOral(selected.applicationId)}>Create accommodated / oral attempt</button></div></section> : !detail ? <section className="card"><p className="muted">Loading attempt…</p></section> : <>
            <section className="card" style={{ marginBottom: 18 }}>
              <p className="eyebrow">Doctrine · Attempt {detail.attemptNumber}</p>
              <h2>{detail.applicantName}</h2>
              <div className="req-row"><span>{detail.credentialType} · {detail.mode === "oral" ? "Oral / accommodated" : "Written"}</span><strong>{prettyStatus(detail.status)}</strong></div>
              <div className="req-row"><span>Result</span><strong>{resultText(detail.resultCode)}</strong></div>
              {detail.finalPercentage !== null && <div className="req-row"><span>Final score</span><strong>{detail.finalScore} / 123 · {detail.finalPercentage}%</strong></div>}
              {detail.thresholdPolicyLabel && <p className="muted">Policy snapshot: {detail.thresholdPolicyLabel}</p>}
              {detail.submittedAt && <p className="muted">Submitted {new Date(detail.submittedAt).toLocaleString()}</p>}
               {detail.submittedAt && detail.status !== "in_progress" && <div className="actions">
                 <button type="button" className="btn btn-secondary" onClick={()=>downloadDoctrineGradingPacket(detail)}>Download essay grading packet (.rtf)</button>
                 <span className="muted">Includes all eight essays, selected prompts, rubrics, scoring instructions, and reviewer notes space. Opens in Word or Pages.</span>
               </div>}
            </section>

            {detail.status === "retake_authorized" && <section className="card" style={{ marginBottom: 18 }}><h2>Retake is authorized</h2><p className="muted">The applicant may start the written retake from their portal, or staff may administer it orally as an accommodation.</p><div className="actions"><button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void createOral(detail.applicationId)}>Create oral retake</button></div></section>}

            {detail.status === "in_progress" && detail.mode === "written" && <section className="card"><h2>Written assessment in progress</h2><p className="muted">The applicant is actively taking the assessment. Answers remain editable until submission or the server-enforced expiration time.</p>{detail.expiresAt && <p><strong>Expires:</strong> {new Date(detail.expiresAt).toLocaleString()}</p>}</section>}

            {detail.status === "in_progress" && detail.mode === "oral" && <section>
              <div className="card" style={{ marginBottom: 18 }}><h2>Record oral assessment</h2><p className="muted">Read each question to the applicant and record the answer given. The final record is marked as an oral/accommodated administration.</p></div>
              {detail.questions.map((question) => {
                const answer = oralAnswers[question.id] || emptyAnswer();
                return <section className="card" key={question.id} style={{ marginBottom: 18 }}><p className="eyebrow">{question.topicLabel}</p><h3>{question.sortOrder}. {question.prompt}</h3>
                  {question.questionType === "objective" ? <div style={{ display: "grid", gap: 8 }}>{question.options.map((option) => {
                    const checked = answer.selectedOptionKeys.includes(option.key);
                    return <label key={option.key} style={{ display: "flex", gap: 10 }}><input type={question.expectedSelectionCount === 1 ? "radio" : "checkbox"} name={`oral-${question.id}`} checked={checked} style={{ width: 18 }} onChange={() => {
                      let selectedKeys: string[];
                      if (question.expectedSelectionCount === 1) selectedKeys = [option.key];
                      else if (checked) selectedKeys = answer.selectedOptionKeys.filter((key) => key !== option.key);
                      else if (answer.selectedOptionKeys.length < (question.selectionLimit || question.expectedSelectionCount || 99)) selectedKeys = [...answer.selectedOptionKeys, option.key];
                      else return;
                      void saveOral(question, { ...answer, selectedOptionKeys: selectedKeys });
                    }} /><span><strong>{option.key}.</strong> {option.text}</span></label>;
                  })}</div> : <>
                    <div style={{ display: "grid", gap: 8 }}>{question.options.map((option) => <label key={option.key} style={{ display: "flex", gap: 10 }}><input type="radio" name={`oral-essay-${question.id}`} checked={answer.essayOptionKey === option.key} style={{ width: 18 }} onChange={() => void saveOral(question, { ...answer, essayOptionKey: option.key })} /><span>{option.text}</span></label>)}</div>
                    <textarea value={answer.essayText} onChange={(event) => { const next = { ...answer, essayOptionKey: answer.essayOptionKey || question.options[0]?.key || null, essayText: event.target.value }; setOralAnswers((current) => ({ ...current, [question.id]: next })); }} onBlur={() => void saveOral(question, oralAnswers[question.id] || answer)} placeholder="Record the applicant’s response." style={{ minHeight: 150, marginTop: 12 }} />
                  </>}
                </section>;
              })}
              <section className="card"><div className="actions"><button className="btn btn-primary" type="button" disabled={!oralComplete || busy} onClick={() => void submitOral()}>{busy ? "Submitting…" : "Submit oral assessment"}</button></div></section>
            </section>}

            {detail.status !== "in_progress" && detail.status !== "retake_authorized" && <>
              <section className="card" style={{ marginBottom: 18 }}><h2>Objective section</h2><p className="muted">Objective items are scored automatically from the versioned answer key. Each correct selection is worth one point; selecting beyond the required number is blocked.</p>{detail.questions.filter((question) => question.questionType === "objective").map((question) => {
                const selectedOptions = selectedText(question);
                const correct = new Set(question.correctOptionKeys || []);
                return <div key={question.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--obe-line)" }}><strong>{question.sortOrder}. {question.prompt}</strong><div className="muted">Applicant: {selectedOptions.length ? selectedOptions.map((option) => `${option.key}. ${option.text}`).join(" · ") : "No response"}</div><div>Key: {question.options.filter((option) => correct.has(option.key)).map((option) => option.key).join(", ")} · <strong>{question.objectiveScore?.pointsAwarded ?? 0} / {question.maxPoints}</strong></div></div>;
              })}</section>

              <section className="card" style={{ marginBottom: 18 }}>
                <h2>Essay grading</h2>
                <p className="muted">Score each response 1–7. Grade first for doctrinal alignment, second for clear articulation, and third for completion. Flag doctrinal concerns even when the numeric score is otherwise adequate.</p>
                {essayQuestions.map((question) => {
                  const answer = question.response;
                  const chosen = question.options.find((option) => option.key === answer?.essayOptionKey);
                  const draft = reviews[question.id] || { score: null, graderNote: "", doctrinalConcern: false, concernNote: "" };
                  return <div key={question.id} style={{ padding: "18px 0", borderBottom: "1px solid var(--obe-line)" }}>
                    <p className="eyebrow">{question.topicLabel}</p>
                    <h3>{chosen?.text || question.prompt}</h3>
                    <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.6, padding: 14, border: "1px solid var(--obe-line)", borderRadius: 12, background: "#fffaf1" }}>{answer?.essayText || "No essay response"}</div>
                    {question.rubric && <details style={{ marginTop: 12 }}><summary><strong>Grading guidance</strong></summary><p className="muted">{question.rubric}</p></details>}
                    <div className="row" style={{ marginTop: 12 }}><label>Essay score (1–7)<select value={draft.score ?? ""} onChange={(event) => setReviews((current) => ({ ...current, [question.id]: { ...draft, score: event.target.value ? Number(event.target.value) : null } }))}><option value="">Choose score</option>{[1,2,3,4,5,6,7].map((score) => <option key={score} value={score}>{score}</option>)}</select></label><label>Grader note<textarea value={draft.graderNote} onChange={(event) => setReviews((current) => ({ ...current, [question.id]: { ...draft, graderNote: event.target.value } }))} /></label></div>
                    <label style={{ display: "flex", gap: 10, alignItems: "center" }}><input type="checkbox" checked={draft.doctrinalConcern} onChange={(event) => setReviews((current) => ({ ...current, [question.id]: { ...draft, doctrinalConcern: event.target.checked } }))} style={{ width: 18 }} /> Flag doctrinal concern for RED attention</label>
                    {draft.doctrinalConcern && <label>Concern note<textarea value={draft.concernNote} onChange={(event) => setReviews((current) => ({ ...current, [question.id]: { ...draft, concernNote: event.target.value } }))} /></label>}
                    <div className="actions"><button className="btn btn-secondary" type="button" disabled={busy || !draft.score} onClick={() => void saveReview(question.id)}>Save essay review</button>{question.review && <span className="ok">Saved · {question.review.score}/7</span>}</div>
                  </div>;
                })}
                {(detail.status === "awaiting_grading" || detail.status === "grading_in_progress") && <div className="actions"><button className="btn btn-primary" type="button" disabled={busy || locallyGradedCount !== essayQuestions.length} onClick={() => void finalizeGrading()}>Finalize doctrine grading</button><span className="muted">{locallyGradedCount} of {essayQuestions.length} essays scored</span></div>}
              </section>
            </>}

            {detail.status === "referred_to_red" && <section className="card" style={{ marginBottom: 18 }}><p className="eyebrow">Regional Executive Director</p><h2>Resolve doctrinal review</h2><p className="muted">The score threshold or a doctrinal concern requires an explicit regional decision. This decision is preserved with the attempt.</p>{canResolveRed ? <><label>Outcome<select value={redOutcome} onChange={(event) => setRedOutcome(event.target.value as typeof redOutcome)}><option value="cleared">Clear doctrine requirement</option><option value="retake_authorized">Authorize retake</option><option value="clarification_required">Clarification / follow-up required</option><option value="not_aligned">Doctrinal alignment not resolved</option></select></label><label>RED notes<textarea value={redNotes} onChange={(event) => setRedNotes(event.target.value)} placeholder="Document the basis for the decision or the clarification needed." /></label><div className="actions"><button className="btn btn-primary" type="button" disabled={busy} onClick={() => void resolveRed()}>Record RED decision</button></div></> : <p className="muted">Your role can review the assessment, but the final RED resolution must be entered by the Regional Executive Director or authorized regional credentialing administration.</p>}</section>}

            {detail.redReviews.length > 0 && <section className="card"><h2>RED review history</h2>{detail.redReviews.map((review) => <div key={`${review.reviewedAt}-${review.outcome}`} style={{ padding: "10px 0", borderBottom: "1px solid var(--obe-line)" }}><strong>{review.outcome.replaceAll("_", " ")}</strong> · {new Date(review.reviewedAt).toLocaleString()}<p className="muted">{review.notes || "No note recorded."}</p></div>)}</section>}
          </>}
        </div>
      </div>
    </div>
  );
}
