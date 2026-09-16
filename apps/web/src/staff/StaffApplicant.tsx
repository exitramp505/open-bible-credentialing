import { FormEvent, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import {
  HOLD_STATES,
  JOURNEY_STAGES,
  STATE_LABELS,
  credentialTypeLabel,
  nextOwner,
  progress,
  stageColumnFor
} from "@shared/pathway.js";

const LABELS = STATE_LABELS as Record<string, string>;
import { canActForLeadership, canFullyManage, getSession, isStaff, roleLabel, type SessionUser } from "../lib/session";
import {
  addNote,
  assignDistrict,
  getApplication,
  regionLabel,
  resendInvite,
  setRequirementStatus,
  transitionApplication,
  visibleAnswersForRole,
  type LocalApplication,
  type Requirement
} from "../lib/store";
import StepChecklist from "./StepChecklist";
import DistrictField from "./DistrictField";
import { formatStamp } from "../lib/format";
import { personDisplayName } from "@shared/getting-acquainted.js";
import { inviteStatus } from "@shared/invites.js";
import { inviteUrlFor, sendPathwayInvite } from "../lib/mail";

type Action = { action: string; label: string; needsDistrict?: boolean; danger?: boolean; quiet?: boolean };

function nameOf(row: LocalApplication) {
  return personDisplayName(row.answers);
}

function actionsFor(row: LocalApplication, user: SessionUser): Action[] {
  const items: Action[] = [];
  const manage = canFullyManage(user);

  if (manage && row.workflowState === "awaiting_routing") {
    items.push({ action: "confirm_routing_to_district", label: "Send to District Director", needsDistrict: true });
    if (row.exceptionStatus === "additional_red_review_required") {
      items.push({
        action: "confirm_routing_with_exception",
        label: "Send to RED exception review",
        needsDistrict: true
      });
    }
    items.push({ action: "cm_decline_intake", label: "Decline", danger: true });
  }
  if (
    (user.role === "district_director" || canActForLeadership(user)) &&
    row.workflowState === "awaiting_district_review"
  ) {
    items.push({
      action: "dd_approve_intake",
      label: user.role === "district_director" ? "Approve Getting Acquainted" : "Approve Getting Acquainted (for DD)"
    });
    items.push({ action: "dd_decline_intake", label: "Decline Getting Acquainted", danger: true });
  }
  if (
    (user.role === "red" || canActForLeadership(user)) &&
    (row.workflowState === "awaiting_red_review" || row.workflowState === "red_exception_review")
  ) {
    items.push({
      action: "red_approve_intake",
      label: user.role === "red" ? "Approve after District Director" : "Approve after DD (for RED)"
    });
    items.push({ action: "red_decline_intake", label: "Decline", danger: true });
  }
  if (manage && row.workflowState === "active_pathway") {
    items.push({ action: "submit_pathway_for_review", label: "Pathway complete → staff packet" });
    items.push({ action: "place_on_hold", label: "Place on hold", quiet: true });
  }
  if (manage && row.workflowState === "on_hold") {
    items.push({ action: "resume_from_hold", label: "Resume" });
  }
  if (manage && row.workflowState === "awaiting_staff_review") {
    items.push({ action: "packet_ready_for_background", label: "Packet ready → background check" });
  }
  if (manage && row.workflowState === "background_check") {
    items.push({ action: "background_complete", label: "Background complete → interview" });
  }
  if (manage && row.workflowState === "ready_for_interview") {
    items.push({ action: "schedule_interview", label: "Schedule interview" });
  }
  if (manage && row.workflowState === "interview_scheduled") {
    items.push({ action: "complete_interview", label: "Interview complete → board" });
  }
  if ((user.role === "red" || manage) && row.workflowState === "awaiting_regional_board") {
    items.push({ action: "board_approve", label: "Board approves → National" });
    items.push({ action: "board_deny", label: "Board denies", danger: true });
  }
  if (manage && row.workflowState === "awaiting_national") {
    items.push({ action: "national_approve", label: "Record National approval" });
    items.push({ action: "national_more_info", label: "National requested more info", quiet: true });
  }
  if (manage && row.workflowState === "approved") {
    items.push({ action: "issue_credential", label: "Issue credential" });
  }
  return items;
}



function Field({ label, value }: { label: string; value: unknown }) {
  const text = value === true ? "Yes" : value === false ? "No" : String(value || "").trim();
  if (!text) return null;
  return (
    <div className="file-block">
      <p className="label">{label}</p>
      <p>{text}</p>
    </div>
  );
}

function prettyStatus(value: unknown) {
  const text = String(value || "").trim();
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function FilePanel({
  answers,
  applicationForm
}: {
  answers: Record<string, unknown>;
  applicationForm: Record<string, string>;
}) {
  const marital = (answers.marital || {}) as Record<string, unknown>;
  const pastor = (answers.pastor || {}) as Record<string, unknown>;

  return (
    <div className="file-panel">
      <section>
        <h3>Call and preparation</h3>
        <Field label="God's call" value={answers.godsCall} />
        <Field label="Why seeking a credential" value={answers.whySeekingCredential} />
        <Field label="Ministry preparation" value={answers.ministryPreparation} />
        <Field label="Family attitude toward ministry" value={answers.familyAttitude} />
      </section>
      <section>
        <h3>Church and Open Bible</h3>
        <Field label="Church" value={answers.churchName} />
        <Field label="Pastor" value={pastor.name} />
        <Field label="Pastor email" value={pastor.email} />
        <Field label="Pastor supportive" value={pastor.supportive} />
        <Field label="How they learned about Open Bible" value={answers.howLearnedAboutOpenBible} />
        <Field label="Why interested" value={answers.whyInterested} />
        <Field label="Fellowship" value={answers.fellowshipLength} />
      </section>
      <section>
        <h3>Family</h3>
        <Field label="Marital status" value={prettyStatus(marital.status)} />
        <Field label="Spouse" value={answers.spouseName} />
        {marital.previousMarriages === true && (
          <Field label="Previous marriages" value={marital.previousMarriagesExplanation || "Yes"} />
        )}
      </section>
      <section>
        <h3>Identity</h3>
        <Field label="First name" value={answers.firstName} />
        <Field label="Last name" value={answers.lastName} />
        {String(answers.preferredName || "") && (
          <Field label="Preferred name" value={answers.preferredName} />
        )}
        {!answers.firstName && !answers.lastName && <Field label="Name" value={answers.legalName} />}
        <Field label="Date of birth" value={answers.dateOfBirth} />
        <Field label="Country of birth" value={answers.countryOfBirth} />
      </section>
      {Object.keys(applicationForm).length > 0 && (
        <section>
          <h3>Full application</h3>
          {Object.entries(applicationForm).map(([key, value]) => (
            <Field key={key} label={key} value={value} />
          ))}
        </section>
      )}
    </div>
  );
}

export default function StaffApplicant() {
  const { id } = useParams();
  const session = getSession();
  const [row, setRow] = useState(() => (id ? getApplication(id, session) : undefined));
  const [districtName, setDistrictName] = useState(row?.districtName || "");
  const [actionNote, setActionNote] = useState("");
  const [journalNote, setJournalNote] = useState("");
  const [error, setError] = useState("");
  const [jumpTo, setJumpTo] = useState({ stage: "", token: 0 });
  const [credentialPick, setCredentialPick] = useState(
    row?.credentialType && row.credentialType !== "unassigned" ? row.credentialType : ""
  );
  const [inviteNotice, setInviteNotice] = useState("");

  if (!isStaff(session) || !session) return <Navigate to="/login" replace />;
  if (!row) {
    return (
      <div className="wrap">
        <p>Applicant not found, or not in your region/district.</p>
        <Link to="/staff">Back to applicants</Link>
      </div>
    );
  }

  const answers = visibleAnswersForRole(row, session.role) as Record<string, unknown>;
  const address = (answers.address || {}) as Record<string, string>;
  const pastor = (answers.pastor || {}) as Record<string, unknown>;
  const stats = progress(row.requirements);
  const remaining = stats.remaining as Requirement[];
  const actions = actionsFor(row, session);
  const manage = canFullyManage(session);
  const canNote = manage || session.role === "red" || session.role === "district_director";
  const cityLine = [address.city, address.state, address.postalCode].filter(Boolean).join(", ");
  const held = HOLD_STATES.includes(row.workflowState);

  function refresh(next: LocalApplication) {
    setRow({ ...next, requirements: [...next.requirements], notes: [...next.notes], history: [...next.history] });
  }

  async function run(action: string, needsDistrict?: boolean, danger?: boolean) {
    setError("");
    setInviteNotice("");
    try {
      if (needsDistrict && !districtName.trim()) {
        setError("Assign a district before sending this to a District Director.");
        return;
      }
      if (action === "red_approve_intake" && !credentialPick) {
        setError("Set the credential type before you approve.");
        return;
      }
      if (danger && !actionNote.trim()) {
        setError("Add a short note so the file shows why.");
        return;
      }
      const next = transitionApplication(row.id, action, session.email, {
        districtName: districtName.trim() || undefined,
        note: actionNote.trim() || undefined,
        credentialType: credentialPick || undefined
      });
      refresh(next);
      setActionNote("");
      if (action === "red_approve_intake" && next.inviteToken) {
        const mail = await sendPathwayInvite(next);
        setInviteNotice(
          mail.sent
            ? `Invite email sent to ${mail.email}.`
            : `Invite is ready for ${mail.email}. Email was not sent (${mail.reason}). Copy the link on this step.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update.");
    }
  }

  function saveDistrict(event: FormEvent) {
    event.preventDefault();
    if (!districtName.trim()) {
      setError("Choose a district.");
      return;
    }
    try {
      refresh(assignDistrict(row.id, districtName.trim(), session.email));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign district.");
    }
  }

  function mark(item: Requirement, status: string) {
    try {
      refresh(setRequirementStatus(row.id, item.key, status, session.email));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update requirement.");
    }
  }

  function saveNote(event: FormEvent) {
    event.preventDefault();
    if (!journalNote.trim()) return;
    refresh(addNote(row.id, session.email, journalNote.trim()));
    setJournalNote("");
  }

  function saveStepNote() {
    if (!actionNote.trim()) {
      setError("Write a note first.");
      return;
    }
    try {
      refresh(addNote(row.id, session.email, actionNote.trim(), stageColumnFor(row)));
      setActionNote("");
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save note.");
    }
  }

  const currentStage = stageColumnFor(row);

  async function sendInviteAgain() {
    setError("");
    try {
      const next = resendInvite(row.id, session.email);
      refresh(next);
      const mail = await sendPathwayInvite(next);
      setInviteNotice(
        mail.sent
          ? `Invite email sent again to ${mail.email}.`
          : `New invite link is ready for ${mail.email}. Email was not sent (${mail.reason}). Copy the link below.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend invite.");
    }
  }

  const stageWork = (
    <div className="stage-work">
      {row.workflowState === "invited" && (
        <div className="invite-panel">
          <p className="label">Applicant invite</p>
          <p className="muted">
            Waiting for {row.invitedEmail || "the applicant"} to create an account from their invite
            link. That account attaches to this file.
          </p>
          {inviteStatus(row) === "expired" && (
            <div className="errors">This invite has expired. Send it again.</div>
          )}
          {row.inviteToken && (
            <>
              <label>Invite link</label>
              <input readOnly value={inviteUrlFor(row.inviteToken)} />
              <div className="now-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => navigator.clipboard.writeText(inviteUrlFor(row.inviteToken || ""))}
                >
                  Copy invite link
                </button>
                {(manage || session.role === "red") && (
                  <button type="button" className="btn btn-secondary" onClick={() => void sendInviteAgain()}>
                    Resend invite
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
      {inviteNotice && <div className="ok">{inviteNotice}</div>}
      {manage && (row.workflowState === "awaiting_routing" || currentStage === "intake" || !row.districtName) && (
        <form className="now-district" onSubmit={saveDistrict}>
          <label htmlFor="district-name">District</label>
          <div className="now-district-row">
            <DistrictField
              id="district-name"
              regionCode={row.regionCode}
              state={address.state}
              value={districtName}
              onChange={setDistrictName}
            />
            <button className="btn btn-secondary" type="submit">
              Save
            </button>
          </div>
        </form>
      )}

      {(currentStage === "district" || currentStage === "red") && (
        <button
          type="button"
          className="link"
          onClick={() => setJumpTo((prev) => ({ stage: "intake", token: prev.token + 1 }))}
        >
          Read Getting Acquainted in Intake
        </button>
      )}

      {currentStage === "red" && (session.role === "red" || canActForLeadership(session)) && (
        <div className="now-district">
          <label htmlFor="credential-type">Credential type</label>
          <select id="credential-type" value={credentialPick} onChange={(e) => setCredentialPick(e.target.value)}>
            <option value="">Select the credential</option>
            <option value="ministerial_license">Ministerial License</option>
            <option value="certified_ministerial_license">Certified Ministerial License</option>
            <option value="specialized_ministerial_license">Specialized Ministerial License</option>
            <option value="ordination">Ordination</option>
          </select>
          <p className="muted now-hint">The applicant does not choose this. The RED sets it at approval.</p>
        </div>
      )}

      {error && <div className="errors">{error}</div>}

      {(actions.length > 0 || canNote) && (
        <>
          <label htmlFor="action-note">Note for this step</label>
          <textarea
            id="action-note"
            value={actionNote}
            onChange={(e) => setActionNote(e.target.value)}
            placeholder="This stays on this step and in Staff notes."
          />
          {remaining.length > 0 && actions.some((item) => item.action === "submit_pathway_for_review") && (
            <p className="muted now-hint">
              Required items are still open. Finish them in the pathway, or advance if you mean to.
            </p>
          )}
          {actions.length > 0 && (
            <div className="now-actions">
              {actions.map((item) => (
                <button
                  key={item.action}
                  type="button"
                  className={item.danger || item.quiet ? "btn btn-secondary" : "btn btn-primary"}
                  onClick={() => run(item.action, item.needsDistrict, item.danger)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
          {canNote && (
            <button type="button" className="link" onClick={saveStepNote}>
              Save note on this step
            </button>
          )}
        </>
      )}

      {actions.length === 0 && session.role === "regional_administrator" && (
        <p className="muted">You can read the file. Regional staff take the actions.</p>
      )}
      {actions.length === 0 && session.role === "district_director" && (
        <p className="muted">Nothing for the District Director on this file right now.</p>
      )}
      {actions.length === 0 && session.role === "red" && !held && row.workflowState !== "credentialed" && (
        <p className="muted">Nothing for the RED on this file right now.</p>
      )}
    </div>
  );

  return (
    <div className="wrap staff-wrap manage-page">
      <p className="manage-back">
        <Link to="/staff">← Applicants</Link>
      </p>

      <header className="manage-id">
        <div>
          <p className="eyebrow">
            {roleLabel(session)} · {row.displayId}
          </p>
          <h1>{nameOf(row)}</h1>
          <p className="manage-meta">
            {regionLabel(row.regionCode)}
            {row.districtName ? ` · ${row.districtName}` : " · District not assigned"}
            {` · ${credentialTypeLabel(row.credentialType)}`}
            {` · ${stats.done}/${stats.total} complete`}
          </p>
          <p className="manage-facts">
            <span>{String(answers.email || "No email")}</span>
            <span>{String(answers.phone || "No phone")}</span>
            <span>{cityLine || "No city"}</span>
            <span>
              {String(answers.churchName || "No church")}
              {pastor.name ? ` · ${String(pastor.name)}` : ""}
            </span>
          </p>
        </div>
        <div className="manage-flags">
          {row.exceptionStatus === "additional_red_review_required" && (
            <span className="pill warn">Additional RED review</span>
          )}
          {pastor.supportive === false && <span className="pill warn">Pastor not marked supportive</span>}
          {!row.districtName && <span className="pill warn">No district</span>}
          {held && <span className="pill warn">{LABELS[row.workflowState]}</span>}
        </div>
      </header>

      <button
        type="button"
        className={`now-jump ${held ? "held" : ""}`}
        onClick={() => setJumpTo((prev) => ({ stage: currentStage, token: prev.token + 1 }))}
      >
        <span className="label">Do this now</span>
        <strong>
          {JOURNEY_STAGES.find((col) => col.id === currentStage)?.label || currentStage} · {LABELS[row.workflowState]}
        </strong>
        <span className="muted">{nextOwner(row)}</span>
        <span className="now-jump-go">Go to this step →</span>
      </button>

      <div className="manage-main">
        <section className="card journey-card">
          <div className="journey-head">
            <div>
              <p className="label">Pathway</p>
              <p className="muted">
                {stats.done} of {stats.total} required items complete.
              </p>
            </div>
          </div>
          <StepChecklist
            key={row.workflowState}
            row={row}
            manage={manage}
            onMark={mark}
            stageWork={stageWork}
            jumpTo={jumpTo}
            intakeForm={<FilePanel answers={answers} applicationForm={row.applicationForm} />}
            openIntakeForm={jumpTo.stage === "intake" && jumpTo.token > 0}
          />
        </section>

        <section className="card notes-card">
          <p className="label">Staff notes</p>
          {row.notes.length === 0 && <p className="muted">No staff notes yet.</p>}
          <ul className="note-list">
            {row.notes.map((item) => {
              const stageName = item.stage
                ? JOURNEY_STAGES.find((col) => col.id === item.stage)?.label || item.stage
                : null;
              return (
                <li key={item.id}>
                  <div className="note-meta">
                    <span>{item.actor}</span>
                    {stageName ? <span className="note-on">On {stageName}</span> : <span className="note-on file">File</span>}
                    <time dateTime={item.at}>{formatStamp(item.at)}</time>
                  </div>
                  <p>{item.body}</p>
                </li>
              );
            })}
          </ul>
          {canNote && (
            <form onSubmit={saveNote}>
              <label htmlFor="journal-note">Add a file note</label>
              <textarea
                id="journal-note"
                value={journalNote}
                onChange={(e) => setJournalNote(e.target.value)}
                placeholder="General note on the file, not tied to one step."
              />
              <button className="btn btn-secondary" type="submit">
                Save note
              </button>
            </form>
          )}
        </section>

        <details className="card history-card">
          <summary>History ({row.history.length})</summary>
          {row.history
            .slice()
            .reverse()
            .map((event, index) => (
              <p key={`${event.at}-${index}`} className="muted history-line">
                {formatStamp(event.at)} — {event.action.replaceAll("_", " ")} ({event.actor})
                {event.note ? ` — ${event.note}` : ""}
              </p>
            ))}
        </details>
      </div>
    </div>
  );
}
