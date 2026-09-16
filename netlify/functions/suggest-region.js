import { json } from "./_http.js";
import { suggestRegionCode, suggestDistrict, REGION_NAMES } from "../../packages/shared/regions.js";

export async function handler(event) {
  if (event.httpMethod === "OPTIONS") return json(204, {});
  const state = event.queryStringParameters?.state || JSON.parse(event.body || "{}").state;
  const code = suggestRegionCode(state);
  const district = suggestDistrict({ regionCode: code, state });
  return json(200, {
    suggestedRegionCode: code,
    suggestedRegionName: code ? REGION_NAMES[code] : null,
    suggestedDistrict: district,
    note: "Region is assigned from mailing state. District is auto-assigned only when the state maps to one East district."
  });
}
