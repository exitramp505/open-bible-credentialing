import test from "node:test";
import assert from "node:assert/strict";
import { formatUsPhone, isCompleteUsPhone, phoneDigits } from "../packages/shared/phone.js";
import { validateGettingAcquainted } from "../packages/shared/getting-acquainted.js";

test("formats 10-digit US phone numbers as they are entered", () => {
  assert.equal(formatUsPhone(""), "");
  assert.equal(formatUsPhone("419"), "(419)");
  assert.equal(formatUsPhone("41955"), "(419) 55");
  assert.equal(formatUsPhone("4195551234"), "(419) 555-1234");
  assert.equal(formatUsPhone("1-419-555-1234"), "(419) 555-1234");
  assert.equal(phoneDigits("(419) 555-1234"), "4195551234");
});

test("rejects incomplete US numbers", () => {
  assert.equal(isCompleteUsPhone("(419) 555-123"), false);
  assert.equal(isCompleteUsPhone("4195551234"), true);
  assert.equal(isCompleteUsPhone("14195551234"), true);
  assert.equal(isCompleteUsPhone("41955512345"), false);
});

test("Getting Acquainted requires ten digits for applicant and pastor", () => {
  const input = {
    firstName: "Jordan", lastName: "Test", email: "jordan@example.org",
    phone: "(419) 555-123", address: { line1: "1 Main", city: "Toledo", state: "OH", postalCode: "43612" },
    countryOfBirth: "United States", dateOfBirth: "1990-01-01",
    pastor: { name: "Pastor Test", phone: "(419) 555-4321", email: "pastor@example.org", supportive: true },
    howLearnedAboutOpenBible: "Church", whyInterested: "Ministry",
    fellowshipLength: "One year", whySeekingCredential: "Calling",
    godsCall: "Serving", ministryPreparation: "Training", familyAttitude: "Supportive",
    marital: { status: "single" }
  };
  assert.ok(validateGettingAcquainted(input).some((msg) => msg.includes("Your phone number")));
  input.phone = "(419) 555-1234";
  input.pastor.phone = "(419) 555-432";
  assert.ok(validateGettingAcquainted(input).some((msg) => msg.includes("Pastor")));
  input.pastor.phone = "(419) 555-4321";
  assert.deepEqual(validateGettingAcquainted(input), []);
});
