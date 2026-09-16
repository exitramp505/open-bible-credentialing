import { test } from "node:test";
import assert from "node:assert/strict";
import {
  districtsForRegion,
  isOfficialDistrict,
  suggestDistrict,
  suggestRegionCode
} from "../packages/shared/regions.js";

test("Ohio suggests East", () => {
  assert.equal(suggestRegionCode("OH"), "east");
});

test("California suggests Pacific", () => {
  assert.equal(suggestRegionCode("ca"), "pacific");
});

test("unknown state is null, not a fake region", () => {
  assert.equal(suggestRegionCode("ZZ"), null);
});

test("Florida is South East and Ohio is East", () => {
  assert.equal(suggestRegionCode("FL"), "southeast");
  assert.equal(suggestRegionCode("OH"), "east");
});

test("New Mexico maps to Mountain Plains and DC maps to East", () => {
  assert.equal(suggestRegionCode("NM"), "mountain_plains");
  assert.equal(suggestRegionCode("DC"), "east");
});

test("East has six official districts", () => {
  assert.deepEqual(
    districtsForRegion("east").map((row) => row.label),
    ["Great Lakes", "IND-OH", "Mid-OH", "Allegheny", "Atlantic", "South"]
  );
});

test("unambiguous East states auto-assign a district", () => {
  assert.equal(suggestDistrict({ state: "MI" }), "Great Lakes");
  assert.equal(suggestDistrict({ state: "IN" }), "IND-OH");
  assert.equal(suggestDistrict({ state: "PA" }), "Allegheny");
  assert.equal(suggestDistrict({ state: "MA" }), "Atlantic");
  assert.equal(suggestDistrict({ state: "KY" }), "South");
});

test("split and unconfirmed East states are not guessed", () => {
  assert.equal(suggestDistrict({ state: "OH" }), null);
  assert.equal(suggestDistrict({ state: "NY" }), null);
  assert.equal(suggestDistrict({ state: "VA" }), null);
  assert.equal(suggestDistrict({ state: "NJ" }), null);
});

test("Pacific has no published district list, so typed names are allowed", () => {
  assert.equal(districtsForRegion("pacific").length, 0);
  assert.equal(isOfficialDistrict("pacific", "California"), true);
  assert.equal(isOfficialDistrict("east", "Ohio"), false);
  assert.equal(isOfficialDistrict("east", "IND-OH"), true);
});
