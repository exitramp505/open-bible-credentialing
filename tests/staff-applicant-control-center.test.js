import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
const page=read("apps/web/src/staff/StaffApplicantPage.tsx");
const controls=read("apps/web/src/staff/ApplicantFileActions.tsx");
const css=read("apps/web/src/staff/staff-applicant-overview.css");

test("applicant actions live in one control center rather than scattered regions",()=>{
  assert.match(page,/className="staff-file-control-center"/);
  assert.match(page,/Applicant tools/);
  for(const title of ["Application","Documents","Interview packet","Staff notes","Recent decisions","Hold / archive"])
    assert.ok(page.includes(title),title);
  assert.ok(page.indexOf("staff-file-control-center")<page.indexOf('id="staff-full-pathway"'));
  assert.doesNotMatch(page,/staff-overview-quick-actions/);
  assert.doesNotMatch(page,/<section className="staff-notes-workspace"/);
  assert.equal((page.match(/<ApplicantFileActions/g)||[]).length,1);
  assert.equal((page.match(/<ApplicantNotesPanel/g)||[]).length,1);
  assert.equal((page.match(/staff-recent-activity-embedded/g)||[]).length,1);
});

test("workspace buttons keep their existing real focused navigation",()=>{
  for(const key of ["application","uploads","packet"])
    assert.ok(page.includes('onClick={()=>focusTask("'+key+'")}'));
  assert.match(page,/setToolsPanel\(null\);/);
  assert.match(page,/focusedTask=\{activeTask\}/);
  assert.match(page,/focusTask\(item\.step,true\)/);
});

test("notes, history and file actions are mutually exclusive accessible panels",()=>{
  assert.match(page,/toolsPanel==="notes"/);
  assert.match(page,/toolsPanel==="decisions"/);
  assert.match(page,/toolsPanel==="manage"/);
  assert.match(page,/aria-controls="staff-file-control-drawer"/);
  assert.match(page,/aria-expanded=\{toolsPanel==="notes"\}/);
  assert.match(page,/aria-expanded=\{toolsPanel==="decisions"\}/);
  assert.match(page,/aria-expanded=\{toolsPanel==="manage"\}/);
  assert.match(page,/hidden=\{!toolsPanel\}/);
  assert.match(page,/notesEverOpened&&<div/);
  assert.match(page,/hidden=\{toolsPanel!=="notes"\}/);
  assert.match(page,/setNotesEverOpened\(true\)/);
  assert.match(page,/setToolsPanel\(task==="notes"\?"notes":null\)/);
  assert.match(page,/role="group" aria-label="Staff records and file management"/);
});

test("existing auditing, note history, and admin file management are preserved",()=>{
  assert.match(page,/staffRecentMilestones\(details\?\.history,references\)/);
  assert.match(page,/staffActivityHistory\(details\?\.history,references,\{includeRoutine:true\}\)/);
  assert.match(page,/Include \{routineCount\} routine saves/);
  assert.match(page,/onCountChange=\{updateNoteCount\}/);
  assert.match(page,/canManageApplicantFile\(row,staff\)/);
  assert.match(page,/allowDelete/);
  assert.match(page,/onChanged=\{async\(\)=>\{await refresh\(\);\}\}/);
  assert.match(controls,/export function canManageApplicantFile/);
  assert.match(controls,/embedded\?:boolean/);
  assert.match(controls,/if\(embedded\)return/);
  assert.match(controls,/setStaffApplicantArchive/);
  assert.match(controls,/setStaffApplicantHold/);
  assert.match(controls,/deleteArchivedStaffApplicant/);
});

test("control panel is touch-friendly, responsive and has visible focus states",()=>{
  assert.match(css,/\.staff-file-control-button\s*\{[^}]*min-height:\s*var\(--obe-touch-target\)/);
  assert.match(css,/\.staff-file-control-button:focus-visible/);
  assert.match(css,/\.staff-file-control-drawer\[hidden\]/);
  assert.match(css,/@media \(max-width: 850px\)/);
  assert.match(css,/@media \(max-width: 650px\)/);
  assert.doesNotMatch(css,/font-size:\s*\d+(?:\.\d+)?(?:px|rem|em)\b/);
});
