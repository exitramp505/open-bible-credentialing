import { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes, useNavigate, useLocation } from "react-router-dom";
import Landing from "./public-intake/Landing";
import GettingAcquainted from "./public-intake/GettingAcquainted";
import ThankYou from "./public-intake/ThankYou";
import ReferenceForm from "./public-intake/ReferenceForm";
import InterviewCommitteePortal from "./public-intake/InterviewCommitteePortal";
import Login from "./applicant/Login";
import McpConsent from "./command-center/McpConsent";
import Invite from "./applicant/Invite";
import ApplicantPortal from "./applicant/ApplicantPortal";
import MinisterialApplicationPortal from "./applicant/MinisterialApplicationPortal";
import LiveUploads from "./applicant/LiveUploads";
import LiveReferences from "./applicant/LiveReferences";
import DoctrineAssessment from "./applicant/DoctrineAssessment";
import SitWaiver from "./applicant/SitWaiver";
import LiveLifeBenefit from "./applicant/LiveLifeBenefit";
import LivePathwayStep from "./applicant/LivePathwayStep";
import AccountSettings from "./applicant/AccountSettings";
import StaffSettings from "./staff/StaffSettings";
import { CommandCenterDashboard, CommandCenterApplicants, CommandCenterApplicant } from "./command-center/CommandCenter";
import InterviewPacketView from "./staff/InterviewPacketView";
import StaffApplicantPage from "./staff/StaffApplicantPage";
import DRAssignedPage from "./staff/DRAssignedPage";
import "./staff/interview-packet.css";
import "./staff/interview-committee.css";
import ChangePassword from "./applicant/ChangePassword";
import { signOutLiveApplicant } from "./lib/liveApplicant";
import { getLiveStaffContext, type LiveStaffContext } from "./lib/references";
import { formatRegionContact, getRegionContact } from "./lib/regionContacts";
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
  const { pathname } = useLocation();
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
  const isExternalReference = pathname.startsWith("/reference/");
  const staffExperience = Boolean(session && isStaff(session)) || liveStaff;

  return (
    <div className={"shell" + (staffExperience && (pathname==="/staff" || pathname.startsWith("/staff/applicants")) ? " cc-shell" : "") + (pathname.startsWith("/me") || pathname.startsWith("/account") || pathname === "/login" || pathname.startsWith("/invite/") ? " applicant-experience" : "")}>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="topbar">
        {isExternalReference
          ? <span className="brand"><img src="/brand/obe-east-wordmark.webp" alt="Open Bible East" /><span className="label">Credentialing Pathway</span></span>
          : <NavLink to={staffExperience ? "/staff" : "/"} className="brand"><img src="/brand/obe-east-wordmark.webp" alt="Open Bible East" /><span className="label">{staffExperience ? "Credentialing Command Center" : "Credentialing Pathway"}</span></NavLink>}
        {!isExternalReference && <nav className="nav" aria-label="Main navigation">
          {!signedIn && pathname !== "/" && !pathname.startsWith("/invite/") && <NavLink to="/start">Start</NavLink>}
          {signedIn ? <>
            {session && isStaff(session) ? <>
              <NavLink to="/staff" end>Dashboard</NavLink>
              <NavLink to="/staff/applicants">Applicants</NavLink>
              <NavLink to="/settings">Settings</NavLink>
            </> : liveStaff ? <>
              <NavLink to="/staff" end>Dashboard</NavLink>
              <NavLink to="/staff/applicants">Applicants</NavLink>
              <NavLink to="/settings">Settings</NavLink>
            </> : <><NavLink to="/me">My pathway</NavLink><NavLink to="/account/settings">Settings</NavLink></>}
            <button className="link" onClick={() => void handleSignOut()}>Sign out</button>
          </> : <NavLink to="/login">Sign in</NavLink>}
        </nav>}
      </header>
      {mustChangePassword(session) && !onPasswordPage ? <Navigate to="/account/password" replace /> : null}
      {liveStaffContext?.mustSetPassword && !onPasswordPage ? <Navigate to="/account/password" replace /> : null}
      <div id="main-content" className="site-content" tabIndex={-1}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/start" element={<GettingAcquainted />} />
        <Route path="/received" element={<ThankYou />} />
        <Route path="/reference/:token" element={<ReferenceForm />} />
        <Route path="/interview/committee" element={<InterviewCommitteePortal />} />
        <Route path="/login" element={<Login />} />
        <Route path="/oauth/consent" element={<McpConsent />} />
        <Route path="/invite/:token" element={<Invite />} />
        <Route path="/account/password" element={<ChangePassword />} />
        <Route path="/account/settings" element={<AccountSettings />} />
        <Route path="/settings" element={<StaffSettings />} />
        <Route path="/me" element={<ApplicantPortal />} />
        <Route path="/me/application" element={<MinisterialApplicationPortal />} />
        <Route path="/me/uploads" element={<LiveUploads />} />
        <Route path="/me/references" element={<LiveReferences />} />
        <Route path="/me/doctrine" element={<DoctrineAssessment />} />
        <Route path="/me/sit-waiver" element={<SitWaiver />} />
        <Route path="/me/beneficiary" element={<LiveLifeBenefit />} />
        <Route path="/me/pathway/:sectionKey/:stepKey" element={<LivePathwayStep />} />
        <Route path="/staff" element={<CommandCenterDashboard />} />
        <Route path="/staff/applicants" element={<CommandCenterApplicants />} />
        <Route path="/staff/applicants/:applicantId" element={<CommandCenterApplicant />} />
        <Route path="/staff/references" element={<Navigate to="/settings?section=pathway-applicants" replace />} />
        <Route path="/staff/doctrine" element={<Navigate to="/settings?section=pathway-applicants" replace />} />
        <Route path="/staff/background-checks" element={<Navigate to="/settings?section=pathway-applicants" replace />} />
        <Route path="/staff/background-checks/:id" element={<Navigate to="/settings?section=pathway-applicants" replace />} />
        <Route path="/staff/divorce-remarriage" element={<Navigate to="/settings?section=pathway-applicants" replace />} />
        <Route path="/staff/accounts" element={<Navigate to="/settings?section=users" replace />} />
        <Route path="/staff/region" element={<Navigate to="/settings?section=regional" replace />} />
        <Route path="/staff/:id/interview-packet/:packetId" element={<InterviewPacketView />} />
        <Route path="/staff/dr/:caseId" element={<DRAssignedPage />} />
        <Route path="/staff/:id" element={<StaffApplicantPage />} />
      </Routes>
      </div>
      {!isExternalReference && <SiteFooter />}
    </div>
  );
}
