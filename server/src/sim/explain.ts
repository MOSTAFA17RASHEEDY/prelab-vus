// "Watch the virtual experiment" (PLAN.md Phase 7b, part B).
//
// Explains, step by step, HOW cellFunctionAssay reached its result, with the
// real data behind it. It does not make a new prediction: `result` is exactly
// what cellFunctionAssay returns, and the numbers shown (neighbour counts, the
// score range) are recomputed from the same training data so a test can prove
// they equal the stored calibration.
//
// Only TRAINING variants (split "train", whose lab results are public) are ever
// shown as "similar variants". Hidden test results never reach this module.

import { missenseInterval, missenseProbabilities } from "./calibration.js";
import { cellFunctionAssay } from "./cellFunctionAssay.js";
import { TESTED_EXONS, type Calibration, type SgeClass, type SimResult, type VariantRecord } from "./types.js";

export type RunStepKind = "input" | "region" | "neighbors" | "model" | "interval" | "rule" | "no_simulator" | "result";

export interface RunNeighbors {
  /** am_bin: training missense variants in the same AlphaMissense bin; variant_type: training variants of the same type. */
  basis: "am_bin" | "variant_type";
  amRange: [number, number] | null;
  type: string | null;
  n: number;
  counts: Record<SgeClass, number>;
  /** Their real lab scores (SGE units), sorted, with each one's lab class. */
  scores: { s: number; c: SgeClass }[];
  /** For a training variant, its own lab result is one of these. */
  includesThisVariant: boolean;
  /** 10th and 90th percentile of the scores: this is the predicted score range. */
  interval: [number, number];
}

export interface ExperimentRun {
  variantId: string;
  experiment: "cell_function_assay";
  modelVersion: string;
  /** How many training missense variants the model was fitted on (from calibration.json). */
  fittedMissenseN: number;
  steps: RunStepKind[];
  input: Pick<VariantRecord, "type" | "hgvs_c" | "hgvs_p" | "exon" | "splice_region" | "am" | "split">;
  region: { exon: number; tested: boolean; testedExons: number[]; trainExons: number[] };
  neighbors: RunNeighbors | null;
  /** The fitted model's probabilities across AlphaMissense scores 0..1 (missense only). */
  curve: { am: number[]; FUNC: number[]; INT: number[]; LOF: number[] } | null;
  result: SimResult;
}

const r4 = (x: number) => Math.round(x * 10000) / 10000;

/** Linear-interpolation quantile, identical to q() in scripts/calibrate.py. */
export function quantile(values: number[], p: number): number {
  const v = [...values].sort((a, b) => a - b);
  if (v.length === 1) return v[0]!;
  const pos = p * (v.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(lo + 1, v.length - 1);
  return v[lo]! + (v[hi]! - v[lo]!) * (pos - lo);
}

function neighborsOf(list: VariantRecord[], cal: Calibration, self: string, basis: RunNeighbors["basis"], amRange: [number, number] | null, type: string | null): RunNeighbors {
  const counts: Record<SgeClass, number> = { FUNC: 0, INT: 0, LOF: 0 };
  const scores = list.map((v) => ({ s: v.sge!.score, c: v.sge!.class })).sort((a, b) => a.s - b.s);
  for (const x of scores) counts[x.c]++;
  const [qlo, qhi] = cal.missense.scoreInterval.quantiles;
  const vals = scores.map((x) => x.s);
  return {
    basis,
    amRange,
    type,
    n: list.length,
    counts,
    scores,
    includesThisVariant: list.some((v) => v.id === self),
    interval: vals.length ? [r4(quantile(vals, qlo)), r4(quantile(vals, qhi))] : [NaN, NaN],
  };
}

/** The AlphaMissense bin that missenseInterval() uses for this score. */
function binIndex(cal: Calibration, am: number): number {
  const bins = cal.missense.scoreInterval.bins;
  const i = bins.findIndex((b) => am < b.hi);
  return i === -1 ? bins.length - 1 : i;
}

export function explainRun(v: VariantRecord, cal: Calibration, publicVariants: readonly VariantRecord[]): ExperimentRun {
  const result = cellFunctionAssay(v, cal);
  const train = publicVariants.filter((x) => x.split === "train" && x.sge !== null);
  const tested = TESTED_EXONS.includes(v.exon);
  const base: ExperimentRun = {
    variantId: v.id,
    experiment: "cell_function_assay",
    modelVersion: cal.modelVersion,
    fittedMissenseN: cal.fittedOn.missenseN,
    steps: ["input", "region"],
    input: { type: v.type, hgvs_c: v.hgvs_c, hgvs_p: v.hgvs_p, exon: v.exon, splice_region: v.splice_region, am: v.am, split: v.split },
    region: { exon: v.exon, tested, testedExons: [...TESTED_EXONS], trainExons: [...cal.fittedOn.trainExons] },
    neighbors: null,
    curve: null,
    result,
  };

  if (result.method === "calibrated_model" && v.am) {
    const bins = cal.missense.scoreInterval.bins;
    const i = binIndex(cal, v.am.score);
    const b = bins[i]!;
    const last = i === bins.length - 1;
    const list = train.filter((x) => x.type === "missense" && x.am && x.am.score >= b.lo && (x.am.score < b.hi || (last && x.am.score === b.hi)));
    const am = Array.from({ length: 101 }, (_, k) => k / 100);
    const probs = am.map((a) => missenseProbabilities(cal, a));
    return {
      ...base,
      steps: ["input", "region", "neighbors", "model", "interval", "result"],
      neighbors: neighborsOf(list, cal, v.id, "am_bin", [b.lo, b.hi], null),
      curve: { am, FUNC: probs.map((p) => r4(p.FUNC)), INT: probs.map((p) => r4(p.INT)), LOF: probs.map((p) => r4(p.LOF)) },
    };
  }

  if (result.method === "rule") {
    const list = train.filter((x) => x.type === v.type);
    return {
      ...base,
      steps: list.length ? ["input", "region", "rule", "neighbors", "result"] : ["input", "region", "rule", "result"],
      neighbors: list.length ? neighborsOf(list, cal, v.id, "variant_type", null, v.type) : null,
    };
  }

  return { ...base, steps: ["input", "region", "no_simulator", "result"] };
}

/** For tests: the interval a run shows must be the one the prediction used. */
export function storedInterval(cal: Calibration, v: VariantRecord): [number, number] | null {
  if (v.type === "missense" && v.am) return missenseInterval(cal, v.am.score);
  const rule = (cal.rules as Record<string, { interval: [number, number] } | undefined>)[v.type];
  return rule ? rule.interval : null;
}
