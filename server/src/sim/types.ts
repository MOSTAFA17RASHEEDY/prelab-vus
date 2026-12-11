// Types for the virtual-experiment simulators (PLAN.md Phase 2).
// Result types live in ../shared/types.ts (also used by the browser).

import type { SgeClass } from "../shared/types.js";

export { SGE_CLASSES, PREDICTED_LABEL } from "../shared/types.js";
export type { SgeClass, ExperimentId, SimResult } from "../shared/types.js";

export type VariantType =
  | "missense"
  | "synonymous"
  | "nonsense"
  | "start_lost"
  | "stop_lost"
  | "canonical_splice"
  | "splice_region"
  | "intronic"
  | "utr5"
  | "utr3"
  | "frameshift";

/**
 * The 13 exons (MANE numbering) the 2018 SGE lab study tested. The model only
 * ever learned from lab data in these exons; outside them a prediction is an
 * extrapolation. Same list as variants_public.json meta.split.sge_exons
 * (checked in sim.test.ts).
 */
export const TESTED_EXONS: readonly number[] = [2, 3, 4, 5, 15, 16, 17, 18, 19, 20, 21, 22, 23];

/** A variant as stored in server/data/variants_public.json. */
export interface VariantRecord {
  id: string; // GRCh38 "17:pos:ref:alt"
  hgvs_c: string;
  hgvs_p: string | null;
  consequence: string;
  type: VariantType;
  exon: number;
  legacy_exon: number;
  splice_region: boolean;
  aa_pos: number | null;
  /** train / test = in the 2018 SGE data; open = never tested in a lab (Phase 7b). */
  split: "train" | "test" | "open";
  am: { score: number; class: string } | null;
  clinvar: unknown;
  gnomad: unknown;
  sge: { score: number; class: SgeClass } | null;
}

/**
 * The ONLY fields a simulator may see. Lab results (sge) and ClinVar are left
 * out on purpose: the prediction must not use the answer (sge), and ClinVar
 * classifications for BRCA1 may already be based on this same lab data
 * (circularity; PLAN.md Build Log, Phase 1).
 */
export interface SimInput {
  id: string;
  type: VariantType;
  exon: number;
  splice_region: boolean;
  hgvs_c: string;
  hgvs_p: string | null;
  am: { score: number; class: string } | null;
}

export function toSimInput(v: SimInput): SimInput {
  // Copy field by field so nothing else (e.g. sge, clinvar) can pass through.
  return {
    id: v.id,
    type: v.type,
    exon: v.exon,
    splice_region: v.splice_region,
    hgvs_c: v.hgvs_c,
    hgvs_p: v.hgvs_p,
    am: v.am ? { score: v.am.score, class: v.am.class } : null,
  };
}

/** Shape of server/data/calibration.json (written by scripts/calibrate.py). */
export interface Calibration {
  modelVersion: string;
  built: string;
  fittedOn: { split: "train"; file: string; fileSha256: string; trainExons: number[]; missenseN: number };
  classes: SgeClass[];
  missense: {
    model: "multinomial_logistic";
    feature: "am_score";
    referenceClass: "FUNC";
    theta: { INT: [number, number]; LOF: [number, number] };
    scoreInterval: {
      coverageTarget: number;
      quantiles: [number, number];
      bins: { lo: number; hi: number; n: number; interval: [number, number] }[];
    };
    trainClassCounts: Record<string, number>;
  };
  rules: Record<
    "nonsense" | "canonical_splice",
    {
      predictedClass: SgeClass;
      trainN: number;
      trainCounts: Record<SgeClass, number>;
      confidence: number;
      interval: [number, number];
    }
  >;
  cv: {
    method: string;
    n: number;
    accuracy: number;
    recall: Record<SgeClass, number | null>;
    log_loss: number;
    interval_coverage: number;
  };
  golden: { am_score: number; probs: Record<SgeClass, number>; predictedClass: SgeClass; interval: [number, number] }[];
}
