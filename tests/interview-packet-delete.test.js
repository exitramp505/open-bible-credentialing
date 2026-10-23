import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("only authorized staff can delete, and committee packet versions are protected",()=>{
  const migration=read("supabase/migrations/0077_interview_packet_safe_version_deletion.sql");
  assert.match(migration,/app_private\.staff_can_build_interview_packet\(v_application_id\)/);
  assert.match(migration,/app_private\.interview_committees ic where ic\.packet_id=p_packet_id/);
  assert.match(migration,/from public\.credential_applications[\s\S]+for update/);
  assert.match(migration,/pre_interview_packet_deleted/);
  assert.match(migration,/set status='frozen'/);
  assert.match(migration,/revoke all on function public\.delete_staff_interview_packet\(uuid\) from public,anon/);
});
test("history deletion requires separate confirmation and refreshes version list",()=>{
  const panel=read("apps/web/src/staff/InterviewPacketPanel.tsx");
  assert.match(panel,/Delete version/);
  assert.match(panel,/Delete packet/);
  assert.match(panel,/deleteStaffInterviewPacket\(packetId\)/);
  assert.match(panel,/await refresh\(\)/);
  assert.match(panel,/Packets assigned to an interview committee cannot be deleted/);
});
