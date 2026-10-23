import ApplicantPageHeader from "../components/ApplicantPageHeader";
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
  const [invitationEmail, setInvitationEmail] = useState("");
  const [loadingInviteEmail, setLoadingInviteEmail] = useState(!application && isSupabaseConfigured());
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

  // The applicant's approved email is determined by the private invitation,
  // not by a free-form address typed into the browser. The server checks the
  // token, expiration, claim state and approved application before returning it.
  useEffect(() => {
    if (application || !isSupabaseConfigured()) return;
    let active = true;
    void (async () => {
      try {
        const response = await fetch("/api/applicant-invite-details", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token })
        });
        const details = await response.json().catch(() => ({}));
        if (!active) return;
        if (!response.ok || !details.email) {
          setError(String(details.error || "Could not load your invitation details."));
          return;
        }
        const assignedEmail = String(details.email);
        setInvitationEmail(assignedEmail);
        setEmail(assignedEmail);
      } catch {
        if (active) setError("Could not load your invitation email. Try refreshing this page.");
      } finally {
        if (active) setLoadingInviteEmail(false);
      }
    })();
    return () => { active = false; };
  }, [application, token]);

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
        <ApplicantPageHeader back={false} title={<>Create your account</>} eyebrow={<>Pathway invitation</>}>
          <p className="lede">This account attaches to the Getting Acquainted file you already submitted.</p>
        </ApplicantPageHeader>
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
          <label htmlFor="invite-field-1">Email</label>
          <input id="invite-field-1" type="email" value={localEmail} readOnly />
          {status === "open" && (
            <>
              <label htmlFor="invite-field-2">Create a password</label>
              <input id="invite-field-2"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
              <label htmlFor="invite-field-3">Confirm password</label>
              <input id="invite-field-3"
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
      <ApplicantPageHeader back={false} title={<>Create your credentialing account</>} eyebrow={<>Welcome to your pathway</>}>
        <p className="lede">
          Your Getting Acquainted form is already on file. Create a password to begin your credentialing journey.
        </p>
      </ApplicantPageHeader>
      <form className="card auth-card" onSubmit={(event) => void createLiveAccount(event)}>
        {(checkingLiveSession || loadingInviteEmail) && <p className="muted">Checking your invitation…</p>}
        {notice && <div className="ok">{notice}</div>}
        {error && <div className="errors">{error}</div>}
        <label htmlFor="invite-field-4">Email linked to your invitation</label>
        <input id="invite-field-4"
          type="email"
          value={email}
          readOnly={Boolean(invitationEmail)}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />
        <p className="muted invite-email-help">We've matched this email to your Getting Acquainted form. To use a different email, please contact your regional credentialing office.</p>
        <label htmlFor="invite-field-5">Create a password</label>
        <input id="invite-field-5"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
        />
        <label htmlFor="invite-field-6">Confirm password</label>
        <input id="invite-field-6"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
        />
        <div className="actions">
          <button className="btn btn-primary" type="submit" disabled={busy || checkingLiveSession || loadingInviteEmail || !invitationEmail}>
            {busy ? "Working…" : "Create account and start"}
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={busy || checkingLiveSession || loadingInviteEmail || !invitationEmail || !password}
            onClick={() => void useExistingAccount()}
          >
            I already have an account
          </button>
        </div>
      </form>
    </div>
  );
}
