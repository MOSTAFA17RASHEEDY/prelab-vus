// Canonical JSON: the same object always gives the same bytes, and so the same hash.
// Used by the Phase 3 seal (server) and the Phase 4 lock (browser).
//
// Rules: object keys sorted by UTF-16 code unit order (JS default sort),
// no whitespace, arrays keep their order, `undefined` object fields are dropped,
// numbers use JavaScript's shortest round-trip form (JSON.stringify).
//
// SHARED FILE: pure TypeScript, no Node or browser APIs. The source of truth is
// server/src/shared/. web/src/shared/ is a copy made by `npm run sync-shared`.

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("non-finite number in canonical JSON");
    if (value === undefined) throw new Error("undefined is not valid JSON");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}
