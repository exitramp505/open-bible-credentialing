import { FormEvent, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  APPLICANT_MARRIAGE_CIRCUMSTANCES,
  SPOUSE_MARRIAGE_CIRCUMSTANCES,
  TRAINING_AREAS,
  buildGettingAcquaintedAnswers,
  validateGettingAcquainted
} from "@shared/getting-acquainted.js";
import { REGION_NAMES, suggestDistrict, suggestRegionCode } from "@shared/regions.js";
import { US_STATES } from "../lib/states";
import { DEMO_MODE } from "../lib/demo";
import { submitIntake } from "../lib/intake.js";
import { getRegionContact } from "../lib/regionContacts";
import { submitGettingAcquainted } from "../lib/store";

const EAST_DISTRICTS = ["Great Lakes", "Ind-Oh", "Mid-Oh", "Allegheny", "South", "Atlantic"];
const REGIONS = ["pacific", "mountain_plains", "central", "east", "southeast"] as const;

type MarriageHistory = {
  previousMarriages: boolean;
  previousMarriageDisposition: string;
  divorceCount: string;
  annulmentCount: string;
  circumstances: string[];
  circumstancesExplanation: string;
};

const blankHistory = (): MarriageHistory => ({
  previousMarriages: false,
  previousMarriageDisposition: "",
  divorceCount: "",
  annulmentCount: "",
  circumstances: [],
  circumstancesExplanation: ""
});

const empty = {
  firstName: "", middleName: "", lastName: "", preferredName: "", email: "", phone: "",
  address: { line1: "", line2: "", city: "", state: "OH", postalCode: "", country: "United States" },
  hintedRegionCode: "east", hintedDistrictName: "", countryOfBirth: "United States", dateOfBirth: "",
  trainingAreas: [] as string[], trainingDescription: "",
  churchName: "", churchDenomination: "",
  pastor: { name: "", phone: "", email: "", supportive: false },
  howLearnedAboutOpenBible: "", whyInterested: "", fellowshipLength: "", whySeekingCredential: "",
  godsCall: "", ministryPreparation: "", familyAttitude: "", additionalComments: "",
  marital: { status: "single", ...blankHistory() },
  spouse: { name: "", ...blankHistory() }
};

function MarriageHistoryFields({
  title, value, prefix, circumstances, set, toggle
}: {
  title: string;
  value: MarriageHistory;
  prefix: "marital" | "spouse";
  circumstances: string[];
  set: (path: string, value: unknown) => void;
  toggle: (path: string, value: string) => void;
}) {
  return (
    <>
      <label>{title}</label>
      <select value={String(value.previousMarriages)} onChange={(e) => set(`${prefix}.previousMarriages`, e.target.value === "true")}>
        <option value="false">No</option>
        <option value="true">Yes</option>
      </select>
      {value.previousMarriages && (
        <div className="inset">
          <label>Please Explain</label>
          <select value={value.previousMarriageDisposition} onChange={(e) => set(`${prefix}.previousMarriageDisposition`, e.target.value)}>
            <option value="">Select one</option>
            <option value="divorce">Divorce</option>
            <option value="annulled">Annulled</option>
            <option value="widowed">Widowed</option>
          </select>
          {value.previousMarriageDisposition === "divorce" && (
            <>
              <label># of Divorces</label>
              <input type="number" min="1" value={value.divorceCount} onChange={(e) => set(`${prefix}.divorceCount`, e.target.value)} />
            </>
          )}
          {value.previousMarriageDisposition === "annulled" && (
            <>
              <label># of Annulments</label>
              <input type="number" min="1" value={value.annulmentCount} onChange={(e) => set(`${prefix}.annulmentCount`, e.target.value)} />
            </>
          )}
          {["divorce", "annulled"].includes(value.previousMarriageDisposition) && (
            <>
              <fieldset>
                <legend>Circumstance(s) of divorce(s) or annulments</legend>
                {circumstances.map((option) => (
                  <label className="check" key={option}>
                    <input type="checkbox" checked={value.circumstances.includes(option)}
                      onChange={() => toggle(`${prefix}.circumstances`, option)} />
                    <span>{option}</span>
                  </label>
                ))}
              </fieldset>
              {value.circumstances.includes("Other") && (
                <>
                  <label>Please explain.</label>
                  <textarea value={value.circumstancesExplanation}
                    onChange={(e) => set(`${prefix}.circumstancesExplanation`, e.target.value)} />
                </>
              )}
            </>
          )}
          <p className="muted">This information is restricted to credentialing staff and the Regional Executive Director.</p>
        </div>
      )}
    </>
  );
}

