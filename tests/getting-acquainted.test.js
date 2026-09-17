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
    phone: "555-0100",
    address: { line1: "1 Main", city: "Toledo", state: "OH", postalCode: "43604" },
    hintedRegionCode: "east",
    hintedDistrictName: "Ind-Oh",
    countryOfBirth: "United States",
    dateOfBirth: "1990-01-01",
    pastor: { name: "Pat Pastor", email: "pat@example.com", phone: "555-0101", supportive: true },
    howLearnedAboutOpenBible: "My church",
    whyInterested: "Calling",
    fellowshipLength: "10 years",
    whySeekingCredential: "Pastoral work",
    godsCall: "I sensed a call in youth group.",
    ministryPreparation: "INSTE Discipleship 1 and 2",
    familyAttitude: "Supportive",
    churchName: "Open Bible Church",
    marital: { status: "single", previousMarriages: false },
    spouse: { name: "", previousMarriages: false }
  });
  assert.deepEqual(errors, []);
});

test("Jotform marriage conditions require structured private details", () => {
  const input = {
    firstName: "Jane", lastName: "Example", email: "jane@example.com", phone: "555-0100",
    address: { line1: "1 Main", city: "Toledo", state: "OH", postalCode: "43604" },
    hintedRegionCode: "east", hintedDistrictName: "Ind-Oh", countryOfBirth: "United States",
    dateOfBirth: "1990-01-01", churchName: "Open Bible Church",
    pastor: { name: "Pat Pastor", email: "pat@example.com", phone: "555-0101", supportive: true },
    howLearnedAboutOpenBible: "Church", whyInterested: "Calling", fellowshipLength: "10 years",
    whySeekingCredential: "Ministry", godsCall: "Calling", ministryPreparation: "Study",
    familyAttitude: "Supportive",
    marital: { status: "married", previousMarriages: true, previousMarriageDisposition: "divorce",
      divorceCount: 1, circumstances: ["Before salvation"] },
    spouse: { name: "Alex Example", previousMarriages: true, previousMarriageDisposition: "annulled",
      annulmentCount: 1, circumstances: ["Other"], circumstancesExplanation: "Private explanation" }
  };
  assert.deepEqual(validateGettingAcquainted(input), []);
  assert.ok(validateGettingAcquainted({ ...input, spouse: { ...input.spouse, circumstancesExplanation: "" } })
    .some((error) => error.includes("explanation")));
});
