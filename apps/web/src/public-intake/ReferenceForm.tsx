import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { referenceConcernFlags, referenceTemplate, validateReferenceAnswers, visibleReferenceQuestion } from "@shared/references.js";
import {
  referenceSections,
  referenceSectionErrors,
  referenceSubmissionAnswers,
  UNOBSERVED_RATING
} from "@shared/reference-sections.js";
import { getPublicReferenceContext, submitPublicReference } from "../lib/references";

type PublicContext = Awaited<ReturnType<typeof getPublicReferenceContext>>;
type ReferenceQuestion = {
  key: string;
  label: string;
  type: string;
  required?: boolean;
  options?: Array<{ value: string; label: string }>;
};
type Section = { key: string; title: string; description: string; questions: ReferenceQuestion[] };

const RATINGS = Array.from({ length: 10 }, (_, index) => index + 1);
const FIELD_HINTS: Record<string, string> = {
  relationshipCapacity: "For example, lead pastor, ministry colleague, or supervisor",
  yearsKnown: "For example, 5 years",
  respondentTitle: "For example, senior pastor, manager, or regional leader",
  certificationName: "Your full name"
};

export default function ReferenceForm() {
  const { token = "" } = useParams();
  const [context, setContext] = useState<PublicContext | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [currentSection, setCurrentSection] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const errorsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let current = true;
    void getPublicReferenceContext(token)
      .then((next) => { if (current) setContext(next); })
      .catch((err) => { if (current) setErrors([err instanceof Error ? err.message : "This reference link is unavailable."]); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [token]);

  const templateKey = context?.templateKey || "reference_individual";
  const template = referenceTemplate(templateKey);
  const sections = useMemo(() => referenceSections(templateKey) as Section[], [templateKey]);
  const index = Math.min(currentSection, Math.max(0, sections.length - 1));
  const section = sections[index];
  const lastSection = index === sections.length - 1;
  const questions = section?.questions.filter((question) => visibleReferenceQuestion(question, answers)) || [];
  const ratingSection = questions.some((question) => question.type === "rating");

  useEffect(() => {
    if (!context || submitted) return;
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [index, context, submitted]);

  useEffect(() => {
    if (errors.length && context && !submitted) errorsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [errors, context, submitted]);

  function setValue(key: string, value: unknown) {
    setAnswers((previous) => ({ ...previous, [key]: value }));
    if (errors.length) setErrors([]);
  }

  function nextSection() {
    if (!section || !context) return;
    const found = referenceSectionErrors(templateKey, answers, section);
    if (found.length) { setErrors(found); return; }
    setErrors([]);
    setCurrentSection((previous) => Math.min(previous + 1, sections.length - 1));
  }

  function previousSection() {
    setErrors([]);
    setCurrentSection((previous) => Math.max(previous - 1, 0));
  }

  // Submit only from an explicit button click. A browser's implicit form submit
  // must never fire validation merely because the final section was reached.
  async function submitReference() {
    if (!context || submitting) return;
    const prepared = referenceSubmissionAnswers(templateKey, answers);
    const firstIncomplete = sections.findIndex((part) => referenceSectionErrors(templateKey, answers, part).length > 0);
    const found = validateReferenceAnswers(templateKey, prepared);
    if (firstIncomplete >= 0 || found.length) {
      if (firstIncomplete >= 0) setCurrentSection(firstIncomplete);
      setErrors(firstIncomplete >= 0 ? referenceSectionErrors(templateKey, answers, sections[firstIncomplete]) : found);
      return;
    }
    setSubmitting(true);
    setErrors([]);
    try {
      await submitPublicReference(token, prepared, referenceConcernFlags(templateKey, prepared));
      setSubmitted(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "Your reference could not be submitted. Your answers are still on this page. Please try again."]);
    } finally {
      setSubmitting(false);
    }
  }

  function renderQuestion(question: ReferenceQuestion) {
    const value = answers[question.key] ?? "";
    const inputId = `reference-question-${question.key}`;
    const questionErrors = errors.filter((item) => item.startsWith(question.label + " "));
    const errorId = inputId + "-error";
    const questionLabel = <>
      {question.label}
      {question.required && <span className="reference-required" aria-label="required">*</span>}
    </>;

    if (question.type === "rating") return (
      <fieldset className={"reference-question reference-rating" + (questionErrors.length ? " has-error" : "")} key={question.key}>
        <legend className="reference-question-label">{question.label}</legend>
        <div className="reference-rating-scale" role="radiogroup" aria-label={question.label} aria-required="true">
          {RATINGS.map((number) => (
            <label className="reference-rating-choice" key={number}>
              <input type="radio" name={question.key} value={number}
                checked={String(value) === String(number)}
                onChange={() => setValue(question.key, number)} />
              <span>{number}</span>
            </label>
          ))}
        </div>
        <div className="reference-rating-explanation">
          <span>1 · Lower</span>
          <span>10 · Higher</span>
        </div>
        <label className="reference-unknown-choice">
          <input type="radio" name={question.key} value={UNOBSERVED_RATING}
            checked={value === UNOBSERVED_RATING}
            onChange={() => setValue(question.key, UNOBSERVED_RATING)} />
          <span>I haven't observed this</span>
        </label>
        {questionErrors.map((message) => <p className="reference-field-error" key={message}>{message}</p>)}
      </fieldset>
    );

    if (question.type === "select") {
      const options = question.options || [];
      const binary = options.length === 2 && options.every((option) => ["yes", "no"].includes(option.value));
      return (
        <fieldset className={"reference-question reference-choice-question" + (questionErrors.length ? " has-error" : "")} key={question.key}>
          <legend className="reference-question-label">{questionLabel}</legend>
          <div className={binary ? "reference-choice-grid binary" : "reference-choice-grid recommendation"}>
            {options.map((option) => <label className="reference-choice" key={option.value}>
              <input type="radio" name={question.key} value={option.value}
                checked={String(value) === option.value}
                onChange={() => setValue(question.key, option.value)} />
              <span>{option.label}</span>
            </label>)}
          </div>
          {questionErrors.map((message) => <p className="reference-field-error" key={message}>{message}</p>)}
        </fieldset>
      );
    }

    return (
      <div className={"reference-question reference-written" + (questionErrors.length ? " has-error" : "")} key={question.key}>
        <label className="reference-question-label" htmlFor={inputId}>{questionLabel}</label>
        {question.type === "textarea" ? (
          <textarea id={inputId} value={String(value)}
            rows={question.key === "accountability" || question.key === "additionalComments" ? 5 : 4}
            onChange={(event) => setValue(question.key, event.target.value)}
            required={question.required} aria-invalid={questionErrors.length > 0}
            aria-describedby={questionErrors.length ? errorId : undefined}
            />
        ) : (
          <input id={inputId} type="text" value={String(value)}
            onChange={(event) => setValue(question.key, event.target.value)}
            required={question.required} aria-invalid={questionErrors.length > 0}
            aria-describedby={questionErrors.length ? errorId : undefined}
            placeholder={FIELD_HINTS[question.key]} />
        )}
        {questionErrors.map((message) => <p className="reference-field-error" id={errorId} key={message}>{message}</p>)}
      </div>
    );
  }

  if (loading) return <main className="wrap page-shell page-narrow reference-responder"><p className="muted">Opening your confidential reference…</p></main>;

  if (submitted) return (
    <main className="wrap page-shell page-narrow reference-responder">
      <section className="reference-confirmation">
        <span className="reference-confirmation-symbol" aria-hidden="true">✓</span>
        <h1>Thank you.</h1>
        <p>Your confidential reference has been submitted.</p>
      </section>
    </main>
  );

  if (!context) return (
    <main className="wrap page-shell page-narrow reference-responder">
      <header className="page-header"><p className="eyebrow">Open Bible Churches</p><h1>Reference link unavailable</h1></header>
      <div className="errors" role="alert">{errors.join(" ") || "This link may have expired, been replaced, or already been completed."}</div>
    </main>
  );

  return (
    <main className="wrap page-shell page-form reference-responder">
      <header className="reference-intro">
        <h1>{template.label}</h1>
        <p className="reference-intro-lead">Reference for <strong>{context.applicantName}</strong></p>
        <p className="reference-confidential-note">Confidential — only credentialing leaders can read your answers, not the applicant.</p>
      </header>

      <div className="reference-survey-progress">
        <div className="reference-progress-head">
          <span>Section {index + 1} of {sections.length}</span>
        </div>
        <progress max={sections.length} value={index + 1} aria-label="Questionnaire section progress" />
      </div>
      <p className="reference-scope-note">Complete in one sitting. Answers are not saved until you submit.</p>

      <form className="reference-questionnaire card" noValidate onSubmit={(event) => event.preventDefault()}>
        <header className="reference-stage-heading">
          <h2 ref={headingRef} tabIndex={-1}>{section.title}</h2>
          {ratingSection
            ? <p className="reference-scale-intro">Choose one rating per item (1 low, 10 high), or "I haven't observed this".</p>
            : !["relationship", "conclusion"].includes(section.key) && <p>{section.description}</p>}
        </header>

        {errors.length > 0 && <div className="reference-error-summary" role="alert" ref={errorsRef} tabIndex={-1}>
          <strong>{errors.length === 1 ? "Please answer the highlighted question." : "Please answer the highlighted questions."}</strong>
        </div>}

        <div className="reference-question-list">
          {questions.map((question) => renderQuestion(question))}
        </div>

        {lastSection && <p className="reference-final-note">
          You won't be able to change your answers after submitting.
        </p>}

        <footer className="reference-survey-actions">
          {index > 0 ? (
            <button type="button" className="btn btn-secondary" disabled={submitting} onClick={previousSection}>← Back</button>
          ) : <span className="reference-action-placeholder" />}
          {lastSection ? (
            <button className="btn btn-primary" type="button" onClick={() => void submitReference()} disabled={submitting}>
              {submitting ? "Submitting your reference…" : "Submit confidential reference →"}
            </button>
          ) : (
            <button className="btn btn-primary" type="button" onClick={nextSection}>Continue →</button>
          )}
        </footer>
      </form>
    </main>
  );
}
