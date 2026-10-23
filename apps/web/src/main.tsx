import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./cmc-design-tokens.css";
import "./styles.css";

const LEGACY_PROTOTYPE_STORAGE_KEYS = [
  "obe-credentialing-local-v2",
  "obe-credentialing-local-v1",
  "obe-credentialing-session-v1",
  "obe-credentialing-accounts-v1",
  "obe-credentialing-applicant-accounts-v1",
  "obe-ministerial-application-drafts-v1",
  "obe-divorce-remarriage-v1",
  "obe-credentialing-region-contacts-v1"
] as const;

function quarantineLegacyPrototypeStorage() {
  if (import.meta.env.DEV) return;
  for (const key of LEGACY_PROTOTYPE_STORAGE_KEYS) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Storage can be unavailable in privacy-restricted browsers. Live Supabase remains authoritative.
    }
  }
}

quarantineLegacyPrototypeStorage();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);

import "./applicant/applicant-experience.css";
