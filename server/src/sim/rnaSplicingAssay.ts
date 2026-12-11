// Virtual RNA splicing assay: listed so the Designer can recommend it, but this
// prototype has no validated simulator for it (PLAN.md Phase 2). Always abstains.

import { PREDICTED_LABEL, type Calibration, type SimInput, type SimResult } from "./types.js";

export const RNA_ABSTAIN_REASON =
  "no RNA splicing simulator in this prototype (planned for the future); a real RNA assay is needed";

export function rnaSplicingAssay(v: SimInput, cal: Calibration): SimResult {
  return {
    variantId: v.id,
    experiment: "rna_splicing_assay",
    status: "abstained",
    method: "none",
    predictedClass: null,
    predictedScoreInterval: null,
    confidence: null,
    classProbabilities: null,
    reason: RNA_ABSTAIN_REASON,
    caveats: [],
    evidenceIds: [`vartype:${v.id}`],
    modelVersion: cal.modelVersion,
    label: PREDICTED_LABEL,
  };
}
