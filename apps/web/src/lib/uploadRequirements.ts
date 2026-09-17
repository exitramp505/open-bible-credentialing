import type { LiveApplicantContext } from "./liveApplicant";

function normalizedCountry(value: unknown) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

const UNITED_STATES_ALIASES = new Set([
  "us",
  "usa",
  "unitedstates",
  "unitedstatesofamerica"
]);

export function requiresImmigrationUpload(context: LiveApplicantContext | null) {
  if (!context) return false;
  const country =
    context.applicationFormAnswers?.countryOfBirth ??
    context.gettingAcquaintedAnswers?.countryOfBirth;
  const normalized = normalizedCountry(country);
  if (!normalized) return false;
  return !UNITED_STATES_ALIASES.has(normalized);
}
