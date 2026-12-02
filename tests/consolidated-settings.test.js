import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const app=fs.readFileSync(new URL("../apps/web/src/App.tsx",import.meta.url),"utf8");
const settings=fs.readFileSync(new URL("../apps/web/src/staff/StaffSettings.tsx",import.meta.url),"utf8");
const users=fs.readFileSync(new URL("../apps/web/src/staff/UserAccessSettings.tsx",import.meta.url),"utf8");
const regions=fs.readFileSync(new URL("../apps/web/src/staff/RegionalSettingsPanels.tsx",import.meta.url),"utf8");

test("staff top navigation collapses administration under Settings",()=>{
  assert.match(app,/<NavLink to="\/staff" end>Dashboard<\/NavLink>/);
  assert.match(app,/<NavLink to="\/staff\/applicants">Applicants<\/NavLink>/);
  assert.match(app,/<NavLink to="\/settings">Settings<\/NavLink>/);
  assert.doesNotMatch(app,/<NavLink to="\/staff\/accounts">Accounts<\/NavLink>/);
  assert.doesNotMatch(app,/<NavLink to="\/staff\/region">Region/);
  assert.doesNotMatch(app,/<NavLink to="\/account\/settings">Account<\/NavLink>/);
});

test("legacy staff settings routes redirect into the consolidated page",()=>{
  assert.match(app,/path="\/staff\/accounts" element={<Navigate to="\/settings\?section=users" replace \/>}/);
  assert.match(app,/path="\/staff\/region" element={<Navigate to="\/settings\?section=regional" replace \/>}/);
});

test("staff settings has profile regional background and user access sections",()=>{
  assert.match(settings,/My profile/);
  assert.match(settings,/Regional information/);
  assert.match(settings,/Background checks/);
  assert.match(settings,/Legacy user access/);
  assert.match(settings,/Pathway Applicants/);
  assert.match(settings,/section==="pathway-applicants"&&<LiveStaffHome embedded\/>/);
  assert.match(settings,/AccountSettingsPanel/);
  assert.match(settings,/RegionalInformationSettings/);
  assert.match(settings,/BackgroundCheckSettings/);
  assert.match(settings,/UserAccessSettings/);
});

test("master user access is organized as National plus region sections",()=>{
  assert.match(users,/title:"National"/);
  assert.match(users,/Master administration · all regions/);
  assert.match(users,/context\.managedRegions/);
  assert.match(users,/scope\.region!?\.regionId|scope\.region\?\.regionId/);
  assert.match(users,/Add National user/);
  assert.match(users,/Add user to/);
});

test("regional and background settings are distinct views over the same scoped regional configuration",()=>{
  assert.match(regions,/Regional information/);
  assert.match(regions,/Credentialing office/);
  assert.match(regions,/Background checks/);
  assert.match(regions,/Provider configuration/);
  assert.match(regions,/getStaffRegionSettings/);
  assert.match(regions,/saveStaffRegionSettings/);
});
