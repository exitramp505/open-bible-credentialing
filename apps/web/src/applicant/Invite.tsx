import { FormEvent, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { inviteStatus } from "@shared/invites.js";
import { personDisplayName } from "@shared/getting-acquainted.js";
import { credentialTypeLabel } from "@shared/pathway.js";
import { claimInviteWithAccount, getApplicationByInviteToken, regionLabel } from "../lib/store";
import { getSession, signIn } from "../lib/session";

export default function Invite() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const session = getSession();
  const application = useMemo(() => getApplicationByInviteToken(token), [token]);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (session?.role === "applicant" && session.applicationId) {
    return <Navigate to="/me" replace />;
  }

  if (!application) {
    return (
      <div className="wrap">
        <p className="eyebrow">Invite</p>
        <h1>This invite link is not valid.</h1>
        <p className="muted">Ask your regional office to send the invitation again.</p>
        <Link to="/login">Sign in</Link>
      </div>
    );
  }

  const status = inviteStatus(application);
  const email = String(application.invitedEmail || (application.answers as { email?: string }).email || "");
  const name = personDisplayName(application.answers);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Those passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const { account } = claimInviteWithAccount(token, password);
      signIn(account.email, password);
      navigate("/me");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the account.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap">
      <p className="eyebrow">Pathway invitation</p>
      <h1>Create your account</h1>
      <p className="lede">
        This account attaches to the Getting Acquainted file you already submitted. Do not start a
        new form.
      </p>
      <form className="card" style={{ maxWidth: 560 }} onSubmit={onSubmit}>
        <p className="muted">
          {name} · {application.displayId}
          {application.regionCode ? ` · ${regionLabel(application.regionCode)}` : ""}
          {application.credentialType && application.credentialType !== "unassigned"
            ? ` · ${credentialTypeLabel(application.credentialType)}`
            : ""}
        </p>
        {status === "claimed" && (
          <div className="ok">
            This invite was already used. <Link to="/login">Sign in</Link> with the email below.
          </div>
        )}
        {status === "expired" && (
          <div className="errors">This invite has expired. Ask your regional office to send it again.</div>
        )}
        {error && <div className="errors">{error}</div>}
        <label>Email</label>
        <input type="email" value={email} readOnly />
        <p className="muted">This is the email from Getting Acquainted. It cannot be changed here.</p>
        {status === "open" && (
          <>
            <label>Create a password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
            <label>Confirm password</label>
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
            <div className="actions">
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? "Creating account…" : "Create account and start"}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
