import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route,Link} from 'react-router-dom';
import Home from '../../../apps/web/src/applicant/LiveApplicantHome';
import '../../../apps/web/src/cmc-design-tokens.css';
import '../../../apps/web/src/styles.css';
import '../../../apps/web/src/applicant/applicant-experience.css';
sessionStorage.setItem('credentialing:sections:fixture',JSON.stringify({intro:{open:true,doneWhenToggled:true}}));
createRoot(document.getElementById('root')!).render(<BrowserRouter><div className="shell applicant-experience">
 <a className="skip-link" href="#main-content">Skip to main content</a>
 <main id="main-content" tabIndex={-1}><Routes><Route path="/" element={<Home/>}/><Route path="*" element={<div className="wrap page-shell"><h1>Sample step review</h1><Link to="/">Return to pathway</Link></div>}/></Routes></main>
</div></BrowserRouter>);
