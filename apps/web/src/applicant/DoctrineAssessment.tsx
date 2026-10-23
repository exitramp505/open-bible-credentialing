import { doctrineSections, doctrineAnswerStatus, doctrineDisplayNumbers } from "@shared/doctrine-navigation.js";
import { publicPathwayTitle } from "@shared/public-labels.js";
import ApplicantStepNavigation from "../components/ApplicantStepNavigation";
import ApplicantPageHeader from "../components/ApplicantPageHeader";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  expireDoctrineAttempt,
  getApplicantDoctrineContext,
  saveDoctrineResponse,
  startDoctrineAttempt,
  submitDoctrineAttempt,
  type ApplicantDoctrineContext,
  type DoctrineQuestion,
  type DoctrineResponse
} from "../lib/doctrine";
import { getLiveAuthSession } from "../lib/liveApplicant";

const LIVE_DOCTRINE_URL = "https://open-bible-credentialing.netlify.app/me/doctrine";
const previewHost = typeof window !== "undefined" && /^[a-z0-9-]+--open-bible-credentialing\.netlify\.app$/i.test(window.location.hostname);

type AnswerMap = Record<string, DoctrineResponse>;

function emptyAnswer(): DoctrineResponse {
  return { selectedOptionKeys: [], essayOptionKey: null, essayText: "", savedAt: null };
}

function formatRemaining(ms: number) {
  const minutesLeft = Math.ceil(Math.max(0, ms) / 60000);
  const hours = Math.floor(minutesLeft / 60);
  return hours + ":" + String(minutesLeft % 60).padStart(2, "0");
}

function statusText(status: string, resultCode: string) {
  if (status === "awaiting_grading" || status === "grading_in_progress") return "Submitted — awaiting doctrinal review";
  if (status === "referred_to_red") return "Submitted — Regional Executive Director review required";
  if (status === "retake_authorized") return "A retake has been authorized";
  if (status === "completed" && resultCode === "met_requirement") return "Doctrine requirement complete";
  if (status === "completed" && resultCode === "resolved_after_red") return "Doctrine review complete";
  if (status === "completed" && resultCode === "doctrinal_alignment_not_resolved") return "Regional follow-up is required";
  if (status === "cancelled") return "This attempt was cancelled";
  return status.replaceAll("_", " ");
}

