// Canonical JSON + SHA-256: the same object always gives the same bytes and hash.
// Used by the Phase 3 seal now, and by the Phase 4 lock (browser, Web Crypto) later.
//
// Rules: object keys sorted by UTF-16 code unit order (JS default sort),
// no whitespace, arrays keep their order, `undefined` object fields are dropped,
// numbers use JavaScript's shortest round-trip form (JSON.stringify).

import { createHash } from "node:crypto";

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

export function sha256Hex(text: string | Buffer): string {
  return createHash("sha256").update(text).digest("hex");
}
