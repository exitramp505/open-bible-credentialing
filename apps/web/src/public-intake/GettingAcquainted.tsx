import { FormEvent, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { US_STATES } from "../lib/states";
import { COUNTRIES, DEFAULT_COUNTRY } from "../lib/countries";
import { validateGettingAcquainted } from "@shared/getting-acquainted.js";
import { suggestRegionCode, suggestDistrict, REGION_NAMES } from "@shared/regions.js";
import { getLiveRegionContact, type RegionContact } from "../lib/regionContacts";
import PhoneInput from "../components/PhoneInput";

const empty = {
  firstName: "",
  lastName: "",
  preferredName: "",
  email: "",
  phone: "",
  address: { line1: "", line2: "", city: "", state: "OH", postalCode: "", country: DEFAULT_COUNTRY },
  hintedRegionCode: "east",
  countryOfBirth: DEFAULT_COUNTRY,
  dateOfBirth: "",
  spouseName: "",
  churchName: "",
  pastor: { name: "", phone: "", email: "", supportive: true },
  howLearnedAboutOpenBible: "",
  whyInterested: "",
  fellowshipLength: "",
  whySeekingCredential: "",
  godsCall: "",
  ministryPreparation: "",
  ministryEducation: "",
  familyAttitude: "",
  marital: { status: "single", previousMarriages: false, previousMarriagesExplanation: "" }
};

const STEP_LABELS = ["Contact", "Church & calling", "Family"] as const;

type SubmissionResponse = {
  displayId?: string;
  workflowState?: string;
  suggestedRegionCode?: string | null;
  additionalRedReviewRequired?: boolean;
  error?: string;
  errors?: string[];
};

export default function GettingAcquainted() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [regionContact, setRegionContact] = useState<RegionContact | null>(null);
  const suggested = useMemo(() => suggestRegionCode(form.address.state), [form.address.state]);
  const suggestedDistrict = useMemo(
    () => suggestDistrict({ regionCode: suggested, state: form.address.state }),
    [suggested, form.address.state]
  );

  useEffect(() => {
    let current = true;
    setRegionContact(null);
    if (!suggested) return () => { current = false; };
    void getLiveRegionContact(suggested)
      .then((contact) => { if (current) setRegionContact(contact); })
      .catch(() => { if (current) setRegionContact(null); });
    return () => { current = false; };
  }, [suggested]);

  function set(path: string, value: unknown) {
    setForm((prev) => {
      const next = structuredClone(prev) as Record<string, unknown>;
      const parts = path.split(".");
      let cur: Record<string, unknown> = next;
      for (let i = 0; i < parts.length - 1; i += 1) {
        cur = cur[parts[i]] as Record<string, unknown>;
      }
      cur[parts[parts.length - 1]] = value;
      return next as typeof empty;
    });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const payload = {
      ...form,
      pastor: { ...form.pastor, supportive: Boolean(form.pastor.supportive) }
    };
    const found = validateGettingAcquainted(payload);
    if (found.length) {
      setErrors(found);
      return;
    }

    setBusy(true);
    setErrors([]);

    try {
      const response = await fetch("/api/submit-getting-acquainted", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      let record: SubmissionResponse = {};
      try {
        record = (await response.json()) as SubmissionResponse;
      } catch {
        // Keep the generic error below if the server returns a non-JSON failure.
      }

      if (!response.ok) {
        const message =
          record.errors?.join(" ") ||
          record.error ||
          "We could not submit your application. Please try again.";
        throw new Error(message);
      }

      navigate("/received", { state: { submitted: true } });
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "Could not submit the application."]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap page-shell page-form">
      <header className="page-header">
        <p className="eyebrow">Step 1 of the pathway</p>
        <h1>Getting Acquainted</h1>
        <p className="lede">
          You do not need an account yet. After this form, your District Director reviews it within
          three business days, then the Regional Executive Director. If approved, we will invite you
          to continue.
        </p>
      </header>
      <div className="form-progress">
        <div className="progress" aria-hidden="true">
        <span className={step >= 0 ? "on" : ""} />
        <span className={step >= 1 ? "on" : ""} />
          <span className={step >= 2 ? "on" : ""} />
        </div>
        <div className="form-progress-copy"><span>Part {step + 1} of 3</span><strong>{STEP_LABELS[step]}</strong></div>
      </div>
      <form className="card" onSubmit={onSubmit}>
        {errors.length > 0 && (
          <div className="errors">
            {errors.map((err) => (
              <div key={err}>{err}</div>
            ))}
          </div>
        )}

        {step === 0 && (
          <>
            <p className="label">How we reach you</p>
            <div className="row">
              <div>
                <label>First name</label>
                <input value={form.firstName} onChange={(e) => set("firstName", e.target.value)} />
              </div>
              <div>
                <label>Last name</label>
                <input value={form.lastName} onChange={(e) => set("lastName", e.target.value)} />
              </div>
            </div>
            <label>Preferred name</label>
            <input value={form.preferredName} onChange={(e) => set("preferredName", e.target.value)} />
            <div className="row">
              <div>
                <label>Email</label>
                <input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
              </div>
              <div>
                <label>Phone Number</label>
                <PhoneInput value={form.phone} onChange={(value) => set("phone", value)} required />
              </div>
            </div>
            <label>Address</label>
            <input value={form.address.line1} onChange={(e) => set("address.line1", e.target.value)} />
            <div className="row">
              <div>
                <label>City</label>
                <input value={form.address.city} onChange={(e) => set("address.city", e.target.value)} />
              </div>
              <div>
                <label>State</label>
                <select value={form.address.state} onChange={(e) => set("address.state", e.target.value)}>
                  {US_STATES.map(([code, name]) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="row">
              <div>
                <label>ZIP</label>
                <input value={form.address.postalCode} onChange={(e) => set("address.postalCode", e.target.value)} />
              </div>
              <div>
                <label>Country of Birth</label>
                <select value={form.countryOfBirth} onChange={(e) => set("countryOfBirth", e.target.value)}>
                  {COUNTRIES.map((country) => (
                    <option key={country} value={country}>
                      {country}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="row">
              <div>
                <label>Date of Birth</label>
                <input type="date" value={form.dateOfBirth} onChange={(e) => set("dateOfBirth", e.target.value)} />
              </div>
            </div>
            <label>Region</label>
            <input
              readOnly
              value={suggested ? REGION_NAMES[suggested as keyof typeof REGION_NAMES] : "Not in a mapped Open Bible region yet"}
            />
            <p className="form-help">
              Region is assigned from your mailing state.
              {suggestedDistrict
                ? ` ${suggestedDistrict} is the suggested district; regional staff will confirm it.`
                : " Regional staff will confirm your district based on your location and church."}
            </p>
          </>
        )}

        {step === 1 && (
          <>
            <p className="label">Church and calling</p>
            <label>Church name</label>
            <input value={form.churchName} onChange={(e) => set("churchName", e.target.value)} />
            <div className="row">
              <div>
                <label>Pastor's Name</label>
                <input value={form.pastor.name} onChange={(e) => set("pastor.name", e.target.value)} />
              </div>
              <div>
                <label>Pastor's Phone Number</label>
                <PhoneInput value={form.pastor.phone} onChange={(value) => set("pastor.phone", value)} required />
              </div>
            </div>
            <label>Pastor's Email</label>
            <input type="email" value={form.pastor.email} onChange={(e) => set("pastor.email", e.target.value)} />
            <label>Is your pastor supportive of your pursuit of credentials?</label>
            <select
              value={String(form.pastor.supportive)}
              onChange={(e) => set("pastor.supportive", e.target.value === "true")}
            >
              <option value="true">Yes</option>
              <option value="false">No</option>
            </select>
            <label>How did you learn about Open Bible Churches?</label>
            <textarea value={form.howLearnedAboutOpenBible} onChange={(e) => set("howLearnedAboutOpenBible", e.target.value)} />
            <label>Why are you interested in Open Bible Churches?</label>
            <textarea value={form.whyInterested} onChange={(e) => set("whyInterested", e.target.value)} />
            <label>How long have you been in fellowship with Open Bible Churches?</label>
            <textarea value={form.fellowshipLength} onChange={(e) => set("fellowshipLength", e.target.value)} />
            <label>Why are you seeking a credential?</label>
            <textarea value={form.whySeekingCredential} onChange={(e) => set("whySeekingCredential", e.target.value)} />
            <label>Explain God’s call on your life.</label>
            <textarea value={form.godsCall} onChange={(e) => set("godsCall", e.target.value)} />
            <label>How have you prepared yourself for ministry?</label>
            <p className="form-help">Tell us about your ministry experience, mentoring, and opportunities to serve.</p>
            <textarea value={form.ministryPreparation} onChange={(e) => set("ministryPreparation", e.target.value)} />
            <label>What education or ministry training have you completed?</label>
            <p className="form-help">Include Bible college, INSTE, degrees, certificates, courses, or training in progress. If you have not started formal training, you can say so.</p>
            <textarea value={form.ministryEducation} onChange={(e) => set("ministryEducation", e.target.value)} />
            <label>What is your family’s attitude toward ministry?</label>
            <textarea value={form.familyAttitude} onChange={(e) => set("familyAttitude", e.target.value)} />
          </>
        )}

        {step === 2 && (
          <>
            <p className="label">Family</p>
            <label>I am:</label>
            <select value={form.marital.status} onChange={(e) => set("marital.status", e.target.value)}>
              <option value="single">Single</option>
              <option value="married">Married</option>
              <option value="widowed">Widowed</option>
              <option value="divorced">Divorced</option>
              <option value="other">Other</option>
            </select>
            {form.marital.status === "married" && (
              <>
                <label>Spouse's Name</label>
                <input value={form.spouseName} onChange={(e) => set("spouseName", e.target.value)} />
              </>
            )}
            <label>Do you have any previous marriages?</label>
            <select
              value={String(form.marital.previousMarriages)}
              onChange={(e) => set("marital.previousMarriages", e.target.value === "true")}
            >
              <option value="false">No</option>
              <option value="true">Yes</option>
            </select>
            {form.marital.previousMarriages && (
              <>
                <label>If yes, please briefly explain.</label>
                <textarea
                  value={form.marital.previousMarriagesExplanation}
                  onChange={(e) => set("marital.previousMarriagesExplanation", e.target.value)}
                />
                <p className="muted">
                  This is reviewed privately by credentialing staff and the Regional Executive
                  Director. It is not shown to every person later in the process.
                </p>
              </>
            )}
            <p className="muted">
              If you have questions, contact{" "}
              {regionContact ? (
                <>
                  {regionContact.displayName}
                  {regionContact.phone ? ` · ${regionContact.phone}` : ""}
                  {regionContact.email ? (
                    <>
                      {" · "}
                      <a href={`mailto:${regionContact.email}`}>{regionContact.email}</a>
                    </>
                  ) : null}
                  .
                </>
              ) : (
                "the Open Bible region for your mailing state."
              )}{" "}
              We are happy to serve you.
            </p>
          </>
        )}

        <div className="actions">
          {step > 0 && (
            <button type="button" className="btn btn-secondary" onClick={() => setStep((s) => s - 1)}>
              Back
            </button>
          )}
          {step < 2 && (
            <button type="button" className="btn btn-primary" onClick={() => setStep((s) => s + 1)}>
              Continue
            </button>
          )}
          {step === 2 && (
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? "Submitting…" : "Submit Getting Acquainted"}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