export default function GettingAcquainted() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [website, setWebsite] = useState("");
  const pending = useRef(false);
  const submissionKey = useRef(crypto.randomUUID());
  const stateRegion = useMemo(() => suggestRegionCode(form.address.state), [form.address.state]);
  const stateDistrict = useMemo(
    () => suggestDistrict({ regionCode: stateRegion, state: form.address.state }),
    [stateRegion, form.address.state]
  );
  const regionContact = useMemo(() => getRegionContact(form.hintedRegionCode || stateRegion), [form.hintedRegionCode, stateRegion]);

  function set(path: string, value: unknown) {
    setForm((prev) => {
      const next = structuredClone(prev) as Record<string, unknown>;
      const parts = path.split(".");
      let current = next;
      for (let index = 0; index < parts.length - 1; index += 1) current = current[parts[index]] as Record<string, unknown>;
      current[parts.at(-1)!] = value;
      return next as typeof empty;
    });
  }

  function toggle(path: string, value: string) {
    const current = path === "trainingAreas"
      ? form.trainingAreas
      : path === "marital.circumstances" ? form.marital.circumstances : form.spouse.circumstances;
    set(path, current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
  }

  function nextStep() {
    setErrors([]);
    setStep((current) => Math.min(2, current + 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    const found = validateGettingAcquainted(form);
    if (found.length) { setErrors(found); return; }
    pending.current = true;
    setBusy(true);
    setErrors([]);
    const answers = buildGettingAcquaintedAnswers(form);
    try {
      if (DEMO_MODE) {
        const record = submitGettingAcquainted(answers);
        navigate("/received", { state: { displayId: record.displayId, demo: true, message: "Demo only. Nothing was sent to regional staff." } });
      } else {
        navigate("/received", { state: await submitIntake({ ...answers, website }, submissionKey.current) });
      }
    } catch (error) {
      setErrors([error instanceof Error ? error.message : "Could not save the application."]);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="wrap">
      <p className="eyebrow">Step 1 of the pathway</p>
      <h1>Getting Acquainted</h1>
      <p className="lede">You do not need an account yet. Regional staff will confirm routing before district and regional review.</p>
      <div className="progress" aria-hidden="true">
        {[0, 1, 2].map((number) => <span key={number} className={step >= number ? "on" : ""} />)}
      </div>
      {DEMO_MODE && <p className="errors">Local demo — use fictional information only.</p>}
      <form className="card" onSubmit={onSubmit}>
        <div hidden aria-hidden="true">
          <input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>
        {errors.length > 0 && <div className="errors">{errors.map((error) => <div key={error}>{error}</div>)}</div>}

        {step === 0 && (
          <>
            <p className="label">About you</p>
            <div className="row">
              <div><label>First Name</label><input value={form.firstName} onChange={(e) => set("firstName", e.target.value)} /></div>
              <div><label>Middle Name</label><input value={form.middleName} onChange={(e) => set("middleName", e.target.value)} /></div>
              <div><label>Last Name</label><input value={form.lastName} onChange={(e) => set("lastName", e.target.value)} /></div>
            </div>
            <label>Preferred Name</label><input value={form.preferredName} onChange={(e) => set("preferredName", e.target.value)} />
            <div className="row">
              <div><label>Email</label><input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} /></div>
              <div><label>Phone Number</label><input value={form.phone} onChange={(e) => set("phone", e.target.value)} /></div>
            </div>
            <label>Street Address</label><input value={form.address.line1} onChange={(e) => set("address.line1", e.target.value)} />
            <label>Street Address Line 2</label><input value={form.address.line2} onChange={(e) => set("address.line2", e.target.value)} />
            <div className="row">
              <div><label>City</label><input value={form.address.city} onChange={(e) => set("address.city", e.target.value)} /></div>
              <div><label>State</label><select value={form.address.state} onChange={(e) => set("address.state", e.target.value)}>
                {US_STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </select></div>
              <div><label>Postal / ZIP Code</label><input value={form.address.postalCode} onChange={(e) => set("address.postalCode", e.target.value)} /></div>
            </div>
            <div className="row">
              <div><label>Country of Birth</label><input value={form.countryOfBirth} onChange={(e) => set("countryOfBirth", e.target.value)} /></div>
              <div><label>Date of Birth</label><input type="date" value={form.dateOfBirth} onChange={(e) => set("dateOfBirth", e.target.value)} /></div>
            </div>
            <label>Please select your region</label>
            <select value={form.hintedRegionCode} onChange={(e) => { set("hintedRegionCode", e.target.value); set("hintedDistrictName", ""); }}>
              {REGIONS.map((code) => <option key={code} value={code}>{REGION_NAMES[code]}</option>)}
            </select>
            {form.hintedRegionCode === "east" && (
              <><label>Please select your district</label><select value={form.hintedDistrictName} onChange={(e) => set("hintedDistrictName", e.target.value)}>
                <option value="">Select one</option>{EAST_DISTRICTS.map((district) => <option key={district}>{district}</option>)}
              </select></>
            )}
            <p className="muted">These are routing hints. Staff make the authoritative assignment.
              {stateRegion && stateRegion !== form.hintedRegionCode ? ` Your mailing state normally maps to ${REGION_NAMES[stateRegion as keyof typeof REGION_NAMES]}.` : ""}
              {stateDistrict ? ` Suggested district from state: ${stateDistrict}.` : ""}
            </p>
            <fieldset><legend>Select any areas where you have formal training or demonstrated competency.</legend>
              {TRAINING_AREAS.map((area) => <label className="check" key={area}>
                <input type="checkbox" checked={form.trainingAreas.includes(area)} onChange={() => toggle("trainingAreas", area)} /><span>{area}</span>
              </label>)}
            </fieldset>
            <label>Describe the training, education, or ministry experience that has prepared you for credentialed ministry.</label>
            <textarea value={form.trainingDescription} onChange={(e) => set("trainingDescription", e.target.value)} />
            <p className="muted">Include where it occurred and the length of training or experience.</p>
          </>
        )}

        {step === 1 && (
          <>
            <p className="label">Family and marriage history</p>
            <label>I am:</label>
            <select value={form.marital.status} onChange={(e) => set("marital.status", e.target.value)}>
              <option value="single">Single</option><option value="married">Married</option>
            </select>
            {form.marital.status === "married" && (
              <>
                <label>Spouse's Name</label><input value={form.spouse.name} onChange={(e) => set("spouse.name", e.target.value)} />
                <MarriageHistoryFields title="Does your spouse have any previous marriages?" value={form.spouse}
                  prefix="spouse" circumstances={SPOUSE_MARRIAGE_CIRCUMSTANCES} set={set} toggle={toggle} />
              </>
            )}
            <MarriageHistoryFields title="Do you have any previous marriages?" value={form.marital}
              prefix="marital" circumstances={APPLICANT_MARRIAGE_CIRCUMSTANCES} set={set} toggle={toggle} />
          </>
        )}

        {step === 2 && (
          <>
            <p className="label">Church and calling</p>
            <label>Church Name</label><input value={form.churchName} onChange={(e) => set("churchName", e.target.value)} />
            <label>Church Denomination</label><input value={form.churchDenomination} onChange={(e) => set("churchDenomination", e.target.value)} />
            <div className="row">
              <div><label>Pastor's Name</label><input value={form.pastor.name} onChange={(e) => set("pastor.name", e.target.value)} /></div>
              <div><label>Pastor's Phone Number</label><input value={form.pastor.phone} onChange={(e) => set("pastor.phone", e.target.value)} /></div>
            </div>
            <label>Pastor's Email</label><input type="email" value={form.pastor.email} onChange={(e) => set("pastor.email", e.target.value)} />
            <label>Is your pastor supportive of your pursuit of credentials?</label>
            <select value={String(form.pastor.supportive)} onChange={(e) => set("pastor.supportive", e.target.value === "true")}>
              <option value="false">No</option><option value="true">Yes</option>
            </select>
            <label>How did you learn about Open Bible Churches?</label><textarea value={form.howLearnedAboutOpenBible} onChange={(e) => set("howLearnedAboutOpenBible", e.target.value)} />
            <label>Why are you interested in Open Bible Churches?</label><textarea value={form.whyInterested} onChange={(e) => set("whyInterested", e.target.value)} />
            <label>How long have you been in fellowship with Open Bible Churches?</label><textarea value={form.fellowshipLength} onChange={(e) => set("fellowshipLength", e.target.value)} />
            <label>Why are you seeking a credential?</label><textarea value={form.whySeekingCredential} onChange={(e) => set("whySeekingCredential", e.target.value)} />
            <label>Explain God’s call on your life.</label><textarea value={form.godsCall} onChange={(e) => set("godsCall", e.target.value)} />
            <label>How have you prepared yourself for ministry?</label><textarea value={form.ministryPreparation} onChange={(e) => set("ministryPreparation", e.target.value)} />
            <label>What is your family’s attitude toward ministry?</label><textarea value={form.familyAttitude} onChange={(e) => set("familyAttitude", e.target.value)} />
            <label>Additional Comments</label><textarea value={form.additionalComments} onChange={(e) => set("additionalComments", e.target.value)} />
            <p className="muted">If you have questions, contact {regionContact ? <>
              {regionContact.displayName}{regionContact.phone ? ` · ${regionContact.phone}` : ""}
              {regionContact.email ? <>{" · "}<a href={`mailto:${regionContact.email}`}>{regionContact.email}</a></> : null}.
            </> : "the Open Bible region you selected."} We are happy to serve you.</p>
          </>
        )}

        <div className="actions">
          {step > 0 && <button type="button" className="btn btn-secondary" onClick={() => setStep((current) => current - 1)}>Back</button>}
          {step < 2 && <button type="button" className="btn btn-primary" onClick={nextStep}>Continue</button>}
          {step === 2 && <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Submitting…" : "Submit Getting Acquainted"}</button>}
        </div>
      </form>
    </div>
  );
}
