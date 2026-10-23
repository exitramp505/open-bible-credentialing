/** Preview only formats browsers can render consistently; other files remain downloadable. */
export function staffDocumentPreviewKind(fileName) {
  const name = String(fileName || "").toLowerCase();
  if (/\.(?:jpe?g|png|gif|webp|avif|bmp)$/.test(name)) return "image";
  if (/\.pdf$/.test(name)) return "pdf";
  return "unsupported";
}