export default function DoctrineAssessment() {
  const [context, setContext] = useState<ApplicantDoctrineContext | null>(null);
  const [answers, setAnswers] = useState<AnswerMap>({});
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(true);
  const [honorAccepted, setHonorAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitConfirm, setSubmitConfirm] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [sectionIndex, setSectionIndex] = useState(0);
  const sectionHeading = useRef<HTMLHeadingElement>(null);
  const [now, setNow] = useState(Date.now());
  const saveTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const saveQueue = useRef<Map<string, Promise<void>>>(new Map());
  const saveVersion = useRef<Map<string, number>>(new Map());
  const dirtyQuestions = useRef<Set<string>>(new Set());
  const failedQuestions = useRef<Set<string>>(new Set());
  const preExpiryFlushed = useRef(false);
  const timeoutSubmitted = useRef(false);

  async function refresh() {
    const next = await getApplicantDoctrineContext();
    setContext(next);
    if (next?.assessment) {
      const nextAnswers: AnswerMap = {};
      for (const question of next.assessment.questions) nextAnswers[question.id] = question.response || emptyAnswer();
      setAnswers(nextAnswers);
    }
  }

  useEffect(() => {
    if (previewHost) return;
    let current = true;
    void (async () => {
      try {
        const auth = await getLiveAuthSession();
        if (!current) return;
        if (!auth) { setSignedIn(false); return; }
        const next = await getApplicantDoctrineContext();
        if (!current) return;
        setContext(next);
        if (next?.assessment) {
          const nextAnswers: AnswerMap = {};
          for (const question of next.assessment.questions) nextAnswers[question.id] = question.response || emptyAnswer();
          setAnswers(nextAnswers);
        }
      } catch (err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load the doctrine assessment.");
      } finally {
        if (current) setLoading(false);
      }
    })();
    return () => {
      current = false;
      for (const timer of saveTimers.current.values()) clearTimeout(timer);
      saveTimers.current.clear();
    };
  }, []);

  useEffect(() => {
    if (context?.attempt?.status !== "in_progress" || !context.attempt.expiresAt) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [context?.attempt?.status, context?.attempt?.expiresAt]);

  const questions = context?.assessment?.questions || [];
  // Navigation only changes the visible slice. Answers, autosave timers and the
  // server-derived deadline stay owned by this mounted assessment component.
  const sections = useMemo(() => doctrineSections(questions), [questions]);
  // Display numbers follow the visible topic order rather than source sortOrder
  // (where essays are numbered 22–29). Response keys and server IDs stay intact.
  const displayNumbers = useMemo(() => doctrineDisplayNumbers(sections), [sections]);
  function questionNumber(question: DoctrineQuestion) {
    return displayNumbers.get(question.id) ?? question.sortOrder;
  }
  const reviewing = sectionIndex >= sections.length;
  const activeSection = sections[sectionIndex];
  function answered(question: DoctrineQuestion) {
    return doctrineAnswerStatus(question, answers[question.id] || emptyAnswer()) === "answered";
  }
  function moveToSection(index: number, questionId?: string) {
    setSubmitConfirm(false);
    setSectionIndex(index);
    requestAnimationFrame(() => {
      const target = questionId ? document.getElementById("question-" + questionId) : sectionHeading.current;
      target?.focus();
      target?.scrollIntoView({ block: "start" });
    });
  }
  const attemptId = context?.attempt?.id || "";
  const remainingMs = context?.attempt?.expiresAt ? new Date(context.attempt.expiresAt).getTime() - now : 0;
  const timeExpired = context?.attempt?.status === "in_progress" && Boolean(context.attempt.expiresAt) && remainingMs <= 0;

  const completion = useMemo(() => {
    const missing = questions.filter((question) =>
      doctrineAnswerStatus(question, answers[question.id] || emptyAnswer()) !== "answered"
    );
    return { complete: questions.length - missing.length, total: questions.length, missing };
  }, [answers, questions]);

  // Serialize writes for each question so an earlier autosave cannot overwrite
  // the final answer during submission or a quick option switch.
  async function persist(question: DoctrineQuestion, answer: DoctrineResponse, version: number) {
    const id = question.id;
    if (!attemptId) return;
    const previous = saveQueue.current.get(id) || Promise.resolve();
    const next = previous.catch(() => undefined).then(async () => {
      const savedAt = await saveDoctrineResponse(
        attemptId, id, answer.selectedOptionKeys, answer.essayOptionKey, answer.essayText || null
      );
      if (saveVersion.current.get(id) === version) {
        dirtyQuestions.current.delete(id);
        failedQuestions.current.delete(id);
        setLastSavedAt(savedAt);
        setAnswers((current) => ({
          ...current, [id]: { ...(current[id] || emptyAnswer()), savedAt }
        }));
      }
      setSaveState(failedQuestions.current.size ? "error" : dirtyQuestions.current.size ? "saving" : "saved");
    });
    saveQueue.current.set(id, next);
    try {
      await next;
    } catch (err) {
      failedQuestions.current.add(id);
      setSaveState("error");
      setError(err instanceof Error ? err.message : "An answer could not be saved.");
      throw err;
    }
  }

  function updateAnswer(question: DoctrineQuestion, next: DoctrineResponse, delay = 350) {
    if (timeExpired) return;
    const version = (saveVersion.current.get(question.id) || 0) + 1;
    saveVersion.current.set(question.id, version);
    dirtyQuestions.current.add(question.id);
    failedQuestions.current.delete(question.id);
    setSaveState("saving");
    setSubmitConfirm(false);
    const latest = { ...next, savedAt: null };
    setAnswers((current) => ({ ...current, [question.id]: latest }));
    const existing = saveTimers.current.get(question.id);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      saveTimers.current.delete(question.id);
      void persist(question, latest, version).catch(() => undefined);
    }, delay);
    saveTimers.current.set(question.id, timer);
  }

  async function flushAnswers() {
    for (const timer of saveTimers.current.values()) clearTimeout(timer);
    saveTimers.current.clear();
    const writes = questions.filter((q) => dirtyQuestions.current.has(q.id)).map((q) =>
      persist(q, answers[q.id] || emptyAnswer(), saveVersion.current.get(q.id) || 0)
    );
    await Promise.all(writes);
    if (failedQuestions.current.size || dirtyQuestions.current.size) throw new Error("Some answers could not be saved. Please retry.");
  }

  async function begin() {
    if (!honorAccepted) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await startDoctrineAttempt();
      preExpiryFlushed.current = false;
      timeoutSubmitted.current = false;
      saveTimers.current.forEach((timer) => clearTimeout(timer));
      saveTimers.current.clear();
      saveQueue.current.clear();
      saveVersion.current.clear();
      dirtyQuestions.current.clear();
      failedQuestions.current.clear();
      setSaveState("saved");
      setLastSavedAt(null);
      await refresh();
      setNow(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the assessment.");
    } finally { setBusy(false); }
  }

  async function submit(force = false) {
    if (!attemptId || busy || timeExpired) return;
    if (completion.missing.length > 0 && !force) {
      setSubmitConfirm(true);
      return;
    }
    setBusy(true); setError(""); setSubmitConfirm(false);
    let sent = false;
    try {
      await flushAnswers();
      sent = true;
      await submitDoctrineAttempt(attemptId);
      await refresh();
      setNotice("Your doctrine assessment has been submitted for review.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit the doctrine assessment.");
      // Do not overwrite an unsaved response with a server snapshot after a save failure.
      if (sent) await refresh().catch(() => undefined);
    } finally { setBusy(false); }
  }

  async function expire() {
    if (!attemptId || busy || timeoutSubmitted.current) return;
    timeoutSubmitted.current = true;
    setBusy(true); setError("");
    try {
      await expireDoctrineAttempt(attemptId);
      await refresh();
      setNotice("Time expired. Your saved doctrine assessment was submitted for review.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Time expired. The server is finalizing your assessment.");
      window.setTimeout(() => { void refresh().catch(() => undefined); }, 1500);
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (context?.attempt?.status !== "in_progress" || !context.attempt.expiresAt || preExpiryFlushed.current) return;
    if (remainingMs > 0 && remainingMs <= 5000) {
      preExpiryFlushed.current = true;
      void flushAnswers();
    }
  }, [remainingMs, context?.attempt?.status, context?.attempt?.expiresAt]);

  useEffect(() => {
    if (context?.attempt?.status !== "in_progress" || !context.attempt.expiresAt || timeoutSubmitted.current) return;
    if (remainingMs <= 0) void expire();
  }, [remainingMs, context?.attempt?.status, context?.attempt?.expiresAt]);

  if (previewHost) return (
    <div className="wrap page-shell page-form">
      <ApplicantPageHeader title={<>Doctrine Assessment</>} eyebrow={<>Credentialing pathway · Doctrine</>}>
        <p className="lede">The timed doctrinal assessment is only available on the live Credentialing Pathway website.</p>
      </ApplicantPageHeader>
      <section className="card section-spaced">
        <h2>Open the live assessment</h2>
        <p>You're viewing a preview of the site. The assessment cannot be started or submitted from this preview. Open the live site and sign in again to start or continue your assessment.</p>
        <div className="actions">
          <a className="btn btn-primary" href={LIVE_DOCTRINE_URL}>Go to live assessment</a>
          <Link className="btn btn-secondary" to="/me">Return to pathway</Link>
        </div>
      </section>
    </div>
  );

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) return <div className="wrap page-shell page-form"><p className="muted">Loading doctrine assessment…</p></div>;
  if (!context) return <div className="wrap page-shell page-form"><h1>Doctrine Assessment</h1><div className="errors">{error || "Your doctrine pathway could not be loaded."}</div></div>;

  if (!context.attempt || context.attempt.status === "retake_authorized") {
    return (
      <div className="wrap page-shell page-form">
        <ApplicantPageHeader title={<>Doctrine Assessment</>} eyebrow={<>Credentialing pathway · Doctrine</>}>
          <p className="lede">This assessment verifies doctrinal alignment with Open Bible Churches. It includes 21 objective questions and eight essay responses.</p>
        </ApplicantPageHeader>
        {error && <div className="errors">{error}</div>}
        <section className="card section-spaced">
          <h2>{context.attempt?.status === "retake_authorized" ? "Authorized retake" : "Before you begin"}</h2>
          {!context.canStart ? <p className="muted">The doctrine assessment opens after your ministerial references are underway. Return here after your reference requests have been sent.</p> : <>
            <p><strong>Time limit:</strong> 3 hours. The clock begins when you select Start assessment and the assessment automatically submits when time expires.</p>
            <p><strong>Allowed resource:</strong> Your Bible only.</p>
            <p><strong>Essay requirement:</strong> Choose one essay option in each of eight topics and respond in approximately one paragraph.</p>
            <label className="choice-row doctrine-honor">
              <input type="checkbox" checked={honorAccepted} onChange={(event) => setHonorAccepted(event.target.checked)} className="choice-input" />
              <span>I commit to take this assessment alone, without assistance from another person; to use no resource except the Bible; and to protect the confidentiality of the assessment.</span>
            </label>
            <div className="actions"><button className="btn btn-primary" type="button" disabled={!honorAccepted || busy} onClick={() => void begin()}>{busy ? "Starting…" : "Start 3-hour assessment"}</button><Link className="btn btn-secondary" to="/me">Return to pathway</Link></div>
          </>}
        </section>
      </div>
    );
  }

  if (context.attempt.status !== "in_progress" || !context.assessment) {
    return (
      <div className="wrap page-shell page-form">
        <ApplicantPageHeader title={<>Doctrine Assessment</>} eyebrow={<>Doctrine · Attempt {context.attempt.attemptNumber}</>}>
        </ApplicantPageHeader>
        {notice && <div className="ok">{notice}</div>}
        {error && <div className="errors">{error}</div>}
        <section className="card section-spaced">
          <h2>{statusText(context.attempt.status, context.attempt.resultCode)}</h2>
          <p className="muted">Your assessment responses and each attempt are preserved in your credentialing record. Your regional credentialing team will handle the next review step.</p>
          <div className="actions"><Link className="btn btn-primary" to="/me">Return to pathway</Link></div>
        </section>
      </div>
    );
  }

  return (
    <div className="wrap wide page-shell page-workspace doctrine-workspace">
      <div className="dash-head sticky-work-header">
        <div><p className="eyebrow">Doctrine · Attempt {context.attempt.attemptNumber}</p><h1>{publicPathwayTitle(context.assessment.title)}</h1><p className="muted flush-copy">{completion.complete} of {completion.total} answered</p></div>
        <div className={(remainingMs < 10 * 60 * 1000 ? "errors" : "card")+" timer-card"}><span className="label">Time remaining</span><div className="timer-value">{formatRemaining(remainingMs)}</div></div>
      </div>

      {error && <div className="errors section-spaced">{error}</div>}
      {timeExpired && <div className="errors section-spaced">Time has expired. Your saved answers are being submitted.</div>}
      <details className="applicant-help assessment-instructions"><summary>Assessment instructions</summary><p>{context.assessment.instructions}</p></details>
      <div className="doctrine-layout">
        <ApplicantStepNavigation label="Assessment topics" current={sectionIndex} onSelect={moveToSection} scrollCue
          items={[...sections.map((section) => {
            const missing = section.questions.filter((question) => !answered(question)).length;
            return { key: section.key, title: section.title, complete: missing === 0, status: missing ? missing + " to review" : "Complete" };
          }), { key: "review", title: "Final review", status: completion.missing.length ? completion.missing.length + " to review" : "Ready" }]} />
        <div className="doctrine-section-content">
          <h2 ref={sectionHeading} tabIndex={-1} className="doctrine-section-title">{reviewing ? "Review your assessment" : activeSection?.title}</h2>

      {(reviewing ? [] : activeSection?.questions || []).map((question) => {
        const answer = answers[question.id] || emptyAnswer();
        const isObjective = question.questionType === "objective";
        return <section className="card question-card" key={question.id}>
          <p className="eyebrow">{question.topicLabel}</p>
          <h3 id={`question-${question.id}`} tabIndex={-1} className="question-title">{questionNumber(question)}. {question.prompt}</h3>
          {isObjective ? <>
            {!/check all that apply|select (?:one|two|three|four|five|six|seven|eight|[0-9]+)/i.test(question.prompt) &&
              <p className="muted">{question.expectedSelectionCount === 1 ? "Choose one answer." : "Check all that apply."}</p>}
            <div className="choice-list" role={question.expectedSelectionCount === 1 ? "radiogroup" : "group"} aria-labelledby={`question-${question.id}`}>
              {question.options.map((option) => {
                const checked = answer.selectedOptionKeys.includes(option.key);
                return <label key={option.key} className="choice-card">
                  <input
                    type={question.expectedSelectionCount === 1 ? "radio" : "checkbox"}
                    name={question.id}
                    checked={checked}
                    disabled={timeExpired || busy}
                    className="choice-input"
                    onChange={() => {
                      let selected: string[];
                      if (question.expectedSelectionCount === 1) selected = [option.key];
                      else if (checked) selected = answer.selectedOptionKeys.filter((key) => key !== option.key);
                      else if (answer.selectedOptionKeys.length < (question.selectionLimit || question.expectedSelectionCount || 99)) selected = [...answer.selectedOptionKeys, option.key];
                      else return;
                      updateAnswer(question, { ...answer, selectedOptionKeys: selected }, 100);
                    }}
                  />
                  <span><strong>{option.key}.</strong> {option.text}</span>
                </label>;
              })}
            </div>
          </> : <>
            {question.options.length > 1 && <div className={"choice-list essay-choice-list" + (answer.essayOptionKey ? " has-choice" : "")} role="radiogroup" aria-labelledby={"question-" + question.id}>{question.options.map((option) => <label key={option.key} className={"choice-row essay-option" + (answer.essayOptionKey === option.key ? " selected" : "")}><input type="radio" name={question.id + "-essay"} checked={answer.essayOptionKey === option.key} disabled={timeExpired || busy} onChange={() => updateAnswer(question, { ...answer, essayOptionKey: option.key }, 100)} className="choice-input" /><span><strong>Option {option.key}:</strong> {option.text}</span></label>)}</div>}
            {question.options.length === 1 && <p><strong>{question.options[0].text}</strong></p>}
            <textarea
              aria-labelledby={`question-${question.id}`}
              value={answer.essayText}
              disabled={timeExpired || busy || (question.options.length > 1 && !answer.essayOptionKey)}
              placeholder={question.options.length > 1 && !answer.essayOptionKey ? "Choose an essay question above to begin." : "Write approximately one paragraph."}
              onChange={(event) => updateAnswer(question, { ...answer, essayOptionKey: answer.essayOptionKey || question.options[0]?.key || null, essayText: event.target.value }, 350)}
              className="essay-response"
            />
          </>}
          {doctrineAnswerStatus(question, answer) !== "answered" && <p className="doctrine-question-note">You may leave this unanswered and continue.</p>}
        </section>;
      })}

      {!reviewing && <div className="actions applicant-step-actions">
        <button className="btn btn-secondary" type="button" disabled={sectionIndex === 0} onClick={() => moveToSection(sectionIndex - 1)}>Back</button>
        <button className="btn btn-primary" type="button" onClick={() => moveToSection(sectionIndex + 1)}>{sectionIndex === sections.length - 1 ? "Review answers" : "Next section →"}</button>
      </div>}
      {reviewing && <section className="card doctrine-final-review">
        <h2>Final review</h2>
        <p className="muted">{completion.complete} of {completion.total} answered. You can review anything before submitting.</p>
        {completion.missing.length > 0 && <div className="doctrine-review-needs-attention">
          <strong>{completion.missing.length} {completion.missing.length === 1 ? "item" : "items"} to review</strong>
          <div className="doctrine-missing-list">
            {completion.missing.map((question) => {
              const index = sections.findIndex((section) => section.questions.some((item) => item.id === question.id));
              const status = doctrineAnswerStatus(question, answers[question.id] || emptyAnswer());
              return <button type="button" className="doctrine-missing-link" key={question.id}
                onClick={() => moveToSection(index, question.id)}>
                <span>Question {questionNumber(question)} · {question.topicLabel}</span>
                <small>{status === "needs_response" ? "Finish essay" : status === "choose_option" ? "Choose essay" : "Not answered"} →</small>
              </button>;
            })}
          </div>
        </div>}
        <div className="doctrine-review-list">{sections.map((section, index) => {
          const missing = section.questions.filter((question) => !answered(question)).length;
          return <details key={section.key}>
            <summary>{section.title}<span>{missing ? missing + " to review" : "✓ Complete"}</span></summary>
            {section.questions.map((question) => {
              const answer = answers[question.id] || emptyAnswer();
              const status = doctrineAnswerStatus(question, answer);
              return <div className={"doctrine-review-answer" + (status !== "answered" ? " needs-attention" : "")} key={question.id}>
                <div className="doctrine-review-answer-head">
                  <strong>{questionNumber(question)}. {question.prompt}</strong>
                  <button type="button" className="doctrine-edit-link" onClick={() => moveToSection(index, question.id)}>Edit ↗</button>
                </div>
                {question.questionType === "essay" && answer.essayOptionKey &&
                  <p className="muted">Option {answer.essayOptionKey}: {question.options.find((option) => option.key === answer.essayOptionKey)?.text}</p>}
                <p>{question.questionType === "essay"
                  ? answer.essayText.trim() || "Not answered"
                  : question.options.filter((option) => answer.selectedOptionKeys.includes(option.key)).map((option) => option.key + ". " + option.text).join("; ") || "Not answered"}</p>
              </div>;
            })}
            <button type="button" className="btn btn-secondary" onClick={() => moveToSection(index)}>Review this topic</button>
          </details>;
        })}</div>
        <div className="doctrine-submit-panel">
          <h2>Submit assessment</h2>
          <p className="muted">Once submitted, answers are sealed and cannot be changed.</p>
          {submitConfirm && completion.missing.length > 0 && <div className="doctrine-submit-confirm" role="alert">
            <strong>{completion.missing.length} unanswered</strong>
            <p>You can return to these questions or submit them blank. Blank answers may affect your result.</p>
            <div className="actions">
              <button type="button" className="btn btn-secondary" onClick={() => {
                const question = completion.missing[0];
                const index = sections.findIndex((section) => section.questions.some((item) => item.id === question.id));
                moveToSection(index, question.id);
              }}>Review unanswered</button>
              <button type="button" className="btn btn-primary" disabled={busy || timeExpired}
                onClick={() => void submit(true)}>{busy ? "Submitting…" : "Submit with blanks"}</button>
              <button type="button" className="btn btn-secondary" onClick={() => setSubmitConfirm(false)}>Cancel</button>
            </div>
          </div>}
          {!submitConfirm && <div className="actions">
            <button className="btn btn-primary" type="button" disabled={busy || timeExpired} onClick={() => void submit()}>
              {busy ? "Submitting…" : "Submit doctrine assessment"}
            </button>
            <Link className="btn btn-secondary" to="/me">Return to pathway</Link>
          </div>}
        </div>
      </section>}
        </div>
      </div>
      <footer className="doctrine-save-footer" role="status" aria-live="polite">
        <span>{saveState === "saving" ? "Saving answers…" : saveState === "error" ? "Some answers have not saved" :
          lastSavedAt ? "✓ Answers saved " + new Date(lastSavedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "Answers save automatically"}</span>
        {saveState === "error" && <button className="btn btn-secondary" type="button" onClick={() => void flushAnswers().catch(() => undefined)}>Retry save</button>}
      </footer>
    </div>
  );
}
