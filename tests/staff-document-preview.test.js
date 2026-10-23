import test from "node:test";
import assert from "node:assert/strict";
import {staffDocumentPreviewKind} from "../packages/shared/staff-document-preview.js";
test("browser preview supports the uploaded JPEG files and common images",()=>{
  for(const name of ["photo.jpg","portrait.JPG","scan.jpeg","test.png","example.webp","animated.gif","proof.avif","scan.bmp"]){
    assert.equal(staffDocumentPreviewKind(name),"image",name);
  }
});
test("PDFs can be previewed inline; office files have a download fallback",()=>{
  assert.equal(staffDocumentPreviewKind("transcript.PDF"),"pdf");
  for(const name of ["resume.docx","grades.xlsx","document.heic","attachment.zip","",null]){
    assert.equal(staffDocumentPreviewKind(name),"unsupported",String(name));
  }
});
test("preview only permits known exact extensions, not URL tricks",()=>{
  assert.equal(staffDocumentPreviewKind("photo.jpg.exe"),"unsupported");
  assert.equal(staffDocumentPreviewKind("https://example.org/a.jpg?download"),"unsupported");
});
