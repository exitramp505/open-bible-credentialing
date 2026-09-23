import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("country choices are shared, broad, alphabetized, and default to the United States",()=>{
  const countries=read("apps/web/src/lib/countries.ts");
  assert.match(countries,/Afghanistan/);
  assert.match(countries,/Zimbabwe/);
  assert.match(countries,/United States/);
  assert.match(countries,/localeCompare\(b, "en"\)/);
  assert.match(countries,/DEFAULT_COUNTRY = "United States"/);
});

test("Getting Acquainted uses the shared country dropdown for country of birth",()=>{
  const page=read("apps/web/src/public-intake/GettingAcquainted.tsx");
  assert.match(page,/COUNTRIES, DEFAULT_COUNTRY/);
  assert.match(page,/countryOfBirth: DEFAULT_COUNTRY/);
  assert.match(page,/<label>Country of Birth<\/label>[\s\S]*?<select value=\{form\.countryOfBirth\}/);
  assert.match(page,/COUNTRIES\.map/);
});

test("ministerial application uses country dropdowns and United States defaults",()=>{
  const page=read("apps/web/src/applicant/LiveMinisterialApplication.tsx");
  assert.match(page,/COUNTRIES, DEFAULT_COUNTRY/);
  assert.match(page,/countryOfCurrentCitizenship = DEFAULT_COUNTRY/);
  assert.match(page,/fieldDef\.key === "countryOfBirth" \|\| fieldDef\.key === "countryOfCurrentCitizenship"/);
  assert.match(page,/COUNTRIES\.map/);
});

test("form selects use a consistent comfortable control height site-wide",()=>{
  const css=read("apps/web/src/styles.css");
  assert.match(css,/form select \{/);
  assert.match(css,/height:\s*44px/);
  assert.match(css,/-webkit-appearance:\s*none/);
  assert.match(css,/background-position:\s*right 14px center/);
});
