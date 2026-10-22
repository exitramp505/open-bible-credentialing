import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MINISTERIAL_APPLICATION_SECTIONS,
  applicationBirthDate,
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
    tithePolicyAcknowledged: true,
    agreementAccepted: true,
    authorizationAccepted: true,
    backgroundCheckAccepted: true,
    certificationName: "Jordan Example",
    initials: "JE",
    approvalDate: "2026-09-17"
  });
  assert.deepEqual(errors, []);
});

test("birthdate on the application comes from Getting Acquainted", () => {
  assert.equal(applicationBirthDate("1984-03-18", undefined), "1984-03-18");
  assert.equal(applicationBirthDate("1984-03-18", ""), "1984-03-18");
  assert.equal(applicationBirthDate("1984-03-18T00:00:00.000Z", null), "1984-03-18");
});

test("birthdate already entered in an application draft is never overwritten", () => {
  assert.equal(applicationBirthDate("1984-03-18", "1985-10-21"), "1985-10-21");
  assert.equal(applicationBirthDate("1984-03-18", " 1985-10-21 "), "1985-10-21");
});

test("an unavailable or invalid intake date is not replaced with today's date", () => {
  assert.equal(applicationBirthDate("", ""), "");
  assert.equal(applicationBirthDate("02/30/1984", ""), "");
  assert.equal(applicationBirthDate("1984-02-30", ""), "");
  assert.equal(applicationBirthDate("not-a-date", ""), "");
});

test("application date field is wired to the submitted Getting Acquainted date", async () => {
  const fs = (await import('node:fs')).default;
  const page = fs.readFileSync(new URL("../apps/web/src/applicant/LiveMinisterialApplication.tsx", import.meta.url), "utf8");
  assert.match(page, /dateOfBirth: applicationBirthDate\(answers\.dateOfBirth, null\)/);
  assert.match(page, /dateOfBirth: applicationBirthDate\(intakeAnswers\.dateOfBirth, draftAnswers\.dateOfBirth\)/);
});
