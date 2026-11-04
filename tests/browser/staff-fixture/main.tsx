import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route,Link} from 'react-router-dom';
import LiveStaffHome from '../../../apps/web/src/staff/LiveStaffHome';
import StaffApplicantPage from '../../../apps/web/src/staff/StaffApplicantPage';
import StaffSettings from '../../../apps/web/src/staff/StaffSettings';
import {ResponseField,ResponseSection,StaffResponseView} from '../../../apps/web/src/components/StaffResponseView';
import '../../../apps/web/src/cmc-design-tokens.css';
import '../../../apps/web/src/styles.css';
import '../../../apps/web/src/applicant/applicant-experience.css';
createRoot(document.getElementById('root')!).render(<BrowserRouter><div className="shell">
<header className="topbar"><Link className="brand" to="/staff">Credentialing · Fixture QA</Link><nav className="nav"><Link to="/staff">Applicants</Link><Link to="/settings">Settings</Link><Link to="/responses">Responses</Link></nav></header>
<main id="main-content"><Routes><Route path="/staff" element={<LiveStaffHome/>}/><Route path="/staff/:id" element={<StaffApplicantPage/>}/><Route path="/settings" element={<StaffSettings/>}/><Route path="/responses" element={<div className="wrap page-shell staff-applicant-file"><StaffResponseView title="Synthetic response regression"><ResponseSection title="Contact and dates"><ResponseField label="Date of birth" value="1982-02-27"/><ResponseField label="Phone number" value="555-555-0123"/><ResponseField label="Reference number" value="1234567890"/><ResponseField label="Household" value={[{birthDate:'2000-01-01',mobilePhone:'555-555-0124'}]}/></ResponseSection></StaffResponseView></div>}/></Routes></main>
</div></BrowserRouter>);
