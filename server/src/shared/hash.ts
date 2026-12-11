// SHA-256 with Web Crypto, which exists in browsers (secure context: https or
// localhost) and in Node 19+ as globalThis.crypto.
//
// SHARED FILE: source of truth is server/src/shared/; web/src/shared/ is a copy.

export async function sha256HexAsync(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("Web Crypto (crypto.subtle) is not available; use https or localhost");
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function shortHash(hex: string, n = 12): string {
  return `${hex.slice(0, n)}…`;
}
