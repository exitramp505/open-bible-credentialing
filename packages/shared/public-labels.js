/**
 * Editor and form numbers belong to internal pathway records, not to the
 * titles candidates see. Leave the stored source title untouched.
 */
export function publicPathwayTitle(value) {
  return String(value ?? "").replace(/^\s*(?:\d+(?:\.\d+)+\.?|\d{1,2}\.)\s*(?:[-–—:]\s*|\s+)/, "").trim();
}
