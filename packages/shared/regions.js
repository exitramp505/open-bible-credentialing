/** Region suggestion from US state — CMC Pathway `_regions.js` as data, not as the org model. */
export const REGION_BY_STATE = Object.freeze({
  WA: "pacific",
  HI: "pacific",
  AK: "pacific",
  AZ: "pacific",
  UT: "pacific",
  CA: "pacific",
  NV: "pacific",
  ID: "pacific",
  OR: "pacific",
  TX: "central",
  OK: "central",
  AR: "central",
  WI: "central",
  MN: "central",
  IA: "central",
  IL: "central",
  MO: "central",
  KS: "central",
  CO: "mountain_plains",
  WY: "mountain_plains",
  NE: "mountain_plains",
  SD: "mountain_plains",
  ND: "mountain_plains",
  MT: "mountain_plains",
  NM: "mountain_plains",
  NH: "east",
  VT: "east",
  MA: "east",
  ME: "east",
  RI: "east",
  CT: "east",
  NJ: "east",
  DE: "east",
  MD: "east",
  WV: "east",
  PA: "east",
  OH: "east",
  VA: "east",
  KY: "east",
  TN: "east",
  IN: "east",
  MI: "east",
  NY: "east",
  DC: "east",
  FL: "southeast",
  GA: "southeast",
  AL: "southeast",
  MS: "southeast",
  LA: "southeast",
  SC: "southeast",
  NC: "southeast",
  PR: "southeast"
});

export const REGION_NAMES = Object.freeze({
  pacific: "Pacific",
  central: "Central",
  mountain_plains: "Mountain Plains",
  east: "East",
  southeast: "South East"
});

export const REGION_ORDER = ["pacific", "central", "mountain_plains", "east", "southeast"];

export const DISPLAY_PREFIX = Object.freeze({
  east: "OBE",
  pacific: "PACIFIC",
  central: "CENTRAL",
  mountain_plains: "MOUNTAIN_PLAINS",
  southeast: "SOUTHEAST"
});

/** Authoritative region from mailing state. Applicant does not choose this. */
export function regionForState(state) {
  return suggestRegionCode(state);
}

export function suggestRegionCode(state) {
  const code = String(state || "")
    .trim()
    .toUpperCase();
  return REGION_BY_STATE[code] || null;
}

function normalizeState(state) {
  return String(state || "")
    .trim()
    .toUpperCase();
}

/** Official East districts from openbibleeast.org/obe-district-map. Other regions have no published list yet. */
export const EAST_DISTRICTS = Object.freeze([
  { code: "great_lakes", label: "Great Lakes" },
  { code: "ind_oh", label: "IND-OH" },
  { code: "mid_oh", label: "Mid-OH" },
  { code: "allegheny", label: "Allegheny" },
  { code: "atlantic", label: "Atlantic" },
  { code: "south", label: "South" }
]);

export const DISTRICTS_BY_REGION = Object.freeze({
  east: EAST_DISTRICTS
});

/**
 * 1:1 mailing-state → East district.
 * Ohio and New York are split on the official map.
 * NJ, MD, DE, VA are East but not auto-assigned until the office confirms them.
 */
export const EAST_DISTRICT_BY_STATE = Object.freeze({
  MI: "Great Lakes",
  IN: "IND-OH",
  PA: "Allegheny",
  ME: "Atlantic",
  NH: "Atlantic",
  VT: "Atlantic",
  MA: "Atlantic",
  RI: "Atlantic",
  CT: "Atlantic",
  KY: "South",
  TN: "South",
  WV: "South"
});

export const DISTRICT_ROUTING_HINTS = Object.freeze({
  OH: "Ohio is split across Great Lakes, IND-OH, and Mid-OH. Pick the district from the list.",
  NY: "New York is split across Atlantic and Allegheny. Pick the district from the list.",
  NJ: "New Jersey is not auto-assigned yet. Pick the East district from the list.",
  MD: "Maryland is not auto-assigned yet. Pick the East district from the list.",
  DE: "Delaware is not auto-assigned yet. Pick the East district from the list.",
  VA: "Virginia is not auto-assigned yet. Pick the East district from the list."
});

export function districtsForRegion(regionCode) {
  return DISTRICTS_BY_REGION[regionCode] || [];
}

export function isOfficialDistrict(regionCode, districtName) {
  const name = String(districtName || "").trim();
  if (!name) return false;
  const list = districtsForRegion(regionCode);
  if (!list.length) return true;
  return list.some((row) => row.label.toLowerCase() === name.toLowerCase());
}

/** Auto-assign only when the state's mapping is 1:1. Never guess a split state. */
export function suggestDistrict({ regionCode, state } = {}) {
  const region = regionCode || regionForState(state);
  if (region !== "east") return null;
  return EAST_DISTRICT_BY_STATE[normalizeState(state)] || null;
}

export function districtRoutingHint({ regionCode, state, districtName } = {}) {
  const region = regionCode || regionForState(state);
  if (districtName) {
    if (region === "east" && districtName === "South") {
      return "Assigned from mailing state. No South District Director is published yet — regional staff or the RED can cover this file.";
    }
    const auto = suggestDistrict({ regionCode: region, state });
    if (auto && auto === districtName) {
      return `Assigned from mailing state (${normalizeState(state)} → ${districtName}). Change it if this is the wrong district.`;
    }
    return "Staff assigned. Change it if this is the wrong district.";
  }
  if (region === "east") {
    return DISTRICT_ROUTING_HINTS[normalizeState(state)] || "This address does not auto-assign. Pick an official East district.";
  }
  return "This region has no published district list yet. Enter the district name, then send to the District Director.";
}
