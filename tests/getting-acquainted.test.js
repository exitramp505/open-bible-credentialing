import { test } from "node:test";
import assert from "node:assert/strict";
import { validateGettingAcquainted } from "../packages/shared/getting-acquainted.js";

test("empty GA form is invalid", () => {
  const errors = validateGettingAcquainted({});
  assert.ok(errors.length > 3);
});

test("complete GA form passes", () => {
  const errors = validateGettingAcquainted({
    firstName: "Jane",
    lastName: "Example",
    email: "jane@example.com",
    phone: "(419) 555-0100",
    address: { line1: "1 Main", city: "Toledo", state: "OH", postalCode: "43604" },
    countryOfBirth: "United States",
    dateOfBirth: "1990-01-01",
    pastor: { name: "Pat Pastor", email: "pat@example.com", phone: "(419) 555-0101", supportive: true },
    howLearnedAboutOpenBible: "My church",
    whyInterested: "Calling",
    fellowshipLength: "10 years",
    whySeekingCredential: "Pastoral work",
    godsCall: "I sensed a call in youth group.",
    ministryPreparation: "INSTE Discipleship 1 and 2",
    familyAttitude: "Supportive",
    marital: { status: "single", previousMarriages: false }
  });
  assert.deepEqual(errors, []);
});
