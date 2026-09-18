import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration=fs.readFileSync(new URL("../supabase/migrations/0047_national_credentialing_committee_admin.sql",import.meta.url),"utf8");
const roles=fs.readFileSync(new URL("../apps/web/src/lib/liveStaffAccounts.ts",import.meta.url),"utf8");
const userAccess=fs.readFileSync(new URL("../apps/web/src/staff/UserAccessSettings.tsx",import.meta.url),"utf8");
const settings=fs.readFileSync(new URL("../apps/web/src/staff/StaffSettings.tsx",import.meta.url),"utf8");
const timeline=fs.readFileSync(new URL("../apps/web/src/staff/ApplicantCredentialingTimeline.tsx",import.meta.url),"utf8");
const home=fs.readFileSync(new URL("../apps/web/src/staff/LiveStaffHome.tsx",import.meta.url),"utf8");

test("national credentialing committee admin is a distinct null-scoped role",()=>{
  assert.match(migration,/national_credentialing_committee_admin/);
  assert.match(migration,/National Credentialing Committee Admin/);
  assert.match(migration,/when 'national_credentialing_committee_admin' then region_id is null and district_id is null/);
  assert.match(roles,/national_credentialing_committee_admin/);
  assert.match(roles,/National Credentialing Committee Admin/);
});

test("only master administrators can create the national committee role",()=>{
  assert.match(migration,/actor_is_national_staff_admin\(p_actor\)/);
  assert.match(migration,/'national_administrator','national_credentialing_committee_admin'/);
  assert.match(migration,/Only a master administrator can add National staff/);
});

test("national committee role does not receive account administration",()=>{
  assert.match(migration,/bool_or\(role_key in \('national_administrator','red','credentialing_manager'\)\) as can_manage_accounts/);
  assert.doesNotMatch(migration,/bool_or\(role_key in \([^)]*national_credentialing_committee_admin[^)]*\)\) as can_manage_accounts/);
});

test("national committee file visibility begins only at the national handoff",()=>{
  assert.match(migration,/workflow_state in \('awaiting_national','approved','credentialed'\)/);
  assert.match(migration,/user_has_role\('national_credentialing_committee_admin',null,null\)/);
});

test("national user access section offers master and committee admin roles",()=>{
  assert.match(userAccess,/role==="national_administrator" \|\| role==="national_credentialing_committee_admin"/);
  assert.match(userAccess,/Add National user/);
  assert.match(userAccess,/receive credential files only after Regional Board action/);
});

test("national committee admin does not get regional or background settings",()=>{
  assert.match(settings,/canManageRegionalSettings=roleKeys\.has\("national_administrator"\) \|\| roleKeys\.has\("red"\) \|\| roleKeys\.has\("credentialing_manager"\)/);
  assert.doesNotMatch(settings,/canManageRegionalSettings=.*national_credentialing_committee_admin/);
});

test("national committee applicant timeline keeps the full file visible but protects regional tools",()=>{
  assert.match(timeline,/isNationalCommitteeAdmin/);
  assert.match(timeline,/Completed during the regional credentialing process/);
  assert.match(timeline,/National Credentialing Committee Admin/);
  assert.match(timeline,/National Credentialing Committee vote/);
});

test("applicants page labels the national committee workspace",()=>{
  assert.match(home,/National Credentialing Committee/);
});
