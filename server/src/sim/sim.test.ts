import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { loadCalibration, loadPublicVariants } from "../data/load.js";
import { argmaxClass, missenseInterval, missenseProbabilities } from "./calibration.js";
import {
  ABSTAIN_REASON,
  PREDICTED_LABEL,
  RNA_ABSTAIN_REASON,
  cellFunctionAssay,
  rnaSplicingAssay,
  runExperiment,
  type SimInput,
  type VariantType,
} from "./index.js";

const cal = loadCalibration();

function variant(type: VariantType, extra: Partial<SimInput> = {}): SimInput {
  return {
    id: "17:43045705:T:C",
    type,
    exon: 22,
    splice_region: false,
    hgvs_c: "NM_007294.4:c.5565A>G",
    hgvs_p: null,
    am: null,
    ...extra,
  };
}

describe("calibration matches scripts/calibrate.py", () => {
  it("reproduces every golden example exactly", () => {
    assert.ok(cal.golden.length >= 5);
    for (const g of cal.golden) {
      const p = missenseProbabilities(cal, g.am_score);
      for (const k of ["FUNC", "INT", "LOF"] as const) {
        assert.ok(Math.abs(p[k] - g.probs[k]) < 1e-12, `P(${k}) at ${g.am_score}: ${p[k]} vs ${g.probs[k]}`);
      }
      assert.equal(argmaxClass(p), g.predictedClass);
      assert.deepEqual(missenseInterval(cal, g.am_score), g.interval);
    }
  });

  it("was fitted on the train split only", () => {
    assert.equal(cal.fittedOn.split, "train");
    const testExons = new Set(
      loadPublicVariants().variants.filter((v) => v.split === "test").map((v) => v.exon),
    );
    for (const e of cal.fittedOn.trainExons) assert.ok(!testExons.has(e), `exon ${e} is a test exon`);
  });

  it("probabilities sum to 1 across the score range", () => {
    for (let x = 0; x <= 1.0001; x += 0.05) {
      const p = missenseProbabilities(cal, x);
      assert.ok(Math.abs(p.FUNC + p.INT + p.LOF - 1) < 1e-12);
    }
  });
});

describe("cellFunctionAssay branches", () => {
  it("missense -> calibrated prediction", () => {
    const r = cellFunctionAssay(variant("missense", { am: { score: 0.97, class: "likely_pathogenic" } }), cal);
    assert.equal(r.status, "predicted");
    assert.equal(r.method, "calibrated_model");
    assert.equal(r.predictedClass, "LOF");
    assert.ok(r.classProbabilities);
    assert.equal(r.confidence, r.classProbabilities.LOF);
    assert.ok(r.predictedScoreInterval && r.predictedScoreInterval[0] <= r.predictedScoreInterval[1]);
    assert.deepEqual(r.evidenceIds, ["vartype:17:43045705:T:C", "am:17:43045705:T:C", `calib:${cal.modelVersion}`]);
    assert.equal(r.label, PREDICTED_LABEL);
    assert.equal(r.modelVersion, "calib-v1");
  });

  it("missense with a low score -> FUNC", () => {
    const r = cellFunctionAssay(variant("missense", { am: { score: 0.08, class: "likely_benign" } }), cal);
    assert.equal(r.predictedClass, "FUNC");
  });

  it("missense next to a splice junction gets a caveat", () => {
    const r = cellFunctionAssay(variant("missense", { splice_region: true, am: { score: 0.5, class: "ambiguous" } }), cal);
    assert.ok(r.caveats.some((c) => c.includes("splicing")));
  });

  it("missense without an AlphaMissense score -> abstain", () => {
    const r = cellFunctionAssay(variant("missense"), cal);
    assert.equal(r.status, "abstained");
    assert.equal(r.predictedClass, null);
  });

  it("nonsense -> rule LOF with train-measured confidence", () => {
    const r = cellFunctionAssay(variant("nonsense"), cal);
    assert.equal(r.status, "predicted");
    assert.equal(r.method, "rule");
    assert.equal(r.predictedClass, "LOF");
    assert.equal(r.confidence, cal.rules.nonsense.confidence);
    assert.deepEqual(r.predictedScoreInterval, cal.rules.nonsense.interval);
    assert.ok(r.evidenceIds.includes(`rule:nonsense@${cal.modelVersion}`));
    assert.equal(r.caveats.length, 0);
  });

  it("nonsense in the last exon gets the NMD caveat", () => {
    const r = cellFunctionAssay(variant("nonsense", { exon: 23 }), cal);
    assert.ok(r.caveats.some((c) => c.includes("nonsense-mediated decay")));
  });

  it("canonical splice -> rule LOF", () => {
    const r = cellFunctionAssay(variant("canonical_splice"), cal);
    assert.equal(r.predictedClass, "LOF");
    assert.equal(r.confidence, cal.rules.canonical_splice.confidence);
  });

  it("frameshift -> rule LOF with no confidence (not measured)", () => {
    const r = cellFunctionAssay(variant("frameshift"), cal);
    assert.equal(r.predictedClass, "LOF");
    assert.equal(r.confidence, null);
    assert.equal(r.predictedScoreInterval, null);
  });

  for (const t of ["synonymous", "intronic", "splice_region", "utr5", "utr3", "start_lost", "stop_lost"] as const) {
    it(`${t} -> abstain`, () => {
      const r = cellFunctionAssay(variant(t, { am: { score: 0.9, class: "likely_pathogenic" } }), cal);
      assert.equal(r.status, "abstained");
      assert.equal(r.reason, ABSTAIN_REASON);
      assert.equal(r.predictedClass, null);
      assert.equal(r.confidence, null);
      assert.equal(r.label, PREDICTED_LABEL);
    });
  }
});

