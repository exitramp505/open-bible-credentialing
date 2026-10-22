import { useEffect, useState, type FormEvent } from "react";
import {
  DEFAULT_INVITATION_BODY,
  DEFAULT_INVITATION_SUBJECT,
  INVITATION_VARIABLES,
  pathwayInviteMessage
} from "@shared/invites.js";
import {
  getStaffInvitationTemplates,
  saveStaffInvitationTemplate,
  type StaffInvitationTemplate
} from "../lib/invitationTemplates";

export default function RegionalInvitationEmailSettings() {
  const [rows, setRows] = useState<StaffInvitationTemplate[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [subject, setSubject] = useState(DEFAULT_INVITATION_SUBJECT);
  const [body, setBody] = useState(DEFAULT_INVITATION_BODY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void getStaffInvitationTemplates()
      .then((next) => {
        if (!active) return;
        setRows(next);
        if (next.length) {
          setSelectedId(next[0].regionId);
          setSubject(next[0].subject);
          setBody(next[0].body);
        }
      })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "Could not load regional email templates."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function selectRegion(id: string) {
    const selected = rows.find((row) => row.regionId === id);
    if (!selected) return;
    setSelectedId(id);
    setSubject(selected.subject);
    setBody(selected.body);
    setError("");
    setNotice("");
  }

  const current = rows.find((row) => row.regionId === selectedId);
  const preview = pathwayInviteMessage({
    firstName: "Jordan",
    regionName: current?.regionName || "Open Bible Churches",
    replyEmail: current?.replyEmail || "your regional credentialing office",
    inviteUrl: "https://open-bible-credentialing.netlify.app/invite/example",
    subjectTemplate: subject,
    bodyTemplate: body
  });

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!current) return;
    setError("");
    setNotice("");
    setSaving(true);
    try {
      await saveStaffInvitationTemplate({ regionId: current.regionId, subject, body });
      const refreshed = await getStaffInvitationTemplates();
      setRows(refreshed);
      const updated = refreshed.find((row) => row.regionId === selectedId);
      if (updated) {
        setSubject(updated.subject);
        setBody(updated.body);
      }
      setNotice("Welcome email saved. Future applicant invitations from this Region will use these words.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save welcome email.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="muted">Loading welcome email settings…</p>;
  if (!current) return <div className="errors">{error || "No regional email templates are available to your account."}</div>;

  return (
    <div className="settings-panel-stack">
      <div className="settings-section-heading">
        <div>
          <p className="label">Regional communication</p>
          <h2>Applicant welcome email</h2>
          <p className="muted">
            Personalize the invitation sent after the Regional Executive Director approves an applicant.
            Each Region controls only its own email wording.
          </p>
        </div>
      </div>

      {rows.length > 1 && <div className="settings-region-selector">
        {rows.map((row) => <button type="button" key={row.regionId}
          className={selectedId === row.regionId ? "on" : ""}
          onClick={() => selectRegion(row.regionId)}>
          {row.regionName.replace(/^Open Bible /,"")}
        </button>)}
      </div>}

      <form className="settings-section-card" onSubmit={(event) => void save(event)}>
        <div className="settings-section-heading"><div>
          <p className="label">{current.regionName}</p>
          <h3>Welcome message</h3>
          <p className="muted">The secure account-creation button, link and 14-day expiration notice are added automatically.</p>
        </div></div>
        {error && <div className="errors" role="alert">{error}</div>}
        {notice && <div className="ok" role="status">{notice}</div>}
        <label htmlFor="welcome-email-subject">Email subject</label>
        <input id="welcome-email-subject" value={subject} onChange={(event) => setSubject(event.target.value)}
          maxLength={160} required />
        <label htmlFor="welcome-email-body">Email message</label>
        <textarea id="welcome-email-body" className="regional-email-body" rows={15} value={body}
          onChange={(event) => setBody(event.target.value)} maxLength={5000} required />
        <p className="muted regional-email-help">
          Personalization: {INVITATION_VARIABLES.map((name) => `{${name}}`).join(", ")}.
          The applicant's first name, your Region's name, and the regional reply address will be filled in automatically.
          The message is plain text; the system adds the branded email design.
        </p>
        <div className="actions">
          <button className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : "Save welcome email"}</button>
          <button type="button" className="btn btn-secondary" disabled={saving}
            onClick={() => { setSubject(DEFAULT_INVITATION_SUBJECT); setBody(DEFAULT_INVITATION_BODY); setError(""); setNotice("Default text restored in the editor. Choose Save to apply it."); }}>
            Restore default wording
          </button>
        </div>
      </form>

      <section className="settings-section-card" aria-label="Applicant welcome email preview">
        <div className="settings-section-heading"><div><p className="label">Preview</p><h3>What your applicant will receive</h3></div></div>
        <div className="regional-email-preview">
          <p className="eyebrow">{current.regionName} · Credentialing</p>
          <strong>{preview.subject}</strong>
          <div className="regional-email-preview-body">{preview.text.split("\n\nCreate your credentialing account:")[0]}</div>
          <span className="regional-email-preview-button">Begin My Credentialing Pathway</span>
          <p className="muted">A secure personal link is included automatically and expires in 14 days.</p>
        </div>
        <p className="muted regional-email-help">
          This is a preview only. Changes here do not alter staff sign-in links or password-reset emails,
          which are managed separately by Supabase Authentication.
        </p>
      </section>
    </div>
  );
}
