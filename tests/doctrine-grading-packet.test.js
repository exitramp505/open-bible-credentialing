import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createDoctrineGradingRtf,doctrinePacketEssays} from "../packages/shared/doctrine-grading-packet.js";

const attempt={
  status:"awaiting_grading",
  submittedAt:"2026-10-23T19:10:00Z",
  applicantName:"Sample Applicant",
  attemptNumber:1,
  mode:"written",
  displayId:"INTERNAL-NEVER-EXPORT",
  questions:[
    {id:"hidden-id",questionType:"objective",sortOrder:1,prompt:"Objective secret",correctOptionKeys:["A"]},
    {id:"hidden-essay",questionType:"essay",sortOrder:22,topicLabel:"Biblical Inspiration",prompt:"Choose one",
      options:[{key:"A",text:"What do you believe?"}],rubric:"Alignment and clarity",
      response:{essayOptionKey:"A",essayText:"The applicant writes an essay."}}
  ]
};

test("download contains essay and selected rubric, grader guidance, and space to grade",()=>{
  const rtf=createDoctrineGradingRtf(attempt);
  assert.ok(rtf.includes("Sample Applicant"));
  assert.ok(rtf.includes("The applicant writes an essay"));
  assert.ok(rtf.includes("What do you believe"));
  assert.ok(rtf.includes("Alignment and clarity"));
  assert.ok(rtf.includes("Score: ______ / 7"));
  assert.ok(rtf.includes("Reviewer name"));
  assert.match(rtf,/doctrinal alignment/i);
  assert.doesNotMatch(rtf,/INTERNAL-NEVER-EXPORT|hidden-id|Objective secret|correctOptionKeys/);
});

test("RTF escapes braces, backslashes and preserves nonascii characters",()=>{
  const original={...attempt,applicantName:"Jeanne {One} \\ École",questions:[attempt.questions[1]]};
  const output=createDoctrineGradingRtf(original);
  assert.ok(output.includes("Jeanne \\{One\\}"));
  assert.ok(output.includes("\\u201?"));
});

test("draft essays are never downloadable",()=>{
  assert.throws(()=>createDoctrineGradingRtf({...attempt,status:"in_progress"}));
  assert.equal(doctrinePacketEssays(attempt).length,1);
});

test("both staff doctrine surfaces provide the packet download",()=>{
  for(const file of ["apps/web/src/staff/StaffDoctrine.tsx","apps/web/src/staff/ApplicantDoctrineStep.tsx"]){
    const source=fs.readFileSync(new URL("../"+file,import.meta.url),"utf8");
    assert.match(source,/downloadDoctrineGradingPacket/);
  }
});
