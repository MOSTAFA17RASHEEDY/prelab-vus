import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { canonicalJson } from "./canonical.js";
import { sha256Hex } from "../lib/nodeHash.js";
import { LOCKS_KEY, LockStore, REVEALS_KEY, createLock, lockHash, verifyLock, type KeyValueStore } from "./lock.js";
import { PREDICTED_LABEL, type SimResult } from "./types.js";

class MemoryStore implements KeyValueStore {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

const fixed = (iso: string) => () => new Date(iso);

function prediction(over: Partial<SimResult> = {}): SimResult {
  return {
    variantId: "17:43045705:T:C",
    experiment: "cell_function_assay",
    status: "predicted",
    method: "calibrated_model",
    predictedClass: "LOF",
    predictedScoreInterval: [-2.83, -0.12],
    confidence: 0.63,
    classProbabilities: { FUNC: 0.26, INT: 0.11, LOF: 0.63 },
    reason: "test",
    caveats: [],
    evidenceIds: ["vartype:17:43045705:T:C", "am:17:43045705:T:C", "calib:calib-v1"],
    modelVersion: "calib-v1",
    label: PREDICTED_LABEL,
    ...over,
  };
}

describe("lock hash", () => {
  it("is stable: same prediction and time -> same hash, whatever the key order", async () => {
    const p = prediction();
    const reordered = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(p).reverse()))) as SimResult;
    const t = "2026-12-11T10:00:00.000Z";
    assert.equal(await lockHash(p, t), await lockHash(reordered, t));
    // and it is exactly SHA-256 of the canonical record (same bytes as the server seal path)
    assert.equal(await lockHash(p, t), sha256Hex(canonicalJson({ v: 1, lockedAt: t, prediction: p })));
  });

  it("changes when the time or any field changes", async () => {
    const t = "2026-12-11T10:00:00.000Z";
    const h = await lockHash(prediction(), t);
    assert.notEqual(h, await lockHash(prediction(), "2026-12-11T10:00:00.001Z"));
    assert.notEqual(h, await lockHash(prediction({ confidence: 0.64 }), t));
    assert.notEqual(h, await lockHash(prediction({ predictedClass: "FUNC" }), t));
  });

  it("detects tampering", async () => {
    const rec = await createLock(prediction(), fixed("2026-12-11T10:00:00.000Z"));
    assert.equal(await verifyLock(rec), true);
    assert.equal(await verifyLock({ ...rec, prediction: { ...rec.prediction, predictedClass: "FUNC" } }), false);
    assert.equal(await verifyLock({ ...rec, lockedAt: "2026-12-10T10:00:00.000Z" }), false);
  });

  it("refuses to lock something that is not a PREDICTED result", async () => {
    await assert.rejects(createLock({ ...prediction(), label: "lab" as typeof PREDICTED_LABEL }));
  });
});

describe("LockStore (localStorage)", () => {
  it("locks once per variant/experiment/model and keeps the first lock", async () => {
    const s = new LockStore(new MemoryStore());
    const a = await s.lock(prediction(), fixed("2026-12-11T10:00:00.000Z"));
    const b = await s.lock(prediction({ confidence: 0.99 }), fixed("2026-12-11T11:00:00.000Z"));
    assert.equal(a.alreadyLocked, false);
    assert.equal(b.alreadyLocked, true);
    assert.equal(b.record.sha256, a.record.sha256);
    assert.equal(s.locks().length, 1);
    assert.ok(s.find("17:43045705:T:C", "cell_function_assay", "calib-v1"));
  });

  it("reveal needs a lock, compares, and is write-once", async () => {
    const s = new LockStore(new MemoryStore());
    await assert.rejects(s.reveal("0".repeat(64), { class: "LOF", source: "demo_reveal" }));
    const { record } = await s.lock(prediction(), fixed("2026-12-11T10:00:00.000Z"));
    const r1 = await s.reveal(record.sha256, { class: "LOF", score: -2.1, source: "demo_reveal" }, {}, fixed("2026-12-11T10:05:00.000Z"));
    assert.equal(r1.comparison.outcome, "match");
    assert.equal(r1.comparison.scoreInInterval, true);
    const r2 = await s.reveal(record.sha256, { class: "FUNC", source: "demo_reveal" });
    assert.equal(r2.alreadyRevealed, true);
    assert.equal(r2.reveal.outcome, "match"); // the first reveal stands
    assert.equal(s.reveals().length, 1);
  });

  it("refuses to reveal a lock that was edited in storage", async () => {
    const kv = new MemoryStore();
    const s = new LockStore(kv);
    const { record } = await s.lock(prediction(), fixed("2026-12-11T10:00:00.000Z"));
    const edited = [{ ...record, prediction: { ...record.prediction, predictedClass: "FUNC" } }];
    kv.setItem(LOCKS_KEY, JSON.stringify(edited));
    await assert.rejects(s.reveal(record.sha256, { class: "FUNC", source: "demo_reveal" }), /changed/);
  });

  it("keeps unreadable storage aside instead of deleting it", () => {
    const kv = new MemoryStore();
    kv.setItem(REVEALS_KEY, "{not json");
    const s = new LockStore(kv);
    assert.deepEqual(s.reveals(), []);
    assert.ok([...kv.data.keys()].some((k) => k.startsWith(`${REVEALS_KEY}.corrupt.`)));
  });
});
