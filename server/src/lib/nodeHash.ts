// Synchronous SHA-256 for server-side scripts (seal / evaluate). Same result as
// shared/hash.ts sha256HexAsync for the same text.
import { createHash } from "node:crypto";

export function sha256Hex(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}
