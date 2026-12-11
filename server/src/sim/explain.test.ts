import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { allVariants, loadCalibration, loadOpenVariants, loadPublicVariants } from "../data/load.js";
import { canonicalJson } from "../shared/canonical.js";
import { explainRun, quantile, storedInterval } from "./explain.js";
import { EXTRAPOLATION_CAVEAT, TESTED_EXONS, cellFunctionAssay, type VariantRecord } from "./index.js";

const cal = loadCalibration();
const pub = loadPublicVariants();
const open = loadOpenVariants();

describe("Phase 7b: never-tested variants", () => {
  it("TESTED_EXONS is the SGE exon list of the data build", () => {
    assert.deepEqual([...TESTED_EXONS], (pub.meta as { split: { sge_exons: number[] } }).split.sge_exons);
    assert.deepEqual([...TESTED_EXONS], open.meta.sge_exons);
  });

  it("the sealed predictions are reproduced byte for byte (the seal still holds)", () => {
    const sealed = JSON.parse(readFileSync(new URL("../../data/sealed_predictions.json", import.meta.url), "utf8")) as { predictions: unknown[] };
    const byId = new Map(pub.variants.map((v) => [v.id, v]));
    assert.equal(sealed.predictions.length, 1197);
    for (const p of sealed.predictions as { variantId: string }[]) {
      assert.equal(canonicalJson(cellFunctionAssay(byId.get(p.variantId)!, cal)), canonicalJson(p), p.variantId);
    }
  });

  it("open variants have no lab result and do not repeat an SGE variant", () => {
    const sge = new Set(pub.variants.map((v) => v.id));
    assert.ok(open.variants.length > 15000);
    for (const v of open.variants) {
      assert.equal(v.split, "open");
      assert.equal(v.sge, null);
      assert.equal(sge.has(v.id), false);
    }
    assert.equal(new Set(allVariants().map((v) => v.id)).size, allVariants().length);
  });

  it("a prediction outside the tested exons says it is an extrapolation; inside it does not", () => {
    const outside = open.variants.find((v) => v.type === "missense" && !TESTED_EXONS.includes(v.exon))!;
    const inside = open.variants.find((v) => v.type === "missense" && TESTED_EXONS.includes(v.exon))!;
    const nonsenseOut = open.variants.find((v) => v.type === "nonsense" && !TESTED_EXONS.includes(v.exon))!;
    assert.ok(cellFunctionAssay(outside, cal).caveats.includes(EXTRAPOLATION_CAVEAT));
    assert.ok(cellFunctionAssay(nonsenseOut, cal).caveats.includes(EXTRAPOLATION_CAVEAT));
    assert.ok(!cellFunctionAssay(inside, cal).caveats.includes(EXTRAPOLATION_CAVEAT));
    for (const v of pub.variants) assert.ok(!cellFunctionAssay(v, cal).caveats.includes(EXTRAPOLATION_CAVEAT));
  });
});

describe("Phase 7b: watch the virtual experiment (explainRun)", () => {
  const sample = (pred: (v: VariantRecord) => boolean) => allVariants().find(pred)!;

  it("its result is exactly the simulator's result", () => {
    for (const v of [sample((x) => x.type === "missense" && x.split === "open"), sample((x) => x.type === "nonsense"), sample((x) => x.type === "synonymous")]) {
      assert.deepEqual(explainRun(v, cal, pub.variants).result, cellFunctionAssay(v, cal));
    }
  });

  it("missense: the similar variants are the calibration bin, and their 10-90% range is the predicted range", () => {
    const bins = cal.missense.scoreInterval.bins;
    for (const b of bins) {
      const v = sample((x) => x.type === "missense" && x.split === "open" && !!x.am && x.am.score >= b.lo && x.am.score < b.hi);
      const run = explainRun(v, cal, pub.variants);
      assert.deepEqual(run.steps, ["input", "region", "neighbors", "model", "interval", "result"]);
      assert.equal(run.neighbors!.n, b.n, `bin ${b.lo}-${b.hi}`);
      assert.deepEqual(run.neighbors!.interval, b.interval);
      assert.deepEqual(run.neighbors!.interval, run.result.predictedScoreInterval);
      assert.deepEqual(run.neighbors!.interval, storedInterval(cal, v));
      assert.equal(run.neighbors!.includesThisVariant, false);
      assert.equal(run.curve!.am.length, 101);
    }
  });

  it("rules: the similar variants are the training variants of that type, with the counts the rule reports", () => {
    for (const type of ["nonsense", "canonical_splice"] as const) {
      const v = sample((x) => x.type === type && x.split === "open");
      const run = explainRun(v, cal, pub.variants);
      const rule = cal.rules[type];
      assert.equal(run.neighbors!.n, rule.trainN);
      assert.deepEqual(run.neighbors!.counts, rule.trainCounts);
      assert.deepEqual(run.neighbors!.interval, rule.interval);
    }
  });

  it("never shows a hidden test result or an open variant as a 'similar variant'", () => {
    const trainIds = new Set(pub.variants.filter((v) => v.split === "train").map((v) => v.id));
    const testIds = pub.variants.filter((v) => v.split === "test");
    for (const v of [...testIds.slice(0, 50), ...open.variants.slice(0, 50)]) {
      const run = explainRun(v, cal, pub.variants);
      if (run.neighbors) assert.equal(run.neighbors.includesThisVariant, false);
    }
    // The neighbour scores are a subset of training lab scores.
    const trainScores = new Set(pub.variants.filter((v) => v.sge).map((v) => v.sge!.score));
    const run = explainRun(sample((x) => x.type === "missense" && x.split === "test"), cal, pub.variants);
    assert.ok(run.neighbors!.scores.every((x) => trainScores.has(x.s)));
    assert.ok(trainIds.size > 0);
  });

  it("types without a simulator explain that, and the quantile matches Python's", () => {
    const run = explainRun(sample((x) => x.type === "intronic"), cal, pub.variants);
    assert.deepEqual(run.steps, ["input", "region", "no_simulator", "result"]);
    assert.equal(run.result.status, "abstained");
    assert.equal(quantile([1, 2, 3, 4], 0.1), 1.3);
  });
});
