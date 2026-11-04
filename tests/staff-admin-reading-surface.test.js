import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const css=read("apps/web/src/staff/staff-applicant-overview.css");
const form=read("apps/web/src/staff/staff-form-review.css");
const tokens=read("apps/web/src/cmc-design-tokens.css");
const theme=read("apps/web/src/styles.css");
const external=read("apps/web/src/staff/StaffExternalRequirement.tsx");
const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
const materials=read("apps/web/src/staff/ApplicantMaterialsStep.tsx");
const polished=css.split("/* Credentialing staff reading workspace, November 2026.")[1];
assert.ok(polished,"Scoped staff-workspace visual refinements must exist");

test("cream page identity stays intact while admin reading surfaces are white",()=>{
  assert.match(tokens,/--cmcSand:\s*#fbf0de/);
  assert.match(theme,/background:\s*radial-gradient\(circle at 1px 1px/);
  assert.match(polished,/--staff-work-panel:\s*#ffffff;/);
  assert.match(polished,/\.staff-applicant-file \.credential-timeline > \.credential-phase:not\(\.focused-phase\)/);
  assert.match(polished,/\.staff-applicant-file \.credential-task\.complete/);
  assert.match(polished,/\.staff-applicant-file \.credential-task\.attention/);
  assert.match(polished,/\.staff-applicant-file \.credential-timeline \.credential-task\.open > \.credential-task-body/);
  assert.match(polished,/background:\s*var\(--staff-work-panel\);/);
  assert.doesNotMatch(polished,/background:\s*var\(--obe-paper\);/);
});

test("subgroup, open task, and official application have three clear neutral surfaces",()=>{
  assert.match(polished,/--staff-work-head:\s*#f3f6f7;/);
  assert.match(polished,/--staff-work-soft:\s*#f8fafb;/);
  assert.match(polished,/\.staff-requirement-group\.expanded > \.staff-requirement-group-content/);
  assert.match(polished,/\.staff-requirement-group\.expanded > \.staff-requirement-group-toggle/);
  assert.match(form,/\.staff-form-review\s*\{[^}]*background:#fff;/);
  assert.match(form,/\.staff-form-review-head\s*\{[^}]*background:#f3f6f7;/);
  assert.match(form,/\.staff-response-section\s*\{[^}]*background:#fff;/);
  assert.match(materials,/<StaffResponseView title="Submitted application"/);
});

test("verification state is legible without using a cream card or celebratory color everywhere",()=>{
  assert.match(external,/entry\?\.status==="verified"\?" is-verified"/);
  assert.match(polished,/\.staff-external-review\.is-verified \.staff-external-current/);
  assert.match(polished,/border-left:\s*3px solid var\(--obe-complete\)/);
  assert.match(polished,/\.staff-external-review \.staff-external-current/);
  assert.match(polished,/background:\s*var\(--staff-work-soft\);/);
});

test("submitted-form evidence and refresh are grouped, not floating apart",()=>{
  assert.match(timeline,/<summary>View complete submitted application<\/summary>/);
  assert.match(timeline,/className="staff-evidence-toolbar"/);
  assert.match(timeline,/Applicant-submitted answers · read only/);
  assert.match(timeline,/>Refresh answers<\/button>/);
  assert.match(polished,/\.staff-evidence-toolbar/);
});

test("task panels remain accessible, responsive, and distinguish completion from active work",()=>{
  assert.match(polished,/\.credential-task\.complete\.open/);
  assert.match(polished,/\.credential-task\.attention\.open/);
  assert.match(polished,/\.staff-review-evidence > summary:focus-visible/);
  assert.match(polished,/@media \(max-width: 650px\)/);
  assert.match(polished,/min-height:\s*44px;/);
  assert.match(timeline,/aria-expanded=\{expandable\?expanded:undefined\}/);
});
