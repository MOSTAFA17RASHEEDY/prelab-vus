import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { compare } from "./compare.js";
import { accuracyRecord, summarizeOutcomes } from "./record.js";
import { PREDICTED_LABEL, type SgeClass, type SimResult } from "./types.js";

function pred(cls: SgeClass | null, over: Partial<SimResult> = {}): SimResult {
  return {
    variantId: "17:1:A:G",
    experiment: "cell_function_assay",
    status: cls ? "predicted" : "abstained",
    method: cls ? "calibrated_model" : "none",
    predictedClass: cls,
    predictedScoreInterval: cls ? [-1.0, 0.3] : null,
    confidence: cls ? 0.8 : null,
    classProbabilities: null,
    reason: "",
    caveats: [],
    evidenceIds: [],
    modelVersion: "calib-v1",
    label: PREDICTED_LABEL,
    ...over,
  };
}

describe("compare", () => {
  it("match: same class, no triage", () => {
    const c = compare(pred("FUNC"), { class: "FUNC", score: 0.1, source: "user_entry" });
    assert.equal(c.outcome, "match");
    assert.equal(c.distance, 0);
    assert.equal(c.scoreInInterval, true);
    assert.deepEqual(c.triage, []);
  });

  it("partial: one step apart (INT on one side), with triage", () => {
    for (const [p, r] of [["FUNC", "INT"], ["LOF", "INT"], ["INT", "FUNC"], ["INT", "LOF"]] as const) {
      const c = compare(pred(p), { class: r, source: "demo_reveal" });
      assert.equal(c.outcome, "partial", `${p} vs ${r}`);
      assert.equal(c.distance, 1);
      assert.equal(c.triage.length, 3);
    }
  });

  it("mismatch: FUNC vs LOF, triage lists all three possibilities in a fixed order", () => {
    const c = compare(pred("FUNC", { caveats: ["near a splice junction"] }), { class: "LOF", score: -2.4, source: "demo_reveal" }, { benchmarkAccuracyForMethod: 0.868 });
    assert.equal(c.outcome, "mismatch");
    assert.equal(c.distance, 2);
    assert.equal(c.scoreInInterval, false);
    assert.deepEqual(c.triage.map((t) => t.id), ["model", "assay", "novel"]);
    assert.match(c.triage[0]!.detail, /80%/);
    assert.match(c.triage[0]!.detail, /86\.8%/);
    assert.match(c.triage[0]!.detail, /splice junction/);
    assert.match(c.triage[1]!.detail, /-2\.4/);
  });

  it("n/a when the virtual experiment abstained", () => {
    const c = compare(pred(null), { class: "LOF", source: "demo_reveal" });
    assert.equal(c.outcome, "n/a");
    assert.equal(c.distance, null);
    assert.deepEqual(c.triage, []);
  });

  it("scoreInInterval is null without a score or a range", () => {
    assert.equal(compare(pred("LOF"), { class: "LOF", source: "user_entry" }).scoreInInterval, null);
    assert.equal(compare(pred("LOF", { predictedScoreInterval: null }), { class: "LOF", score: -2, source: "user_entry" }).scoreInInterval, null);
  });

  it("rejects bad real results", () => {
    assert.throws(() => compare(pred("LOF"), { class: "BAD" as SgeClass, source: "user_entry" }));
    assert.throws(() => compare(pred("LOF"), { class: "LOF", score: Number.NaN, source: "user_entry" }));
  });
});

describe("accuracy record", () => {
  it("summarizes visitor outcomes; n/a is not counted in accuracy", () => {
    const s = summarizeOutcomes(["match", "match", "partial", "mismatch", "n/a"]);
    assert.deepEqual(s, { n: 5, match: 2, partial: 1, mismatch: 1, notApplicable: 1, accuracy: 0.5 });
    assert.equal(summarizeOutcomes([]).accuracy, null);
  });

  it("keeps benchmark and visitor numbers separate", () => {
    const r = accuracyRecord(
      { modelVersion: "calib-v1", seal: { sha256: "ab".repeat(32), commit: "1a18d9f", sealedAt: "2026-12-11T11:56:00Z" }, overall: { n: 1197, predicted: 644, abstain_rate: 0.462, accuracy: 0.8773 } },
      ["mismatch"],
    );
    assert.equal(r.benchmark.accuracy, 0.8773);
    assert.equal(r.visitor.accuracy, 0);
    assert.equal(r.visitor.scope, "this browser only");
  });
});

describe("accuracy record with the committed benchmark", () => {
  it("reads server/data/accuracy.json", async () => {
    const { readFileSync } = await import("node:fs");
    const acc = JSON.parse(readFileSync(new URL("../../data/accuracy.json", import.meta.url), "utf8"));
    const r = accuracyRecord(acc, []);
    assert.equal(r.benchmark.sealSha256, "8546801332ddeb9a3394a269ffc6a3f5d427640db42b5093c668ab10fd8fbbb2");
    assert.equal(r.benchmark.variants, 1197);
    assert.equal(r.visitor.n, 0);
  });
});
