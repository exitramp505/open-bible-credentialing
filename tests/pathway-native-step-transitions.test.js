import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  nextApplicantPathwayAction,
  nativeApplicantStepRoute,
  isAccessiblePathwayStep
} from "../packages/shared/pathway-navigation.js";

const read = (path) => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");
const step = (stepKey, stepType, nativeRoute = null, blocks = []) => ({
  stepKey,
  title: stepKey,
  stepType,
  ownerKind: "applicant",
  nativeRoute,
  externalUrl: null,
  blocks,
  complete: false
});

test("finishing Before you begin goes into the actual ministerial application", () => {
  const pathway = {
    sections: [
      { sectionKey: "credential_application", steps: [
        step("before_application", "content", null, [{ blockType: "paragraph" }]),
        step("ministerial_application", "form", "/me/application"),
        step("application_fee", "payment", null, [{ blockType: "paragraph" }]),
        step("upload_documents", "upload", "/me/uploads")
      ]}
    ]
  };
  const next = nextApplicantPathwayAction(pathway, "credential_application", "before_application");
  assert.equal(next.route, "/me/application");
  assert.equal(next.stepKey, "ministerial_application");
  assert.equal(next.dedicated, true);
});

test("finishing Prepare for the Assessment goes to the real doctrinal assessment", () => {
  const pathway = {
    sections: [
      { sectionKey: "doctrine", steps: [
        step("prepare_doctrine", "content", null, [{ blockType: "heading" }]),
        step("doctrinal_exam", "assessment", "/me/doctrine")
      ]}
    ]
  };
  const next = nextApplicantPathwayAction(pathway, "doctrine", "prepare_doctrine");
  assert.equal(next.route, "/me/doctrine");
  assert.equal(next.stepType, "assessment");
  assert.equal(next.dedicated, true);
});

test("continuing a normal lesson still reaches the next learner lesson", () => {
  const pathway = { sections: [{ sectionKey: "intro", steps: [
    step("lesson_a", "content", null, [{ blockType: "paragraph" }]),
    step("empty_staff", "staff_review", null),
    step("lesson_b", "content", null, [{ blockType: "paragraph" }])
  ]}] };
  const next = nextApplicantPathwayAction(pathway, "intro", "lesson_a");
  assert.equal(next.route, "/me/pathway/intro/lesson_b");
  assert.equal(next.dedicated, false);
  assert.equal(nextApplicantPathwayAction(pathway, "intro", "lesson_b"), null);
});

test("native workflow routing only permits known application paths and correct types", () => {
  assert.equal(nativeApplicantStepRoute(step("form", "form", "https://attacker.example/collect")), null);
  assert.equal(nativeApplicantStepRoute(step("wrong", "form", "/me/doctrine")), null);
  assert.equal(nativeApplicantStepRoute(step("assess", "assessment", "/me/doctrine")), "/me/doctrine");
  assert.equal(nativeApplicantStepRoute(step("up", "upload", "/me/uploads")), "/me/uploads");
  assert.equal(isAccessiblePathwayStep(step("empty", "staff_review")), false);
});

test("Pathway introduction honors progress and checks doctrine readiness before opening assessment", () => {
  const page = read("apps/web/src/applicant/LivePathwayStep.tsx");
  assert.match(page, /nextApplicantPathwayAction\(pathway,sectionKey,stepKey\)/);
  assert.match(page, /nextIsDoctrine=next\?\.route==="\/me\/doctrine"/);
  assert.match(page, /getApplicantDoctrineContext\(\)/);
  assert.match(page, /doctrine\?\.canStart\|\|doctrine\?\.attempt/);
  assert.match(page, /if\(next&&canContinue\)navigate\(next\.route\)/);
  assert.match(page, /Mark preparation complete/);
  assert.match(page, /I've read this — start my application/);
  assert.match(page, /three-hour timer/);
  assert.doesNotMatch(page, /nextLearningStep\(/);
});

test("Applicant dashboard shows the real forms in their pathway section with correct eligibility", () => {
  const page = read("apps/web/src/applicant/LiveApplicantHome.tsx");
  assert.match(page, /nativeApplicantStepRoute\(step\)/);
  assert.match(page, /section\.displaySteps\.map/);
  assert.match(page, /"Start application"/);
  assert.match(page, /"Start assessment"/);
  assert.match(page, /"Opens after references are underway"/);
  assert.match(page, /blocked: !\(doctrine\?\.canStart \|\| doctrine\?\.attempt\)/);
  assert.match(page, /blocked: !applicationComplete/);
  assert.match(page, /<div className=\{className\} key=\{step\.stepKey\}/);
  assert.match(page, /nativeRoute \|\| applicantStepPath/);
});
