function getPath(obj, path) {
  const parts = String(path)
    .replace(/^\$\.?/, "")
    .split(".")
    .filter(Boolean);
  let cur = obj;
  for (const part of parts) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = cur[part];
  }
  return cur;
}

function setPath(obj, path, value) {
  const parts = String(path)
    .replace(/^\$\.?/, "")
    .split(".")
    .filter(Boolean);
  if (!parts.length) return obj;
  const clone = structuredClone(obj);
  let cur = clone;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    if (cur[part] == null || typeof cur[part] !== "object") cur[part] = {};
    cur = cur[part];
  }
  cur[parts[parts.length - 1]] = value;
  return clone;
}

/** Staff DTO: replace configured sensitive keys. Never rely on hiding columns in Postgres. */
export function redactAnswers(answers, sensitiveJsonPaths) {
  let next = answers && typeof answers === "object" ? structuredClone(answers) : {};
  for (const path of sensitiveJsonPaths || []) {
    if (getPath(next, path) !== undefined) {
      next = setPath(next, path, { redacted: true });
    }
  }
  return next;
}

export function copySensitivePayload(answers, sensitiveJsonPaths) {
  const payload = {};
  for (const path of sensitiveJsonPaths || []) {
    const value = getPath(answers, path);
    if (value !== undefined) payload[path] = value;
  }
  return payload;
}
