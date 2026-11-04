import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
const page=read("apps/web/src/staff/StaffApplicantPage.tsx");
const controls=read("apps/web/src/staff/ApplicantFileActions.tsx");
const css=read("apps/web/src/staff/staff-applicant-overview.css");

test("only one Applicant tools dropdown appears by Status",()=>{
  assert.match(page,/className="applicant-status-stack"/);
  assert.match(page,/className="staff-applicant-tools-menu-wrap"/);
  assert.match(page,/className="staff-applicant-tools-trigger"/);
  assert.match(page,/aria-expanded=\{toolsMenuOpen\}/);
  assert.match(page,/aria-controls="staff-applicant-tools-menu"/);
  assert.match(page,/className="staff-applicant-tools-menu" hidden=\{!toolsMenuOpen\}/);
  assert.ok(page.indexOf('className="applicant-status-stack"')<page.indexOf('className="staff-file-control-workspace"'));
  assert.doesNotMatch(page,/className="staff-file-control-center"/);
  assert.doesNotMatch(page,/staff-file-control-buttons/);
  assert.equal((page.match(/<ApplicantFileActions/g)||[]).length,1);
  assert.equal((page.match(/<ApplicantNotesPanel/g)||[]).length,1);
});

test("navigation actions preserve existing focused task workflow",()=>{
  for(const step of ["application","uploads","packet"])
    assert.ok(page.includes('onClick={()=>focusTask("'+step+'")}'));
  assert.match(page,/focusedTask=\{activeTask\}/);
  assert.match(page,/focusTask\(item\.step,true\)/);
  assert.match(page,/setToolsMenuOpen\(false\)/);
});

test("notes, decisions, and Manage file are accessible on demand, not always visible",()=>{
  for(const label of ["Staff notes","Recent decisions","Manage file"])assert.ok(page.includes(label));
  assert.match(page,/className="staff-file-control-workspace"/);
  assert.match(page,/hidden=\{!toolsPanel\}/);
  assert.match(page,/openToolsPanel\("notes"\)/);
  assert.match(page,/openToolsPanel\("decisions"\)/);
  assert.match(page,/openToolsPanel\("manage"\)/);
  assert.match(page,/notesEverOpened&&<div/);
  assert.match(page,/hidden=\{toolsPanel!=="notes"\}/);
  assert.match(page,/setNotesEverOpened\(true\)/);
  assert.match(page,/canManageApplicantFile\(row,staff\)/);
  assert.match(page,/canManageTools&&<button/);
  assert.match(page,/allowDelete/);
  assert.match(page,/onChanged=\{async\(\)=>\{await refresh\(\);\}\}/);
  assert.match(controls,/embedded\?:boolean/);
  assert.match(controls,/setStaffApplicantHold/);
  assert.match(controls,/setStaffApplicantArchive/);
  assert.match(controls,/deleteArchivedStaffApplicant/);
});

test("dropdown dismisses with Escape or outside click and cleans up listeners",()=>{
  assert.match(page,/document\.addEventListener\("pointerdown",onOutsideClick\)/);
  assert.match(page,/document\.removeEventListener\("pointerdown",onOutsideClick\)/);
  assert.match(page,/document\.addEventListener\("keydown",onEscape\)/);
  assert.match(page,/document\.removeEventListener\("keydown",onEscape\)/);
  assert.match(page,/event\.key==="Escape"/);
  assert.match(page,/toolsMenuButtonRef\.current\?\.focus\(\)/);
  assert.match(page,/toolsMenuRef\.current\?\.contains\(event\.target\)/);
});

test("history remains complete and staff note drafts survive panel closing",()=>{
  assert.match(page,/staffRecentMilestones\(details\?\.history,references\)/);
  assert.match(page,/staffActivityHistory\(details\?\.history,references,\{includeRoutine:true\}\)/);
  assert.match(page,/Include \{routineCount\} routine saves/);
  assert.match(page,/onCountChange=\{updateNoteCount\}/);
  assert.match(page,/setToolsPanel\(task==="notes"\?"notes":null\)/);
  assert.match(page,/key=\{id\} applicationId=\{id\}/);
});

test("compact header menu is responsive, keyboard friendly and does not obscure next actions",()=>{
  assert.match(css,/\.staff-applicant-tools-menu-wrap\s*\{\s*position: relative/);
  assert.match(css,/\.staff-applicant-tools-menu\s*\{[^}]*position: absolute/);
  assert.match(css,/\.staff-applicant-tools-menu\[hidden\]/);
  assert.match(css,/\.staff-applicant-tools-trigger:focus-visible/);
  assert.match(css,/@media \(max-width: 650px\)/);
  assert.match(css,/\.staff-applicant-file \.staff-file-control-workspace\[hidden\]/);
  assert.doesNotMatch(css,/\.staff-applicant-file \.staff-file-control-center/);
  assert.match(page,/Your next actions/);
});
