import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {nativeApplicantStepRoute,nextApplicantPathwayAction} from "../packages/shared/pathway-navigation.js";
const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Legacy beneficiary links are always routed to the native form",()=>{
  const step={stepKey:"life_beneficiary",stepType:"form",ownerKind:"applicant",nativeRoute:null,
    externalUrl:"https://form.jotform.com/240046031179145",blocks:[]};
  assert.equal(nativeApplicantStepRoute(step),"/me/beneficiary");
  const pathway={sections:[{sectionKey:"private",steps:[
    {stepKey:"intro",stepType:"content",ownerKind:"applicant",blocks:[{blockType:"paragraph"}]},
    step
  ]}]};
  assert.equal(nextApplicantPathwayAction(pathway,"private","intro")?.route,"/me/beneficiary");
  const page=read("apps/web/src/applicant/LivePathwayStep.tsx");
  assert.match(page,/jotform\\.com/i);
});

test("Published beneficiary step is updated rather than sending the applicant to Jotform",()=>{
  const sql=read("supabase/migrations/0088_replace_jotform_beneficiary_pathway_link.sql");
  assert.match(sql,/nativeRoute','\/me\/beneficiary'/);
  assert.match(sql,/version.status='published'/);
  assert.match(sql,/block.block_type='link'/);
  assert.match(sql,/where step.pathway_section_id=section.id/);
});

test("Beneficiary data is private to the owner and active National office staff",()=>{
  const sql=read("supabase/migrations/0087_national_life_benefit_native_forms.sql");
  const sit=read("supabase/migrations/0086_national_only_sit_waiver_access.sql");
  assert.match(sql,/life_benefit_designations enable row level security/);
  assert.match(sql,/revoke all on app_private.life_benefit_designations from public,anon,authenticated/);
  assert.match(sql,/p.user_id=v_actor/);
  assert.match(sql,/app_private.national_private_forms_access\(\)/);
  assert.match(sql,/Not authorized for this beneficiary record/);
  assert.match(sql,/No more than six beneficiaries/);
  assert.match(sit,/user_accounts ua/);
  assert.match(sit,/ra.region_id is null and ra.district_id is null/);
  assert.match(sit,/National Office access required/);
  assert.match(sit,/p_action not in \('national_approve','national_not_approve'\)/);
  assert.doesNotMatch(sit,/Only the Regional Executive Director can record/);
});

test("Native beneficiary and SIT forms have distinct applicant and National-only review views",()=>{
  const app=read("apps/web/src/App.tsx");
  const beneficiary=read("apps/web/src/applicant/LiveLifeBenefit.tsx");
  const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  const national=read("apps/web/src/staff/NationalBeneficiaryPanel.tsx");
  assert.match(app,/\/me\/beneficiary/);
  assert.match(beneficiary,/saveApplicantLifeBenefit/);
  assert.match(beneficiary,/Submit to National Office/);
  assert.match(beneficiary,/Social Security number/);
  assert.match(beneficiary,/Tax identification number/);
  assert.match(timeline,/canNationalPrivateForms&&/);
  assert.match(timeline,/National Office only/);
  assert.match(timeline,/NationalBeneficiaryPanel/);
  assert.match(national,/getNationalLifeBenefit/);
  assert.match(national,/revealed\[index\]/);
});

test("Regional packets omit SIT and beneficiaries in stored snapshots, HTML and PDF",()=>{
  const sql=read("supabase/migrations/0085_exclude_national_forms_from_regional_packets.sql");
  const view=read("apps/web/src/staff/InterviewPacketView.tsx");
  const pdf=read("apps/web/src/lib/interviewPdfExport.ts");
  assert.doesNotMatch(sql,/'sitWaiver',coalesce/);
  assert.match(sql,/snapshot - 'sitWaiver' - 'lifeBeneficiary' - 'beneficiary'/);
  assert.doesNotMatch(view,/snapshot\.sitWaiver/);
  assert.doesNotMatch(pdf,/snapshot\.sitWaiver/);
  assert.doesNotMatch(view,/Life Benefit Plan/);
  assert.doesNotMatch(pdf,/Life Benefit Plan/);
});

test("Regional queue and old RED SIT decision endpoints cannot reveal National forms",()=>{
  const sql=read("supabase/migrations/0086_national_only_sit_waiver_access.sql");
  assert.match(sql,/'sitWaiverStatus',case when app_private.national_private_forms_access/);
  assert.match(sql,/app_private.current_staff_sit_waiver/);
  assert.match(sql,/app_private.staff_sit_waiver_action/);
  assert.match(sql,/national_decided_by=v_actor/);
  const anon=read("supabase/migrations/0089_revoke_anonymous_sit_waiver_rpcs.sql");
  assert.match(anon,/revoke all on function public.current_staff_sit_waiver\(uuid\) from public,anon/);
});
