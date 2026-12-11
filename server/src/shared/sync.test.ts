import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { SHARED_SRC, SHARED_WEB, isSharedSource } from "../tools/syncShared.js";

describe("web/src/shared is an exact copy of server/src/shared", () => {
  it("has the same files with the same bytes (run `npm run sync-shared` if this fails)", () => {
    const src = readdirSync(SHARED_SRC).filter(isSharedSource).sort();
    const web = readdirSync(SHARED_WEB).sort();
    assert.deepEqual(web, src);
    for (const f of src) assert.ok(readFileSync(SHARED_SRC + f).equals(readFileSync(SHARED_WEB + f)), `${f} differs`);
  });

  it("shared files import nothing from Node or other server folders", () => {
    for (const f of readdirSync(SHARED_SRC).filter(isSharedSource)) {
      const text = readFileSync(SHARED_SRC + f, "utf8");
      for (const m of text.matchAll(/from\s+"([^"]+)"/g)) {
        assert.ok(m[1]!.startsWith("./"), `${f} imports ${m[1]}; shared files may only import each other`);
      }
    }
  });
});
