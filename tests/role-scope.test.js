import { test } from "node:test";
import assert from "node:assert/strict";

/** Mirrors role_scope_check: NULL is not a wildcard. */
function roleAllowed({ roleKey, regionId, districtId }) {
  switch (roleKey) {
    case "national_administrator":
      return regionId == null && districtId == null;
    case "district_director":
      return regionId != null && districtId != null;
    case "red":
    case "credentialing_manager":
    case "regional_administrator":
    case "interview_coordinator":
    case "doctrinal_reviewer":
    case "advocate":
      return regionId != null && districtId == null;
    default:
      return false;
  }
}

function userHasRole(assignment, role, resourceRegionId, resourceDistrictId) {
  if (!roleAllowed(assignment)) return false;
  if (assignment.roleKey !== role) return false;
  if (role === "national_administrator") return true;
  if (role === "district_director") {
    return resourceDistrictId != null && assignment.districtId === resourceDistrictId && assignment.regionId === resourceRegionId;
  }
  return resourceRegionId != null && assignment.regionId === resourceRegionId;
}

const EAST = "east-id";
const PACIFIC = "pacific-id";
const OHIO = "ohio-id";

test("East CM cannot see a Pacific application", () => {
  const eastCm = { roleKey: "credentialing_manager", regionId: EAST, districtId: null };
  assert.equal(userHasRole(eastCm, "credentialing_manager", EAST, OHIO), true);
  assert.equal(userHasRole(eastCm, "credentialing_manager", PACIFIC, null), false);
});

test("DD cannot see a pre-routing application with null district", () => {
  const dd = { roleKey: "district_director", regionId: EAST, districtId: OHIO };
  assert.equal(userHasRole(dd, "district_director", EAST, null), false);
  assert.equal(userHasRole(dd, "district_director", EAST, OHIO), true);
});

test("unscoped CM cannot be granted", () => {
  assert.equal(roleAllowed({ roleKey: "credentialing_manager", regionId: null, districtId: null }), false);
});

test("national admin is unscoped on purpose", () => {
  assert.equal(roleAllowed({ roleKey: "national_administrator", regionId: null, districtId: null }), true);
});
