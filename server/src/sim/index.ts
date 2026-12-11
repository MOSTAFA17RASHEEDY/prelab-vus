import { cellFunctionAssay } from "./cellFunctionAssay.js";
import { rnaSplicingAssay } from "./rnaSplicingAssay.js";
import type { Calibration, ExperimentId, SimInput, SimResult } from "./types.js";

export { cellFunctionAssay, ABSTAIN_REASON } from "./cellFunctionAssay.js";
export { rnaSplicingAssay, RNA_ABSTAIN_REASON } from "./rnaSplicingAssay.js";
export * from "./types.js";

export function runExperiment(experiment: ExperimentId, v: SimInput, cal: Calibration): SimResult {
  switch (experiment) {
    case "cell_function_assay":
      return cellFunctionAssay(v, cal);
    case "rna_splicing_assay":
      return rnaSplicingAssay(v, cal);
  }
}
