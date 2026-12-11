// Virtual cell function assay (PLAN.md Phase 2).
// Predicts what the BRCA1 saturation genome editing (SGE) assay would report:
// FUNC (functional), INT (intermediate) or LOF (non-functional), plus a score
// range in the assay's own units. Deterministic: no LLM, no randomness.
//
// Branches:
//   missense                      -> calibrated AlphaMissense model (calib-v1)
//   nonsense / canonical splice   -> rule: predicted LOF (confidence measured on train)
//   frameshift                    -> rule: predicted LOF (no train data: confidence unknown)
//   everything else               -> ABSTAIN

import { argmaxClass, missenseInterval, missenseProbabilities } from "./calibration.js";
import { PREDICTED_LABEL, TESTED_EXONS, type Calibration, type SimInput, type SimResult, toSimInput } from "./types.js";

export const ABSTAIN_REASON = "no validated simulator for this variant type in this prototype";
export const EXTRAPOLATION_CAVEAT =
  "Outside the 13 exons the 2018 lab study tested: the model never saw lab results from this part of BRCA1, so this prediction is an extrapolation and its accuracy here is unknown.";

/** Caveats that depend on where the variant is. Empty for every variant in the SGE data, so sealed predictions are unchanged. */
function regionCaveats(v: SimInput): string[] {
  return TESTED_EXONS.includes(v.exon) ? [] : [EXTRAPOLATION_CAVEAT];
}

const LAST_EXON = 23; // BRCA1 MANE transcript ENST00000357654 has 23 exons

function pct(x: number): string {
  return `${Math.round(x * 1000) / 10}%`;
}

function base(v: SimInput, cal: Calibration): Pick<SimResult, "variantId" | "experiment" | "modelVersion" | "label"> {
  return { variantId: v.id, experiment: "cell_function_assay", modelVersion: cal.modelVersion, label: PREDICTED_LABEL };
}

function abstain(v: SimInput, cal: Calibration, reason: string, evidenceIds: string[] = []): SimResult {
  return {
    ...base(v, cal),
    status: "abstained",
    method: "none",
    predictedClass: null,
    predictedScoreInterval: null,
    confidence: null,
    classProbabilities: null,
    reason,
    caveats: [],
    evidenceIds: [`vartype:${v.id}`, ...evidenceIds],
  };
}

export function cellFunctionAssay(variant: SimInput, cal: Calibration): SimResult {
  const v = toSimInput(variant); // strip anything a simulator must not see

  if (v.type === "missense") {
    if (!v.am) return abstain(v, cal, "missense variant without an AlphaMissense score; cannot predict");
    const probs = missenseProbabilities(cal, v.am.score);
    const cls = argmaxClass(probs);
    const caveats: string[] = [
      ...regionCaveats(v),
      `Model check on held-out train exons: ${pct(cal.cv.accuracy)} accuracy; it almost never predicts INT (INT recall ${pct(cal.cv.recall.INT ?? 0)}).`,
    ];
    if (v.splice_region) {
      caveats.push("This variant is next to an exon-intron junction. AlphaMissense scores the protein change only, not possible splicing effects.");
    }
    return {
      ...base(v, cal),
      status: "predicted",
      method: "calibrated_model",
      predictedClass: cls,
      predictedScoreInterval: missenseInterval(cal, v.am.score),
      confidence: probs[cls],
      classProbabilities: probs,
      reason:
        `Missense variant. AlphaMissense score ${v.am.score.toFixed(3)} was mapped to the SGE assay with a model ` +
        `fitted on ${cal.fittedOn.missenseN} train missense variants (${cal.modelVersion}). ` +
        `Most likely result: ${cls} (${pct(probs[cls])}).`,
      caveats,
      evidenceIds: [`vartype:${v.id}`, `am:${v.id}`, `calib:${cal.modelVersion}`],
    };
  }

  if (v.type === "nonsense" || v.type === "canonical_splice") {
    const r = cal.rules[v.type];
    const what = v.type === "nonsense" ? "creates a stop codon" : "changes a canonical splice site (intron position ±1 or ±2)";
    const caveats: string[] = regionCaveats(v);
    if (v.type === "nonsense" && v.exon === LAST_EXON) {
      caveats.push("Stop codon in the last exon: the mRNA may escape nonsense-mediated decay, so a shortened protein could be made.");
    }
    return {
      ...base(v, cal),
      status: "predicted",
      method: "rule",
      predictedClass: r.predictedClass,
      predictedScoreInterval: [r.interval[0], r.interval[1]],
      confidence: r.confidence,
      classProbabilities: null,
      reason:
        `Rule: this variant ${what}, which usually stops BRCA1 from working. ` +
        `On train data this rule was right for ${r.trainCounts.LOF} of ${r.trainN} variants of this type.`,
      caveats,
      evidenceIds: [`vartype:${v.id}`, `rule:${v.type}@${cal.modelVersion}`],
    };
  }

  if (v.type === "frameshift") {
    return {
      ...base(v, cal),
      status: "predicted",
      method: "rule",
      predictedClass: "LOF",
      predictedScoreInterval: null,
      confidence: null,
      classProbabilities: null,
      reason: "Rule: a frameshift changes the reading frame, which usually stops BRCA1 from working.",
      caveats: [...regionCaveats(v), "The SGE data has no frameshift variants, so this rule's accuracy was not measured; no confidence or score range is given."],
      evidenceIds: [`vartype:${v.id}`, `rule:frameshift@${cal.modelVersion}`],
    };
  }

  return abstain(v, cal, ABSTAIN_REASON);
}
