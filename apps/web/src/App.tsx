import { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import Landing from "./public-intake/Landing";
import GettingAcquainted from "./public-intake/GettingAcquainted";
import ThankYou from "./public-intake/ThankYou";
import ReferenceForm from "./public-intake/ReferenceForm";
import InterviewCommitteePortal from "./public-intake/InterviewCommitteePortal";
import Login from "./applicant/Login";
import Invite from "./applicant/Invite";
import ApplicantPortal from "./applicant/ApplicantPortal";
import MinisterialApplicationPortal from "./applicant/MinisterialApplicationPortal";
import LiveUploads from "./applicant/LiveUploads";
import LiveReferences from "./applicant/LiveReferences";
import DoctrineAssessment from "./applicant/DoctrineAssessment";
import SitWaiver from "./applicant/SitWaiver";
import LiveStaffHome from "./staff/LiveStaffHome";
import InterviewPacketView from "./staff/InterviewPacketView";
import StaffApplicantPage from "./staff/StaffApplicantPage";
import StaffDivorceRemarriage from "./staff/StaffDivorceRemarriage";
import StaffReferences from "./staff/StaffReferences";
import StaffDoctrine from "./staff/StaffDoctrine";
import StaffBackgroundChecks from "./staff/StaffBackgroundChecks";
import Accounts from "./staff/Accounts";
import RegionContactPage from "./staff/RegionContact";
import "./staff/interview-packet.css";
import "./staff/interview-committee.css";
import ChangePassword from "./applicant/ChangePassword";
import { canManageAccounts } from "./lib/accounts";
import { signOutLiveApplicant } from "./lib/liveApplicant";
import { getLiveStaffContext, type LiveStaffContext } from "./lib/references";
import { canEditRegionContact, formatRegionContact, getRegionContact } from "./lib/regionContacts";
import { getSession, isStaff, mustChangePassword, signOut } from "./lib/session";
import { supabase } from "./lib/supabase";

function SiteFooter() {
  const session = import.meta.env.DEV ? getSession() : null;
  const contact = getRegionContact(session?.regionCode);
  const line = formatRegionContact(contact);
  return (
    <footer className="footer">
      {line || "Open Bible Churches"}
      <br />
      Globally making disciples, developing leaders, and multiplying churches
      {contact?.email ? <><br /><a href={`mailto:${contact.email}`}>{contact.email}</a></> : null}
    </footer>
  );
}

export default function App() {
  const session = import.meta.env.DEV ? getSession() : null;
  const navigate = useNavigate();
  const [liveSignedIn, setLiveSignedIn] = useState(false);
  const [liveStaff, setLiveStaff] = useState(false);
  const [liveStaffContext, setLiveStaffContext] = useState<LiveStaffContext | null>(null);
  const onPasswordPage = window.location.pathname === "/account/password";

  useEffect(() => {
    if (!supabase) return;
    let current = true;
    const refresh = async (signedIn: boolean) => {
      if (!current) return;
      setLiveSignedIn(signedIn);
      if (!signedIn) { setLiveStaff(false); setLiveStaffContext(null); return; }
      try {
        const staff = await getLiveStaffContext();
        if (current) { setLiveStaff(Boolean(staff)); setLiveStaffContext(staff); }
      } catch {
        if (current) { setLiveStaff(false); setLiveStaffContext(null); }
      }
    };
    void supabase.auth.getSession().then(({ data }) => void refresh(Boolean(data.session)));
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => { void refresh(Boolean(nextSession)); });
    return () => { current = false; data.subscription.unsubscribe(); };
  }, []);

  async function handleSignOut() {
    if (session) signOut();
    if (liveSignedIn && supabase) {
      try { await signOutLiveApplicant(); } catch { /* auth state refreshes on next load */ }
    }
    setLiveSignedIn(false); setLiveStaff(false); setLiveStaffContext(null); navigate("/login");
  }

  const signedIn = Boolean(session) || liveSignedIn;

  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand"><img src="/brand/obe-east-wordmark.webp" alt="Open Bible East" /><span className="label">Credentialing Pathway</span></NavLink>
        <nav className="nav">
          <NavLink to="/start">Start</NavLink>
          {signedIn ? <>
            {session && isStaff(session) ? <>
              <NavLink to="/staff">Applicants</NavLink>
              <NavLink to="/staff/references">References</NavLink>
              <NavLink to="/staff/doctrine">Doctrine</NavLink>
              <NavLink to="/staff/divorce-remarriage">D&amp;R</NavLink>
              {canManageAccounts(session) && <NavLink to="/staff/accounts">Accounts</NavLink>}
              {canEditRegionContact(session) && <NavLink to="/staff/region">Region contact</NavLink>}
            </> : liveStaff ? <>
              <NavLink to="/staff">Applicants</NavLink>
              <NavLink to="/staff/references">References</NavLink>
              <NavLink to="/staff/doctrine">Doctrine</NavLink>
              <NavLink to="/staff/background-checks">Background checks</NavLink>
              {liveStaffContext?.canManageAccounts && <NavLink to="/staff/accounts">Accounts</NavLink>}
              <NavLink to="/staff/region">Region settings</NavLink>
            </> : <NavLink to="/me">My pathway</NavLink>}
            <button className="link" onClick={() => void handleSignOut()}>Sign out</button>
          </> : <NavLink to="/login">Sign in</NavLink>}
        </nav>
      </header>
      {mustChangePassword(session) && !onPasswordPage ? <Navigate to="/account/password" replace /> : null}
      {liveStaffContext?.mustSetPassword && !onPasswordPage ? <Navigate to="/account/password" replace /> : null}
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/start" element={<GettingAcquainted />} />
        <Route path="/received" element={<ThankYou />} />
        <Route path="/reference/:token" element={<ReferenceForm />} />
        <Route path="/interview/committee" element={<InterviewCommitteePortal />} />
        <Route path="/login" element={<Login />} />
        <Route path="/invite/:token" element={<Invite />} />
        <Route path="/account/password" element={<ChangePassword />} />
        <Route path="/me" element={<ApplicantPortal />} />
        <Route path="/me/application" element={<MinisterialApplicationPortal />} />
        <Route path="/me/uploads" element={<LiveUploads />} />
        <Route path="/me/references" element={<LiveReferences />} />
        <Route path="/me/doctrine" element={<DoctrineAssessment />} />
        <Route path="/me/sit-waiver" element={<SitWaiver />} />
        <Route path="/staff" element={<LiveStaffHome />} />
        <Route path="/staff/references" element={<StaffReferences />} />
        <Route path="/staff/doctrine" element={<StaffDoctrine />} />
        <Route path="/staff/background-checks" element={<StaffBackgroundChecks />} />
        <Route path="/staff/background-checks/:id" element={<StaffBackgroundChecks />} />
        <Route path="/staff/divorce-remarriage" element={<StaffDivorceRemarriage />} />
        <Route path="/staff/accounts" element={<Accounts />} />
        <Route path="/staff/region" element={<RegionContactPage />} />
        <Route path="/staff/:id/interview-packet/:packetId" element={<InterviewPacketView />} />
        <Route path="/staff/:id" element={<StaffApplicantPage />} />
      </Routes>
      <SiteFooter />
    </div>
  );
}
