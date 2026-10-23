import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  CORE_REFERENCE_TYPE_OPTIONS,missingCoreReferenceTypes,validCoreReferenceType
} from "../packages/shared/reference-contact-types.js";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("reference type requires an intentional choice, including denominational leaders",()=>{
  assert.deepEqual(CORE_REFERENCE_TYPE_OPTIONS.map(option=>option.value),
    ["individual","employer","denominational_leader"]);
  assert.equal(validCoreReferenceType(""),false);
  assert.equal(validCoreReferenceType("individual"),true);
  assert.equal(validCoreReferenceType("denominational_leader"),true);
  assert.equal(validCoreReferenceType("denomination"),false);
  assert.deepEqual(missingCoreReferenceTypes([
    {slotNumber:1,referenceType:"pastor"},
    {slotNumber:2,referenceType:""},
    {slotNumber:3,referenceType:"denominational_leader"},
    {slotNumber:null,referenceType:"denomination"}
  ]),[2]);
});

test("initial applicant references 2 and 3 have blank types and required dropdowns",()=>{
  const page=read("apps/web/src/applicant/LiveReferences.tsx");
  assert.match(page,/blank\(2, "", "slot-2"\)/);
  assert.match(page,/blank\(3, "", "slot-3"\)/);
  assert.match(page,/Choose reference type…/);
  assert.match(page,/CORE_REFERENCE_TYPE_OPTIONS\.map/);
  assert.match(page,/missingCoreReferenceTypes\(active\)/);
  assert.match(page,/choose a reference type before continuing/);
  assert.match(page,/id=\{\`reference-type-\$\{item\.slotNumber\}\`\}/);
  assert.match(page,/onChange=\{\(e\) => updateContact\(item\.key, "referenceType", e\.target\.value\)\} required/);
  // Pre-filled pastor information should not silently answer the Yes/No question.
  assert.match(page,/setPastorAvailable\(existing\?\.referenceSetId \? existing\.pastorAvailable : null\)/);
});

test("Save and send stops if the current reference type selection fails validation",()=>{
  const page=read("apps/web/src/applicant/LiveReferences.tsx");
  assert.match(page,/if \(!\(await save\(\)\)\) return/);
  assert.match(page,/return false/);
  assert.match(page,/replaceApplicantReference/);
  assert.match(page,/validCoreReferenceType\(replacement\.referenceType\)/);
  assert.match(page,/setReplacement\(blank\(null,\s*item\.referenceType/);
  assert.match(page,/blank\(null, "", "replacement"\)/);
});

test("denominational leader core reference remains distinct from former-denomination verification",()=>{
  const sql=read("supabase/migrations/0070_denominational_leader_core_references.sql");
  assert.match(sql,/reference_requests_reference_type_check/);
  assert.match(sql,/denominational_leader/);
  assert.match(sql,/v_type not in \('employer','individual','denominational_leader'\)/);
  assert.match(sql,/v_type not in \('individual','employer','denominational_leader'\)/);
  assert.match(sql,/when 'denominational_leader' then 'reference_individual'/);
  assert.match(sql,/if v_type='denomination' then/);
  assert.match(sql,/v_denomination_required/);
  assert.match(sql,/v_denom_count<>1/);
  assert.match(sql,/p_pastor_available/);
  assert.match(sql,/app_private\.is_application_owner\(p_application_id\)/);
  assert.match(sql,/not between 1 and 3/);
  const types=read("apps/web/src/lib/references.ts");
  assert.match(types,/\| "denominational_leader" \| "denomination"/);
});

test("the applicant has one pathway with uploads, fee, references, doctrine, background and waiver",()=>{
  const source=read("apps/web/src/applicant/LiveApplicantHome.tsx");
  for(const key of ['"/me/application"','"application_fee"','"/me/uploads"','"/me/references"','"/me/doctrine"','"/me/sit-waiver"','"background_check"']){
    assert.ok(source.includes(key),key+" must be represented in the canonical pathway");
  }
  assert.match(source,/applicant-workflow-details-body/);
  assert.match(source,/reportBackgroundComplete\(\)/);
  assert.match(source,/divorceRemarriage\.map/);
  assert.doesNotMatch(source,/Your credentialing checklist/);
  assert.doesNotMatch(source,/Application and requirements/);
});
