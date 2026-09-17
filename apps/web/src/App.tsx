import { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import Landing from "./public-intake/Landing";
import GettingAcquainted from "./public-intake/GettingAcquainted";
import ThankYou from "./public-intake/ThankYou";
import Login from "./applicant/Login";
import Invite from "./applicant/Invite";
import ApplicantPortal from "./applicant/ApplicantPortal";
import MinisterialApplicationPortal from "./applicant/MinisterialApplicationPortal";
import LiveUploads from "./applicant/LiveUploads";
import StaffHome from "./staff/StaffHome";
import StaffApplicant from "./staff/StaffApplicant";
import StaffDivorceRemarriage from "./staff/StaffDivorceRemarriage";
import Accounts from "./staff/Accounts";
import RegionContactPage from "./staff/RegionContact";
import ChangePassword from "./applicant/ChangePassword";
import { canManageAccounts } from "./lib/accounts";
import { signOutLiveApplicant } from "./lib/liveApplicant";
import { canEditRegionContact, formatRegionContact, getRegionContact } from "./lib/regionContacts";
import { getSession, isStaff, mustChangePassword, signOut } from "./lib/session";
import { supabase } from "./lib/supabase";

function SiteFooter() {
  const session = getSession();
  const contact = getRegionContact(session?.regionCode);
  const line = formatRegionContact(contact);
  return (
    <footer className="footer">
      {line || "Open Bible Churches"}
      <br />
      Globally making disciples, developing leaders, and multiplying churches
      {contact?.email ? (
        <>
          <br />
          <a href={`mailto:${contact.email}`}>{contact.email}</a>
        </>
      ) : null}
    </footer>
  );
}

export default function App() {
  const session = getSession();
  const navigate = useNavigate();
  const [liveSignedIn, setLiveSignedIn] = useState(false);
  const onPasswordPage = window.location.pathname === "/account/password";

  useEffect(() => {
    if (!supabase) return;
    let current = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (current) setLiveSignedIn(Boolean(data.session));
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setLiveSignedIn(Boolean(nextSession));
    });
    return () => {
      current = false;
      data.subscription.unsubscribe();
    };
  }, []);

  async function handleSignOut() {
    if (session) signOut();
    if (liveSignedIn && supabase) {
      try {
        await signOutLiveApplicant();
      } catch {
        // Local navigation still completes; Supabase will refresh auth state on the next page load.
      }
    }
    setLiveSignedIn(false);
    navigate("/login");
  }

  const signedIn = Boolean(session) || liveSignedIn;

  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <img src="/brand/obe-east-wordmark.webp" alt="Open Bible East" />
          <span className="label">Credentialing Pathway</span>
        </NavLink>
        <nav className="nav">
          <NavLink to="/start">Start</NavLink>
          {signedIn ? (
            <>
              {session && isStaff(session) ? (
                <>
                  <NavLink to="/staff">Applicants</NavLink>
                  <NavLink to="/staff/divorce-remarriage">D&amp;R</NavLink>
                  {canManageAccounts(session) && <NavLink to="/staff/accounts">Accounts</NavLink>}
                  {canEditRegionContact(session) && <NavLink to="/staff/region">Region contact</NavLink>}
                </>
              ) : (
                <NavLink to="/me">My pathway</NavLink>
              )}
              <button className="link" onClick={() => void handleSignOut()}>
                Sign out
              </button>
            </>
          ) : (
            <NavLink to="/login">Sign in</NavLink>
          )}
        </nav>
      </header>
      {mustChangePassword(session) && !onPasswordPage ? <Navigate to="/account/password" replace /> : null}
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/start" element={<GettingAcquainted />} />
        <Route path="/received" element={<ThankYou />} />
        <Route path="/login" element={<Login />} />
        <Route path="/invite/:token" element={<Invite />} />
        <Route path="/account/password" element={<ChangePassword />} />
        <Route path="/me" element={<ApplicantPortal />} />
        <Route path="/me/application" element={<MinisterialApplicationPortal />} />
        <Route path="/me/uploads" element={<LiveUploads />} />
        <Route path="/staff" element={<StaffHome />} />
        <Route path="/staff/divorce-remarriage" element={<StaffDivorceRemarriage />} />
        <Route path="/staff/accounts" element={<Accounts />} />
        <Route path="/staff/region" element={<RegionContactPage />} />
        <Route path="/staff/:id" element={<StaffApplicant />} />
      </Routes>
      <SiteFooter />
    </div>
  );
}
