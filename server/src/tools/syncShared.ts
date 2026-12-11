// Copy server/src/shared/*.ts (not tests) to web/src/shared/ byte for byte.
//   npm run sync-shared
// server/ and web/ have separate package.json files (no npm workspaces), so the
// browser gets an exact copy. src/shared/sync.test.ts fails if they drift.

import { copyFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const SHARED_SRC = fileURLToPath(new URL("../shared/", import.meta.url));
export const SHARED_WEB = fileURLToPath(new URL("../../../web/src/shared/", import.meta.url));

export const isSharedSource = (f: string) => f.endsWith(".ts") && !f.endsWith(".test.ts");

function main(): void {
  mkdirSync(SHARED_WEB, { recursive: true });
  const src = readdirSync(SHARED_SRC).filter(isSharedSource);
  for (const f of readdirSync(SHARED_WEB)) if (!src.includes(f)) rmSync(SHARED_WEB + f);
  for (const f of src) copyFileSync(SHARED_SRC + f, SHARED_WEB + f);
  console.log(`synced ${src.length} files -> web/src/shared/: ${src.join(", ")}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
