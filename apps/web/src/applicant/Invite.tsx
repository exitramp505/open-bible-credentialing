import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { inviteStatus } from "@shared/invites.js";
import { personDisplayName } from "@shared/getting-acquainted.js";
import { credentialTypeLabel } from "@shared/pathway.js";
import {
  claimLiveInvite,
  signInAndClaimLiveInvite,
  signUpFromInvite
} from "../lib/liveApplicant";
import { isSupabaseConfigured } from "../lib/supabase";
import { claimInviteWithAccount, getApplicationByInviteToken, regionLabel } from "../lib/store";
import { getSession, signIn } from "../lib/session";

export default function Invite() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const session = getSession();
  const application = useMemo(() => getApplicationByInviteToken(token), [token]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkingLiveSession, setCheckingLiveSession] = useState(!application && isSupabaseConfigured());

  useEffect(() => {
    if (application || !isSupabaseConfigured()) return;
    let current = true;
    void claimLiveInvite(token)
      .then((context) => {
        if (current && context) navigate("/me", { replace: true });
      })
      .catch((err) => {
        if (current) setError(err instanceof Error ? err.message : "Could not claim this invitation.");
      })
      .finally(() => {
        if (current) setCheckingLiveSession(false);
      });
    return () => {
      current = false;
    };
  }, [application, navigate, token]);

  if (session?.role === "applicant" && session.applicationId) {
    return <Navigate to="/me" replace />;
  }

  if (application) {
    const status = inviteStatus(application);
    const localEmail = String(application.invitedEmail || (application.answers as { email?: string }).email || "");
    const name = personDisplayName(application.answers);

    function onLocalSubmit(event: FormEvent) {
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
      <div className="wrap page-shell page-auth">
        <header className="page-header">
          <p className="eyebrow">Pathway invitation</p>
          <h1>Create your account</h1>
          <p className="lede">This account attaches to the Getting Acquainted file you already submitted.</p>
        </header>
        <form className="card auth-card" onSubmit={onLocalSubmit}>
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
          <input type="email" value={localEmail} readOnly />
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

  if (!isSupabaseConfigured()) {
    return (
      <div className="wrap page-shell page-auth">
        <p className="eyebrow">Pathway invitation</p>
        <h1>This invitation cannot be opened yet.</h1>
        <p className="muted">Ask your regional office to resend your credentialing invitation.</p>
      </div>
    );
  }

  async function createLiveAccount(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (password !== confirm) {
      setError("Those passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const result = await signUpFromInvite(email, password, token);
      if (result.confirmationRequired) {
        setNotice(
          "Check your email to confirm the account. The confirmation link will return you to this invitation so your credentialing file can be attached."
        );
        return;
      }
      if (!result.context) throw new Error("The invitation could not be attached to this account.");
      navigate("/me");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the account.");
    } finally {
      setBusy(false);
    }
  }

  async function useExistingAccount() {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const context = await signInAndClaimLiveInvite(email, password, token);
      if (!context) throw new Error("The invitation could not be attached to this account.");
      navigate("/me");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in and claim the invitation.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap page-shell page-auth">
      <header className="page-header">
        <p className="eyebrow">Pathway invitation</p>
        <h1>Create your credentialing account</h1>
        <p className="lede">
          Use the same email address that received this invitation. Your account will attach securely to the credentialing file approved by your RED.
        </p>
      </header>
      <form className="card auth-card" onSubmit={(event) => void createLiveAccount(event)}>
        {checkingLiveSession && <p className="muted">Checking your invitation…</p>}
        {notice && <div className="ok">{notice}</div>}
        {error && <div className="errors">{error}</div>}
        <label>Email</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />
        <label>Password</label>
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
          <button className="btn btn-primary" type="submit" disabled={busy || checkingLiveSession}>
            {busy ? "Working…" : "Create account and start"}
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={busy || checkingLiveSession || !email || !password}
            onClick={() => void useExistingAccount()}
          >
            I already have an account
          </button>
        </div>
      </form>
    </div>
  );
}
