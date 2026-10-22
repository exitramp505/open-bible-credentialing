// North American ten-digit numbers displayed consistently across credentialing forms.
// The browser formats as applicants type; server validation separately enforces completeness.
export function phoneDigits(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
}

export function isCompleteUsPhone(value) {
  return phoneDigits(value).length === 10;
}

export function formatUsPhone(value) {
  const digits = phoneDigits(value).slice(0, 10);
  if (!digits) return "";
  if (digits.length <= 3) return `(${digits}${digits.length === 3 ? ")" : ""}`;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}
