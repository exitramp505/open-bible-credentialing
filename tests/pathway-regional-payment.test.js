import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("credential application payment URL is derived from the applicant region",()=>{
  const sql=read("supabase/migrations/0066_region_aware_credential_application_payment.sql");
  assert.match(sql,/credential_application_payment/);
  assert.match(sql,/credential-application-payment-/);
  assert.match(sql,/replace\(v_region_code,\'_\',\'-\'\)/);
  assert.match(sql,/credential-application-payment-east/);
});

test("application fee is configured as a 100 dollar regional payment requirement",()=>{
  const sql=read("supabase/migrations/0066_region_aware_credential_application_payment.sql");
  assert.match(sql,/step_key=\'application_fee\'/);
  assert.match(sql,/title=\'Credential Application Fee\'/);
  assert.match(sql,/The credential application fee is \$100/);
  assert.match(sql,/step_type=\'payment\'/);
  assert.match(sql,/actionKind\',\'credential_application_payment/);
});

test("Pathway Builder exposes the region-aware payment destination",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  const client=read("apps/web/src/lib/pathwayBuilder.ts");
  assert.match(builder,/Credential application payment \(applicant\'s region\)/);
  assert.match(builder,/REGIONAL_PAYMENT_ACTION/);
  assert.match(builder,/savePathwayStepSpecialAction/);
  assert.match(client,/save_pathway_step_special_action/);
});

test("publish readiness accepts the supported region-aware payment action",()=>{
  const sql=read("supabase/migrations/0066_region_aware_credential_application_payment.sql");
  assert.match(sql,/v_action_kind/);
  assert.match(sql,/unsupported_special_action/);
  assert.match(sql,/v_action_kind<>\'credential_application_payment\'/);
});
