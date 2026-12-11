// Types shared by the virtual-experiment simulators (PLAN.md Phase 2).

export type SgeClass = "FUNC" | "INT" | "LOF";
export const SGE_CLASSES: readonly SgeClass[] = ["FUNC", "INT", "LOF"] as const;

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
  split: "train" | "test";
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

export type ExperimentId = "cell_function_assay" | "rna_splicing_assay";

export const PREDICTED_LABEL = "PREDICTED — not lab evidence" as const;

export interface SimResult {
  variantId: string;
  experiment: ExperimentId;
  status: "predicted" | "abstained";
  method: "calibrated_model" | "rule" | "none";
  predictedClass: SgeClass | null;
  /** Predicted SGE function score range (lab units, log2 scale; 0 = median synonymous). */
  predictedScoreInterval: [number, number] | null;
  /** Calibrated probability of predictedClass; null when it could not be measured. */
  confidence: number | null;
  classProbabilities: Record<SgeClass, number> | null;
  reason: string;
  caveats: string[];
  evidenceIds: string[];
  modelVersion: string;
  label: typeof PREDICTED_LABEL;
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
