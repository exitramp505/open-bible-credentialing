import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MINISTERIAL_APPLICATION_SECTIONS,
  validateMinisterialApplication,
  visibleApplicationField
} from "../packages/shared/ministerial-application.js";

test("ministerial application exposes expected major sections", () => {
  assert.deepEqual(
    MINISTERIAL_APPLICATION_SECTIONS.map((section) => section.key),
    [
      "personal",
      "church_spiritual",
      "ministry_credentials",
      "education",
      "family",
      "criminal_civil",
      "statements_standards",
      "approvals"
    ]
  );
});

test("conditional explanation field only shows when triggered", () => {
  const criminalSection = MINISTERIAL_APPLICATION_SECTIONS.find(
    (section) => section.key === "criminal_civil"
  );
  const explanation = criminalSection.fields.find(
    (field) => field.key === "criminalConvictionExplanation"
  );
  assert.equal(visibleApplicationField(explanation, { criminalConviction: "no" }), false);
  assert.equal(visibleApplicationField(explanation, { criminalConviction: "yes" }), true);
});

test("application cannot submit without required acknowledgements", () => {
  const errors = validateMinisterialApplication({
    fullName: "Jordan Example",
    email: "jordan@example.com"
  });
  assert.ok(errors.some((error) => error.includes("Agreement")));
  assert.ok(errors.some((error) => error.includes("Background Check")));
});

test("minimal complete application passes validation", () => {
  const errors = validateMinisterialApplication({
    fullName: "Jordan Example",
    email: "jordan@example.com",
    phoneNumber: "(419) 555-1234",
    spiritBaptized: "yes",
    prayInTongues: "yes",
    humanSexualityStandard: true,
    statementsOfFaith: true,
    ministerialCovenantEthics: true,
    officialStatements: true,
    substanceStandard: true,
    agreementAccepted: true,
    authorizationAccepted: true,
    backgroundCheckAccepted: true,
    certificationName: "Jordan Example",
    initials: "JE",
    approvalDate: "2026-09-17"
  });
  assert.deepEqual(errors, []);
});
