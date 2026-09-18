import { FormEvent, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { referenceConcernFlags, referenceTemplate, validateReferenceAnswers, visibleReferenceQuestion } from "@shared/references.js";
import { getPublicReferenceContext, submitPublicReference } from "../lib/references";

type PublicContext = Awaited<ReturnType<typeof getPublicReferenceContext>>;

export default function ReferenceForm() {
  const { token = "" } = useParams();
  const [context, setContext] = useState<PublicContext | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    let current = true;
    void getPublicReferenceContext(token)
      .then((next) => { if (current) setContext(next); })
      .catch((err) => { if (current) setErrors([err instanceof Error ? err.message : "This reference link is unavailable."]); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [token]);

  function setValue(key: string, value: unknown) {
    setAnswers((current) => ({ ...current, [key]: value }));
    if (errors.length) setErrors([]);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!context) return;
    const found = validateReferenceAnswers(context.templateKey, answers);
    if (found.length) { setErrors(found); return; }
    setSubmitting(true); setErrors([]);
    try {
      await submitPublicReference(token, answers, referenceConcernFlags(context.templateKey, answers));
      setSubmitted(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "Could not submit your reference."]);
    } finally { setSubmitting(false); }
  }

  if (loading) return <div className="wrap page-shell page-form"><p className="muted">Loading reference request…</p></div>;
  if (submitted) return <div className="wrap page-shell page-narrow"><header className="page-header"><p className="eyebrow">Open Bible Churches</p><h1>Thank you.</h1><p className="lede">Your confidential ministerial reference has been submitted to the credentialing team.</p></header><div className="status-panel"><p className="muted">The applicant will be notified only that you completed the reference. Your answers will not be shared with the applicant.</p></div></div>;
  if (!context) return <div className="wrap page-shell page-narrow"><header className="page-header"><p className="eyebrow">Open Bible Churches</p><h1>Reference link unavailable</h1></header><div className="errors">{errors.join(" ") || "This link may have expired, been replaced, or already been completed."}</div></div>;

  const template = referenceTemplate(context.templateKey);
  return (
    <div className="wrap page-shell page-form">
      <header className="page-header">
        <p className="eyebrow">Open Bible Churches · Ministerial Credentialing</p>
        <h1>{template.label}</h1>
        <p className="lede">{context.applicantName} has applied for a ministerial credential and listed you as a reference. Thank you for helping us evaluate the applicant’s suitability for ministry.</p>
      </header>
      <section className="status-panel section-spaced">
        <strong>Confidential reference</strong>
        <p className="muted">Your responses are provided to authorized credentialing leaders. The applicant can see that the request was completed but cannot see your answers.</p>
      </section>
      {errors.length > 0 && <div className="errors"><strong>Please review:</strong>{errors.map((item) => <div key={item}>{item}</div>)}</div>}
      <form className="card" onSubmit={(event) => void onSubmit(event)}>
        {template.questions.filter((question) => visibleReferenceQuestion(question, answers)).map((question) => {
          const value = answers[question.key] ?? "";
          return <div key={question.key} className="form-question">
            <label>{question.label}{question.required ? " *" : ""}</label>
            {question.type === "textarea" ? <textarea value={String(value)} onChange={(e) => setValue(question.key, e.target.value)} required={question.required} />
              : question.type === "select" ? <select value={String(value)} onChange={(e) => setValue(question.key, e.target.value)} required={question.required}><option value="">Choose…</option>{(question.options || []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
              : question.type === "rating" ? <select value={String(value)} onChange={(e) => setValue(question.key, e.target.value)}><option value="">Unsure / not rated</option>{Array.from({ length: 10 }, (_, index) => index + 1).map((number) => <option key={number} value={number}>{number}</option>)}</select>
              : <input type="text" value={String(value)} onChange={(e) => setValue(question.key, e.target.value)} required={question.required} />}
          </div>;
        })}
        <div className="actions"><button className="btn btn-primary" type="submit" disabled={submitting}>{submitting ? "Submitting…" : "Submit confidential reference"}</button></div>
      </form>
    </div>
  );
}
