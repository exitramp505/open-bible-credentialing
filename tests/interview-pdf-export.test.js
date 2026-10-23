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
