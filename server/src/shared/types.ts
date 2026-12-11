// Result types used by both the server (simulators, Comparator) and the browser
// (lock, compare, accuracy record).
//
// SHARED FILE: source of truth is server/src/shared/; web/src/shared/ is a copy.

export type SgeClass = "FUNC" | "INT" | "LOF";
export const SGE_CLASSES: readonly SgeClass[] = ["FUNC", "INT", "LOF"] as const;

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