describe("rnaSplicingAssay", () => {
  it("always abstains", () => {
    for (const t of ["missense", "canonical_splice", "splice_region"] as const) {
      const r = rnaSplicingAssay(variant(t), cal);
      assert.equal(r.status, "abstained");
      assert.equal(r.reason, RNA_ABSTAIN_REASON);
      assert.equal(r.experiment, "rna_splicing_assay");
    }
  });
});

describe("no leakage and determinism", () => {
  it("lab result and ClinVar fields cannot change the prediction", () => {
    const v = { ...variant("missense", { am: { score: 0.7, class: "likely_pathogenic" } }) };
    const withFunc = { ...v, sge: { score: 0.1, class: "FUNC" }, clinvar: { significance: "Benign" } };
    const withLof = { ...v, sge: { score: -2.5, class: "LOF" }, clinvar: { significance: "Pathogenic" } };
    assert.deepEqual(cellFunctionAssay(withFunc as SimInput, cal), cellFunctionAssay(withLof as SimInput, cal));
  });

  it("same input gives the same output", () => {
    const v = variant("missense", { am: { score: 0.42, class: "ambiguous" } });
    assert.deepEqual(runExperiment("cell_function_assay", v, cal), runExperiment("cell_function_assay", v, cal));
  });

  it("runs on every public variant and returns a valid result", () => {
    const counts: Record<string, number> = {};
    for (const v of loadPublicVariants().variants) {
      const r = cellFunctionAssay(v, cal);
      counts[`${r.status}:${r.method}`] = (counts[`${r.status}:${r.method}`] ?? 0) + 1;
      assert.equal(r.variantId, v.id);
      if (r.status === "predicted") {
        assert.ok(r.predictedClass);
        if (r.confidence !== null) assert.ok(r.confidence > 0 && r.confidence <= 1);
        if (r.predictedScoreInterval) assert.ok(r.predictedScoreInterval[0] <= r.predictedScoreInterval[1]);
      } else {
        assert.equal(r.predictedClass, null);
      }
    }
    assert.equal(counts["predicted:calibrated_model"], 2077);
    assert.equal((counts["predicted:rule"] ?? 0) > 0, true);
  });
});
