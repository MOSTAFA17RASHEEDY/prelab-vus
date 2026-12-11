// "Is this experiment worth it?" (PLAN.md Phase 5).
// Current points -> what tier would we reach if the REAL assay showed
// non-functional (add PS3) or functional (add BS3)? worth_it = at least one
// possible result changes the tier.
//
// The virtual (PREDICTED) result NEVER adds PS3/BS3. It is used only for an
// optional planning estimate: the predicted chance that the real assay moves
// the tier. Only a real result (RealResult) can add points: withRealResult().
//
// Default strength: Fayer S, et al. AJHG 108(12):2248-2258 (2021), PMC8715144:
// BRCA1 SGE OddsPath 52.4 (abnormal) and 0.02 (normal) = PS3 / BS3 Strong;
// codes applied to normal and abnormal results only (INT gets none).
// OddsPath -> strength: Brnich SE, et al. Genome Med 12:3 (2020), PMC6938631,
// Table 3 (> 18.7 = PS3; < 0.053 = BS3). docs/SOURCES.md §4, VERIFIED.
//
// SHARED FILE: source of truth is server/src/shared/; web/src/shared/ is a copy.

import { signedPoints, tierFromPoints, type Strength, type Tier } from "./acmg.js";
import { validateRealResult, type RealResult } from "./compare.js";
import { summarizeItems, type EvidenceItem, type EvidenceSummary } from "./evidence.js";
import { PREDICTED_LABEL, type SgeClass, type SimResult } from "./types.js";

export type Ps3Strength = Strength;
/** Brnich 2020 Table 3 has no very strong benign level. */
export type Bs3Strength = Exclude<Strength, "very_strong">;

export interface FunctionalStrengths {
  ps3: Ps3Strength;
  bs3: Bs3Strength;
}

export const DEFAULT_FUNCTIONAL_STRENGTHS: Readonly<FunctionalStrengths> = { ps3: "strong", bs3: "strong" };

export interface OutcomeTier {
  assayResult: SgeClass;
  code: "PS3" | "BS3" | null;
  strength: Strength | null;
  points: number | null;
  tier: Tier;
  changesTier: boolean;
}

export interface WhatIf {
  variantId: string;
  currentPoints: number | null;
  currentTier: Tier;
  strengths: FunctionalStrengths;
  ifNonFunctional: OutcomeTier;
  ifIntermediate: OutcomeTier;
  ifFunctional: OutcomeTier;
  worth_it: boolean;
  reason: string;
  /**
   * PREDICTED chance (from the virtual experiment's class probabilities) that
   * the real assay changes the tier. A planning estimate, never evidence.
   * null when there is no calibrated prediction.
   */
  predictedChanceOfTierChange: number | null;
}

function checkStrengths(s: FunctionalStrengths): void {
  const ok: Strength[] = ["supporting", "moderate", "strong", "very_strong"];
  // Runtime check too: settings come from the browser.
  if (!ok.includes(s.ps3)) throw new Error("PS3 strength must be supporting, moderate, strong or very_strong");
  if (!ok.includes(s.bs3) || (s.bs3 as Strength) === "very_strong") throw new Error("BS3 strength must be supporting, moderate or strong");
}

/** The ACMG item a REAL functional result adds (none for intermediate). */
export function functionalItem(variantId: string, assayResult: SgeClass, s: FunctionalStrengths, evidenceId: string): (EvidenceItem & { code: "PS3" | "BS3" }) | null {
  if (assayResult === "INT") return null;
  const pathogenic = assayResult === "LOF";
  const strength = pathogenic ? s.ps3 : s.bs3;
  const direction = pathogenic ? "pathogenic" : "benign";
  return {
    code: pathogenic ? "PS3" : "BS3",
    direction,
    strength,
    points: signedPoints(direction, strength),
    reason: pathogenic ? "Real cell function assay result: non-functional." : "Real cell function assay result: functional.",
    source: "Fayer-2021",
    evidenceId,
  };
}

function outcome(ev: EvidenceSummary, assayResult: SgeClass, s: FunctionalStrengths): OutcomeTier {
  const it = functionalItem(ev.variantId, assayResult, s, `whatif:${ev.variantId}`);
  if (ev.points === null || !it) {
    return { assayResult, code: it?.code ?? null, strength: it?.strength ?? null, points: ev.points, tier: ev.tier, changesTier: false };
  }
  const points = ev.points + it.points;
  const tier = tierFromPoints(points);
  return { assayResult, code: it.code, strength: it.strength, points, tier, changesTier: tier !== ev.tier };
}

export function whatIf(ev: EvidenceSummary, strengths: FunctionalStrengths = DEFAULT_FUNCTIONAL_STRENGTHS, prediction?: SimResult | null): WhatIf {
  checkStrengths(strengths);
  const ifNonFunctional = outcome(ev, "LOF", strengths);
  const ifIntermediate = outcome(ev, "INT", strengths);
  const ifFunctional = outcome(ev, "FUNC", strengths);
  const worth_it = ifNonFunctional.changesTier || ifFunctional.changesTier;

  let reason: string;
  if (ev.standAlone === "BA1") reason = "Not worth it for classification: the variant is too common (BA1, stand-alone benign). No assay result can change that.";
  else if (worth_it) {
    const moves = [ifNonFunctional, ifFunctional].filter((o) => o.changesTier).map((o) => `a ${o.assayResult === "LOF" ? "non-functional" : "functional"} result would move it to ${o.tier}`);
    reason = `Worth it: ${moves.join("; ")}.`;
  } else reason = `Not worth it for classification: neither result moves it out of ${ev.tier} with the current evidence and strengths.`;

  let chance: number | null = null;
  if (prediction) {
    if (prediction.label !== PREDICTED_LABEL) throw new Error("prediction must be a PREDICTED virtual result");
    if (prediction.variantId !== ev.variantId) throw new Error("prediction is for a different variant");
    const p = prediction.classProbabilities;
    if (p && prediction.status === "predicted") {
      chance = (ifNonFunctional.changesTier ? p.LOF : 0) + (ifFunctional.changesTier ? p.FUNC : 0);
      chance = Math.round(chance * 1000) / 1000;
    }
  }

  return {
    variantId: ev.variantId,
    currentPoints: ev.points,
    currentTier: ev.tier,
    strengths: { ...strengths },
    ifNonFunctional,
    ifIntermediate,
    ifFunctional,
    worth_it,
    reason,
    predictedChanceOfTierChange: chance,
  };
}

/** Add a REAL lab result as PS3/BS3. A PREDICTED result is refused. */
export function withRealResult(ev: EvidenceSummary, real: RealResult, strengths: FunctionalStrengths = DEFAULT_FUNCTIONAL_STRENGTHS): EvidenceSummary {
  if ((real as unknown as { label?: unknown }).label === PREDICTED_LABEL) throw new Error("a PREDICTED result is never lab evidence");
  validateRealResult(real);
  checkStrengths(strengths);
  if (ev.items.some((i) => i.code === "PS3" || i.code === "BS3")) throw new Error("functional evidence already added; the same assay is not counted twice");
  const it = functionalItem(ev.variantId, real.class, strengths, `lab:${ev.variantId}`);
  const items = it ? [...ev.items, it] : ev.items;
  return summarizeItems(ev.variantId, items, { clinvar: ev.clinvar, notEvaluated: ev.notEvaluated, caveats: ev.caveats });
}
