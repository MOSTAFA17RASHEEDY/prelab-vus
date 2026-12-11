import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";

import { resetRateLimits } from "./agent/security.js";
import { app } from "./app.js";
import { hiddenLabResult } from "./data/hiddenLabels.js";
import { loadPublicVariants } from "./data/load.js";
import { createLock, lockHash } from "./shared/lock.js";
import type { SimResult } from "./shared/types.js";

let base = "";
let server: ReturnType<typeof app.listen>;
before(async () => {
  resetRateLimits();
  await new Promise<void>((ok) => {
    server = app.listen(0, () => ok());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const all = loadPublicVariants().variants;
const hiddenMissense = all.find((v) => v.split === "test" && v.type === "missense" && v.am)!;
const FAKE_KEY = "AIzaFAKEKEY_1234567890abcdef";

async function call(path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, body === undefined ? { headers } : { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
}

describe("API", () => {
  it("health says BYOK with no server key", async () => {
    const r = await call("/api/health");
    assert.equal(r.json.llm.serverKey, false);
  });

  it("meta gives class cut-offs from the MaveDB export and the seal", async () => {
    const m = (await call("/api/meta")).json;
    assert.deepEqual(m.sgeClasses.classes.map((c: { code: string }) => c.code), ["FUNC", "INT", "LOF"]);
    assert.equal(m.seal.sha256, "8546801332ddeb9a3394a269ffc6a3f5d427640db42b5093c668ab10fd8fbbb2");
    assert.ok(m.publicScoreRange[0] < m.publicScoreRange[1]);
  });

  it("variant list and detail never include lab results", async () => {
    const list = await call("/api/variants", undefined, { "X-Client-Id": "list" });
    assert.equal(list.json.variants.length, 3893);
    assert.ok(!list.text.includes('"sge"'));
    const one = await call(`/api/variants/${hiddenMissense.id}`);
    assert.ok(!("sge" in one.json));
    assert.equal(one.json.hiddenLabResult, true);
    assert.equal((await call("/api/variants/17:1:A:G")).status, 404);
  });

  it("plan works with no key and refuses a malformed key", async () => {
    const ok = await call("/api/plan", { variantId: hiddenMissense.id }, { "X-Client-Id": "plan-a" });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.report.source, "template");
    assert.equal(ok.json.llm.mode, "off");
    const bad = await call("/api/plan", { variantId: hiddenMissense.id }, { "X-Client-Id": "plan-b", "X-Gemini-Api-Key": "not a key!" });
    assert.equal(bad.status, 400);
    assert.equal(bad.json.badKey, true);
  });

  it("never echoes the API key", async () => {
    const r = await call("/api/plan", { question: "c.1A>G" }, { "X-Client-Id": "plan-c", "X-Gemini-Api-Key": FAKE_KEY });
    assert.ok(!r.text.includes(FAKE_KEY));
  });

  it("rate-limits the plan endpoint per client", async () => {
    let last = 0;
    for (let i = 0; i < 7; i++) last = (await call("/api/plan", { question: "c.1A>G" }, { "X-Client-Id": "flood" })).status;
    assert.equal(last, 429);
  });

  it("streams trace steps then the result", async () => {
    const r = await call("/api/plan/stream", { variantId: hiddenMissense.id }, { "X-Client-Id": "stream" });
    assert.equal((r.text.match(/event: step/g) ?? []).length, 7);
    assert.match(r.text, /event: done/);
  });

  it("evidence endpoint applies the strength setting", async () => {
    const r = await call("/api/evidence", { variantId: hiddenMissense.id, strengths: { ps3: "supporting", bs3: "supporting" } });
    assert.deepEqual(r.json.whatIf.strengths, { ps3: "supporting", bs3: "supporting" });
  });
});

describe("reveal (demo): only after a valid lock of PreLab's own prediction", () => {
  it("reveals the sealed lab result and compares", async () => {
    const pred = (await call("/api/simulate", { variantId: hiddenMissense.id })).json as SimResult;
    const lock = await createLock(pred);
    const r = await call("/api/reveal", { lock }, { "X-Client-Id": "rev" });
    assert.equal(r.status, 200);
    const lab = hiddenLabResult(hiddenMissense.id)!;
    assert.equal(r.json.real.class, lab.class);
    assert.equal(r.json.fairTest, true);
    assert.ok(["match", "partial", "mismatch"].includes(r.json.comparison.outcome));
    const added = r.json.evidence.after.added as { code: string }[];
    assert.deepEqual(added.map((a) => a.code), lab.class === "LOF" ? ["PS3"] : lab.class === "FUNC" ? ["BS3"] : []);
  });

  it("refuses: no lock, a tampered lock, or a re-hashed forged prediction", async () => {
    assert.equal((await call("/api/reveal", {}, { "X-Client-Id": "rev2" })).status, 400);
    const pred = (await call("/api/simulate", { variantId: hiddenMissense.id })).json as SimResult;
    const lock = await createLock(pred);
    const flipped = { ...pred, predictedClass: pred.predictedClass === "LOF" ? "FUNC" : "LOF" } as SimResult;
    assert.equal((await call("/api/reveal", { lock: { ...lock, prediction: flipped } }, { "X-Client-Id": "rev2" })).status, 400);
    const forged = { ...lock, prediction: flipped, sha256: await lockHash(flipped, lock.lockedAt) };
    assert.equal((await call("/api/reveal", { lock: forged }, { "X-Client-Id": "rev2" })).status, 409);
  });
});
