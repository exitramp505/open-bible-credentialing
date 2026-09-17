import { Navigate, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import Landing from "./public-intake/Landing";
import GettingAcquainted from "./public-intake/GettingAcquainted";
import ThankYou from "./public-intake/ThankYou";
import Login from "./applicant/Login";
import Invite from "./applicant/Invite";
import ApplicantHome from "./applicant/ApplicantHome";
import MinisterialApplication from "./applicant/MinisterialApplication";
import StaffHome from "./staff/StaffHome";
import StaffApplicant from "./staff/StaffApplicant";
import Accounts from "./staff/Accounts";
import RegionContactPage from "./staff/RegionContact";
import ChangePassword from "./applicant/ChangePassword";
import { canManageAccounts } from "./lib/accounts";
import { canEditRegionContact, formatRegionContact, getRegionContact } from "./lib/regionContacts";
import { getSession, isStaff, mustChangePassword, signOut } from "./lib/session";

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
  const onPasswordPage = window.location.pathname === "/account/password";

  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <img src="/brand/obe-east-wordmark.webp" alt="Open Bible East" />
          <span className="label">Credentialing Pathway</span>
        </NavLink>
        <nav className="nav">
          <NavLink to="/start">Start</NavLink>
          {session ? (
            <>
              {isStaff(session) ? (
                <>
                  <NavLink to="/staff">Applicants</NavLink>
                  {canManageAccounts(session) && <NavLink to="/staff/accounts">Accounts</NavLink>}
                  {canEditRegionContact(session) && <NavLink to="/staff/region">Region contact</NavLink>}
                </>
              ) : (
                <NavLink to="/me">My pathway</NavLink>
              )}
              <button
                className="link"
                onClick={() => {
                  signOut();
                  navigate("/login");
                }}
              >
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
        <Route path="/me" element={<ApplicantHome />} />
        <Route path="/me/application" element={<MinisterialApplication />} />
        <Route path="/staff" element={<StaffHome />} />
        <Route path="/staff/accounts" element={<Accounts />} />
        <Route path="/staff/region" element={<RegionContactPage />} />
        <Route path="/staff/:id" element={<StaffApplicant />} />
      </Routes>
      <SiteFooter />
    </div>
  );
}
