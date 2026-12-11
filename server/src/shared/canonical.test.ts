import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { sha256Hex } from "../lib/nodeHash.js";
import { canonicalJson } from "./canonical.js";
import { sha256HexAsync } from "./hash.js";

describe("canonicalJson", () => {
  it("ignores key order", () => {
    const a = { b: 1, a: { y: [3, 2, 1], x: "é" } };
    const b = { a: { x: "é", y: [3, 2, 1] }, b: 1 };
    assert.equal(canonicalJson(a), canonicalJson(b));
    assert.equal(canonicalJson(a), '{"a":{"x":"é","y":[3,2,1]},"b":1}');
  });

  it("keeps array order and drops undefined fields", () => {
    assert.equal(canonicalJson({ a: [1, 2], u: undefined }), '{"a":[1,2]}');
    assert.notEqual(canonicalJson([1, 2]), canonicalJson([2, 1]));
  });

  it("gives a stable SHA-256", () => {
    // sha256 of the UTF-8 bytes of {"a":1}
    assert.equal(sha256Hex(canonicalJson({ a: 1 })), "015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862");
  });

  it("Web Crypto hash (browser path) equals Node's hash (seal path)", async () => {
    const text = canonicalJson({ z: [1, "two", null], a: { b: true } });
    assert.equal(await sha256HexAsync(text), sha256Hex(text));
  });

  it("rejects values that are not valid JSON", () => {
    assert.throws(() => canonicalJson({ a: Number.NaN }));
    assert.throws(() => canonicalJson(undefined));
  });
});
