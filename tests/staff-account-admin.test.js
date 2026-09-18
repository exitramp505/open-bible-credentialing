import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../supabase/migrations/0041_live_staff_account_admin.sql", import.meta.url), "utf8");
const accounts = fs.readFileSync(new URL("../apps/web/src/staff/Accounts.tsx", import.meta.url), "utf8");
const liveClient = fs.readFileSync(new URL("../apps/web/src/lib/liveStaffAccounts.ts", import.meta.url), "utf8");
const password = fs.readFileSync(new URL("../apps/web/src/applicant/ChangePassword.tsx", import.meta.url), "utf8");
const login = fs.readFileSync(new URL("../apps/web/src/applicant/Login.tsx", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("../apps/web/src/App.tsx", import.meta.url), "utf8");
const settings = fs.readFileSync(new URL("../apps/web/src/staff/StaffSettings.tsx", import.meta.url), "utf8");
const endpoint = fs.readFileSync(new URL("../netlify/functions/staff-admin.js", import.meta.url), "utf8");

test("staff grants track invitation identity and explicit password completion", () => {
  assert.match(migration, /add column if not exists display_name text/);
  assert.match(migration, /password_setup_completed_at timestamptz/);
  assert.match(migration, /complete_staff_password_setup/);
  assert.match(migration, /'mustSetPassword'/);
  assert.match(migration, /george@openbibleeast\.org/);
});

test("master can manage all regions while RED and credentialing manager are region scoped", () => {
  assert.match(migration, /actor_is_national_staff_admin/);
  assert.match(migration, /ra\.role_key in \('red','credentialing_manager'\)/);
  assert.match(migration, /ra\.region_id=p_region_id/);
  assert.match(migration, /You can only manage staff in your assigned region/);
});

test("regional credentialing leaders cannot create RED or master roles", () => {
  const managerBlock = migration.match(/if exists\([\s\S]*?ra\.role_key='credentialing_manager'[\s\S]*?return p_role_key in \(([\s\S]*?)\);/);
  assert.ok(managerBlock);
  assert.match(managerBlock[1], /credentialing_manager/);
  assert.match(managerBlock[1], /district_director/);
  assert.match(managerBlock[1], /doctrinal_reviewer/);
  assert.match(managerBlock[1], /interview_coordinator/);
  assert.match(managerBlock[1], /advocate/);
  assert.doesNotMatch(managerBlock[1], /national_administrator/);
  assert.doesNotMatch(managerBlock[1], /'red'/);
});

test("REDs can add regional leadership but only master can add RED or master", () => {
  assert.match(migration, /ra\.role_key='red'/);
  assert.match(migration, /'regional_administrator','credentialing_manager','district_director'/);
  assert.match(migration, /Only a master administrator can add another master administrator/);
  assert.match(migration, /v_is_master:=app_private\.actor_is_national_staff_admin/);
});

test("server invite preparation is service-role only", () => {
  assert.match(migration, /revoke all on function public\.server_prepare_staff_invite[\s\S]*from public,anon,authenticated/);
  assert.match(migration, /grant execute on function public\.server_prepare_staff_invite[\s\S]*to service_role/);
  assert.match(endpoint, /requireUser\(request\)/);
  assert.match(endpoint, /server_prepare_staff_invite/);
  assert.match(endpoint, /auth\.admin\.inviteUserByEmail/);
});

test("production staff accounts use live Supabase while development keeps dummy accounts", () => {
  assert.match(accounts, /import\.meta\.env\.DEV \? <PrototypeAccounts \/> : <LiveAccounts \/>/);
  assert.match(accounts, /getLiveStaffAccountAdminContext/);
  assert.match(accounts, /Add person & send invitation/);
  assert.match(accounts, /Dummy accounts are retained in development mode/);
  assert.match(liveClient, /current_staff_account_admin_context/);
  assert.match(liveClient, /\/api\/staff-admin/);
});

test("first live sign-in requires a real Supabase password and then marks setup complete", () => {
  assert.match(password, /auth\.updateUser\(\{ password: next \}\)/);
  assert.match(password, /completeLiveStaffPasswordSetup/);
  assert.match(password, /at least 12 characters/);
  assert.match(app, /liveStaffContext\?\.mustSetPassword/);
  assert.match(app, /Navigate to="\/account\/password"/);
});

test("staff magic-link button no longer auto-creates unauthorized Auth users", () => {
  assert.match(login, /shouldCreateUser: false/);
  assert.match(login, /staff\.mustSetPassword \? "\/account\/password" : "\/staff"/);
});

test("user access settings are only exposed to authorized account managers", () => {
  assert.match(settings, /canManageUsers=Boolean\(staff\?\.canManageAccounts\)/);
  assert.match(settings, /\.\.\.\(canManageUsers\?\["users" as Section\]:\[\]\)/);
  assert.match(settings, /section==="users"&&canManageUsers&&<UserAccessSettings\/>/);
  assert.match(app, /NavLink to="\/settings">Settings<\/NavLink>/);
});
