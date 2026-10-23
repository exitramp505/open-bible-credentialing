import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration=fs.readFileSync(new URL("../supabase/migrations/0074_allow_doctrine_partial_submission.sql",import.meta.url),"utf8");
test("applicants can submit blanks; staff-only oral submissions still require complete answers",()=>{
  assert.match(migration,/p_submission_reason='applicant'/);
  assert.doesNotMatch(migration,/p_submission_reason='applicant'[^;]+doctrine_attempt_is_complete/);
  assert.match(migration,/p_submission_reason='staff_oral' and not app_private.doctrine_attempt_is_complete/);
  assert.match(migration,/p_user_id is null/);
  assert.match(migration,/security invoker/);
  assert.match(migration,/revoke execute/);
});


test("private submission finalizer is callable only by the backend service role", () => {
  const grants=fs.readFileSync(new URL("../supabase/migrations/0075_grant_doctrine_finalize_to_service_role.sql",import.meta.url),"utf8");
  assert.match(grants,/grant execute on function app_private\.doctrine_finalize_submission\(uuid,\s*text\) to service_role/i);
  assert.doesNotMatch(grants,/grant execute[^;]* to (?:anon|authenticated)/i);
});
