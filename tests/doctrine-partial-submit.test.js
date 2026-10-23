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
