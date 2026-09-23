import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("published pathway corrections use same version label with a higher revision",()=>{
  const sql=read("supabase/migrations/0049_pathway_revisions_content_and_district_admin.sql");
  assert.match(sql,/revision_number int not null default 1/);
  assert.match(sql,/draft_kind in \('new_version','correction'\)/);
  assert.match(sql,/create_pathway_correction_draft/);
  assert.match(sql,/A correction note is required/);
  assert.match(sql,/v_source\.version_label,v_next_revision,'correction'/);
  assert.match(sql,/applicationsUpdated/);
});

test("correction publishing preserves history and updates same-label applicant assignments",()=>{
  const sql=read("supabase/migrations/0049_pathway_revisions_content_and_district_admin.sql");
  assert.match(sql,/set status='retired'/);
  assert.match(sql,/old\.version_label=v_version\.version_label/);
  assert.match(sql,/set pathway_version_id=p_version_id/);
  assert.match(sql,/pathway_admin_events/);
  assert.match(sql,/correction_published/);
});

test("pathway items support disable archive restore and delete-from-archive",()=>{
  const sql=read("supabase/migrations/0049_pathway_revisions_content_and_district_admin.sql");
  assert.match(sql,/archived_at timestamptz/);
  assert.match(sql,/archive_pathway_item/);
  assert.match(sql,/restore_pathway_item/);
  assert.match(sql,/delete_archived_pathway_item/);
  assert.match(sql,/Only archived sections can be deleted/);
  assert.match(sql,/Only archived steps can be deleted/);
});

test("native content builder supports the approved first-release block set",()=>{
  const sql=read("supabase/migrations/0049_pathway_revisions_content_and_district_admin.sql");
  const ui=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  for(const type of ["heading","paragraph","image","video","file","link","callout","checklist","acknowledgement"]){
    assert.match(sql,new RegExp("'"+type+"'"));
  }
  assert.match(ui,/Content builder/);
  assert.match(ui,/Mark complete & continue/);
  assert.match(ui,/Add content block/);
});

test("only master administration gets organization and pathway version controls",()=>{
  const settings=read("apps/web/src/staff/StaffSettings.tsx");
  const migration=read("supabase/migrations/0049_pathway_revisions_content_and_district_admin.sql");
  assert.match(settings,/isMaster\?\["pathway" as Section\]/);
  assert.match(settings,/isMaster\?\["organization" as Section\]/);
  assert.match(migration,/Only a master administrator can correct a published pathway/);
  assert.match(migration,/Only a master administrator can manage district setup/);
});

test("district setup shows assigned director emails and links to existing user access",()=>{
  const sql=read("supabase/migrations/0049_pathway_revisions_content_and_district_admin.sql");
  const ui=read("apps/web/src/staff/OrganizationSettings.tsx");
  assert.match(sql,/role_key='district_director'/);
  assert.match(sql,/'email',x\.email/);
  assert.match(sql,/'invited'::text as assignment_status/);
  assert.match(ui,/District Director/);
  assert.match(ui,/Unassigned/);
  assert.match(ui,/\/settings\?section=users/);
});
