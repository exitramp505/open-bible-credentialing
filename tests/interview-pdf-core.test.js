import test from "node:test";
import assert from "node:assert/strict";
import {buildRasterPdf,eligiblePacketDocuments,packetPublicFields,safePacketFilename} from "../packages/shared/interview-pdf-core.js";

test("export uses applicant - region - Credentialing name, without obsolete identifiers",()=>{
  const packet={snapshot:{applicant:{name:"Preferred",legalName:"Test George Williams",region:"Open Bible East",displayId:"OBE-2026-0003"}}};
  assert.equal(safePacketFilename(packet),"Test George Williams - Open Bible East - Credentialing.pdf");
  assert.equal(safePacketFilename({snapshot:{applicant:{name:"A/B:* Name",region:"East?"}}}),"AB Name - East - Credentialing.pdf");
  const flattened=packetPublicFields({name:"Applicant",personId:"secret",applicationId:"secret",displayId:"OBE",
    mailingAddress:{line1:"Home",city:"Toledo"},backgroundStatus:"not_requested",
    criminalConvictionExplanation:"test",ssn:"TOP SECRET"});
  assert.deepEqual(flattened.map(x=>x.label),["Name","Mailing Address · Line1","Mailing Address · City","Background Status","Criminal Conviction Explanation"]);
  assert.ok(flattened.every(x=>!String(x.value).includes("SECRET")));
});

test("packet imports only eligible source upload types, excluding immigration",()=>{
 const docs=[{kind:"photo",storagePath:"p1"},{kind:"resume",storagePath:"p2"},{kind:"transcripts",storagePath:"p3"},
   {kind:"immigration",storagePath:"p4"},{kind:"background",storagePath:"p5"}];
 assert.deepEqual(eligiblePacketDocuments(docs).map(x=>x.storagePath),["p1","p2","p3"]);
});

test("generated PDF holds pages and embedded original files, not just filenames",()=>{
 const jpeg=new Uint8Array([255,216,255,217]);
 const result=buildRasterPdf([{jpeg,width:612,height:792},{jpeg,width:612,height:792}],
   [{name:"resume.docx",bytes:new Uint8Array([65,66,67,68])}]);
 const text=new TextDecoder("latin1").decode(result);
 assert.ok(text.startsWith("%PDF-1.7"));
 assert.match(text,/\/Type \/Catalog/);
 assert.match(text,/\/Type \/Page\b/);
 assert.match(text,/\/Count 2/);
 assert.match(text,/\/Subtype \/Image/);
 assert.match(text,/\/EmbeddedFiles/);
 assert.match(text,/\/Filespec/);
 assert.match(text,/resume.docx/);
 assert.match(text,/startxref\n\d+\n%%EOF/);
 assert.ok(result.length>600);
 assert.throws(()=>buildRasterPdf([]),/empty/);
});
