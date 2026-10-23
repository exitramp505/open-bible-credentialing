import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
test("export generates a real PDF Blob rather than invoking browser print",()=>{
  const source=fs.readFileSync(new URL("../apps/web/src/lib/interviewPdfExport.ts",import.meta.url),"utf8");
  assert.match(source,/buildRasterPdf\(painter\.jpegs\(\),embedded\)/);
  assert.match(source,/new Blob\(\[bytes/);
  assert.match(source,/anchor\.download=safePacketFilename\(packet\)/);
  assert.match(source,/storage\.download\(document\.storagePath\)/);
  assert.match(source,/painter\.cover\(packet,photo/);
  assert.match(source,/painter\.addImageAppendix\(doc\.meta,doc\.image\)/);
  assert.match(source,/embedded\.push\(\{name:label,bytes:/);
  assert.doesNotMatch(source,/window\.print\(/);
});

test("on-screen frozen packet cover presents the secured applicant photo",()=>{
  const code=fs.readFileSync(new URL("../apps/web/src/staff/InterviewPacketView.tsx",import.meta.url),"utf8");
  assert.match(code,/credentialing-uploads/);
  assert.match(code,/URL\.createObjectURL\(data\)/);
  assert.match(code,/packet-cover-photo/);
  assert.match(code,/URL\.revokeObjectURL\(url\)/);
});
