import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { formatUsPhone, isCompleteUsPhone, phoneDigits } from "../packages/shared/phone.js";

const read = (path) => fs.readFileSync(new URL("../" + path,import.meta.url),"utf8");

test("all reference contacts need complete US phone numbers, formatted automatically",()=>{
  assert.equal(formatUsPhone("4192151100"),"(419) 215-1100");
  assert.equal(formatUsPhone("+1 419 215 1100"),"(419) 215-1100");
  assert.equal(phoneDigits("(419) 215-1100"),"4192151100");
  assert.equal(isCompleteUsPhone("4192151100"),true);
  assert.equal(isCompleteUsPhone("+1 419 215 1100"),true);
  for (const partial of ["","419","419215","(419) 215-110"]) assert.equal(isCompleteUsPhone(partial),false);
  const form=read("apps/web/src/applicant/LiveReferences.tsx");
  assert.match(form,/import PhoneInput from/);
  assert.match(form,/PhoneInput id=\{\`reference-phone-/);
  assert.match(form,/PhoneInput id="replacement-phone"/);
  assert.match(form,/onChange=\{\(value\) => updateContact\(item\.key, "recipientPhone", value\)\} required/);
  assert.match(form,/if \(!isCompleteUsPhone\(item\.recipientPhone\)\)/);
  assert.match(form,/if \(!isCompleteUsPhone\(replacement\.recipientPhone\)\)/);
  assert.doesNotMatch(form,/Phone\s*<span className="muted">\(optional\)<\/span>/);
});

test("reference type and contact email are still intentional, but redundant disclaimer is gone",()=>{
  const form=read("apps/web/src/applicant/LiveReferences.tsx");
  assert.match(form,/Choose reference type…/);
  assert.match(form,/Denomination \/ credentialing body/);
  assert.doesNotMatch(form,/This person will complete a ministry reference\. Credential verification/);
});

test("partial reference drafts autosave securely rather than requiring manual contact saving",()=>{
  const page=read("apps/web/src/applicant/LiveReferences.tsx");
  const lib=read("apps/web/src/lib/references.ts");
  assert.match(page,/getApplicantReferenceDraft\(applicant\.applicationId\)/);
  assert.match(page,/saveApplicantReferenceDraft\(context\.applicationId, snapshot\)/);
  assert.match(page,/autosaveQueue\.current = autosaveQueue\.current\.catch/);
  assert.match(page,/window\.setTimeout\(\(\) => \{/);
  assert.match(page,/setDraftReady\(true\)/);
  assert.match(page,/Your contact information is saved automatically\./);
  assert.match(page,/Automatic saving failed/);
  assert.doesNotMatch(page,/>Save contacts<\/button>/);
  assert.match(page,/>Send reference requests<\/button>|: "Send reference requests"/);
  assert.match(lib,/\.from\("applicant_reference_drafts"\)\.upsert/);
  assert.match(lib,/\.maybeSingle\(\)/);
  assert.doesNotMatch(lib.split("export async function saveApplicantReferenceDraft")[1].split("export type LiveStaffContext")[0],/reference-send/);
});

test("required phone numbers are validated by the database before requests can be sent or replaced",()=>{
  const sql=read("supabase/migrations/0071_reference_autosave_and_contact_phones.sql");
  assert.match(sql,/v_phone_digits := regexp_replace/);
  assert.match(sql,/length\(v_phone_digits\)<>10 then raise exception/);
  assert.match(sql,/Every reference must have a complete 10-digit phone number/);
  assert.match(sql,/Replacement reference needs a complete 10-digit phone number/);
  assert.match(sql,/Enter a complete phone number for every reference before sending/);
  assert.match(sql,/v_email,v_phone,/);
  assert.equal((sql.match(/CREATE OR REPLACE FUNCTION/g)||[]).length,3);
  assert.equal((sql.match(/\$function\$;/g)||[]).length,3);
});

test("draft record has proper applicant ownership and row-level security",()=>{
  const sql=read("supabase/migrations/0071_reference_autosave_and_contact_phones.sql");
  assert.match(sql,/applicant_reference_drafts/);
  assert.match(sql,/enable row level security/);
  assert.match(sql,/revoke all on public\.applicant_reference_drafts from public,anon,authenticated/);
  assert.match(sql,/app_private\.is_application_owner\(application_id\)/);
  assert.match(sql,/a\.workflow_state='active_pathway'/);
  assert.match(sql,/for insert to authenticated/);
  assert.match(sql,/for update to authenticated/);
  assert.doesNotMatch(sql,/grant .* on public\.applicant_reference_drafts to anon/);
});

test("send validates first and reports real email delivery results instead of doing nothing",()=>{
  const form=read("apps/web/src/applicant/LiveReferences.tsx");
  const lib=read("apps/web/src/lib/references.ts");
  assert.match(form,/if \(!\(await save\(\)\)\) return/);
  assert.match(form,/setSendStatus\("Sending reference invitation emails…"/);
  assert.match(form,/result\.total > 0 && result\.sent === result\.total/);
  assert.match(form,/of \$\{result\.total\} reference emails were sent/);
  assert.match(form,/role="alert" ref=\{errorsRef\}/);
  assert.match(form,/errorsRef\.current\?\.scrollIntoView/);
  assert.match(form,/setErrors\(\[err instanceof Error \? err\.message/);
  assert.match(lib,/ApplicantReferenceSendResult/);
  assert.match(form,/noValidate onSubmit=/);
});
