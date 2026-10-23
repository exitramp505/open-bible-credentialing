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
  certificationName: "Your full name",
  initials: "Your initials"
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
      {question.required && <span className="reference-required">Required</span>}
    </>;

    if (question.type === "rating") return (
      <fieldset className={"reference-question reference-rating" + (questionErrors.length ? " has-error" : "")} key={question.key}>
        <legend className="reference-question-label">{question.label}<span className="reference-required">Choose one</span></legend>
        <div className="reference-rating-scale" role="radiogroup" aria-label={question.label}>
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
            placeholder="Write your response here…" />
        ) : (
          <input id={inputId} type="text" value={String(value)}
            onChange={(event) => setValue(question.key, event.target.value)}
            required={question.required} aria-invalid={questionErrors.length > 0}
            aria-describedby={questionErrors.length ? errorId : undefined}
            placeholder={FIELD_HINTS[question.key] || "Your response"} />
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
        <p className="eyebrow">Reference received</p>
        <h1>Thank you for your time.</h1>
        <p>Your confidential ministerial reference has been submitted to the Open Bible credentialing team.</p>
        <p className="muted">The applicant can see that you completed the request, but cannot view your answers.</p>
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
        <p className="eyebrow">Open Bible Churches · Ministerial Credentialing</p>
        <h1>{template.label}</h1>
        <p className="reference-intro-lead">Thank you, {context.recipientName?.trim() || "friend"}, for sharing your perspective on <strong>{context.applicantName}</strong>.</p>
        <div className="reference-confidential-note">
          <span className="reference-confidential-icon" aria-hidden="true">✦</span>
          <p><strong>Your answers are confidential.</strong> Only authorized credentialing leaders can review them. The applicant sees completion status, not your responses.</p>
        </div>
      </header>

      <div className="reference-survey-progress">
        <div className="reference-progress-head">
          <span>Section {index + 1} of {sections.length}</span>
          <span>{lastSection ? "Final section · Review and submit" : "Continue when this section is complete"}</span>
        </div>
        <progress max={sections.length} value={index + 1} aria-label="Questionnaire section progress" />
        <ol className="reference-step-list" aria-label="Questionnaire sections">
          {sections.map((step, stepIndex) => (
            <li key={step.key} className={stepIndex === index ? "current" : stepIndex < index ? "visited" : ""}
              aria-current={stepIndex === index ? "step" : undefined}>
              <span className="reference-step-number" aria-hidden="true">{stepIndex < index ? "✓" : stepIndex + 1}</span>
              <span className="reference-step-label">{step.title}</span>
            </li>
          ))}
        </ol>
      </div>

      <form className="reference-questionnaire card" noValidate onSubmit={(event) => event.preventDefault()}>
        <header className="reference-stage-heading">
          <p className="eyebrow">Section {index + 1}</p>
          <h2 ref={headingRef} tabIndex={-1}>{section.title}</h2>
          <p>{section.description}</p>
          {ratingSection && <p className="reference-scale-intro">Choose a rating from 1 (lower) to 10 (higher) for <strong>each item</strong>. If you cannot evaluate it, select <strong>I haven't observed this</strong>.</p>}
        </header>

        {errors.length > 0 && <div className="reference-error-summary" role="alert" ref={errorsRef} tabIndex={-1}>
          <strong>{errors.length === 1 ? "One question still needs an answer." : "A few questions still need answers."}</strong>
          <p>Please complete the highlighted {errors.length === 1 ? "item" : "items"} below to continue.</p>
        </div>}

        <div className="reference-question-list">
          {questions.map((question) => renderQuestion(question))}
        </div>

        {lastSection && <div className="reference-final-note">
          <strong>Ready to send?</strong>
          <p>Please review your answers before submitting. They will be shared privately with the credentialing team, not the applicant. Your reference cannot be edited after it is submitted.</p>
        </div>}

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
      <p className="reference-scope-note">Please complete this reference in one sitting. Nothing is sent to Open Bible until you select Submit.</p>
    </main>
  );
}
