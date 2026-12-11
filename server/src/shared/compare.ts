// Compare a locked prediction with a real (or demo-revealed) lab result.
// PLAN.md Phase 4. Deterministic; no LLM.
//
// Outcome on the ordered scale FUNC < INT < LOF:
//   match     same class
//   partial   one step apart (one side is INT)
//   mismatch  opposite ends (FUNC vs LOF)
//   n/a       the virtual experiment abstained, so there is nothing to compare
//
// Triage for partial/mismatch lists POSSIBILITIES, never conclusions. All
// three are always shown, in a fixed order, with facts from the prediction.
// No hidden thresholds decide which one "wins".
//
// SHARED FILE: source of truth is server/src/shared/; web/src/shared/ is a copy.

import { SGE_CLASSES, type SgeClass, type SimResult } from "./types.js";

export type Outcome = "match" | "partial" | "mismatch" | "n/a";

export interface RealResult {
  class: SgeClass;
  /** Lab score in SGE units, if known. */
  score?: number | null;
  source: "demo_reveal" | "user_entry";
}

export interface TriageItem {
  id: "model" | "assay" | "novel";
  title: string;
  detail: string;
}

export interface Comparison {
  outcome: Outcome;
  predictedClass: SgeClass | null;
  realClass: SgeClass;
  /** 0 = same class, 1 = one step, 2 = opposite ends; null when abstained. */
  distance: 0 | 1 | 2 | null;
  /** Was the real score inside the predicted range? null when either is missing. */
  scoreInInterval: boolean | null;
  summary: string;
  triage: TriageItem[];
}

export interface CompareContext {
  /** Benchmark accuracy for this prediction's method (from accuracy.json), if known. */
  benchmarkAccuracyForMethod?: number | null;
}

const ORDER: Record<SgeClass, number> = { FUNC: 0, INT: 1, LOF: 2 };
const NAME: Record<SgeClass, string> = { FUNC: "functional", INT: "intermediate", LOF: "non-functional" };

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

export function validateRealResult(real: RealResult): void {
  if (!real || !SGE_CLASSES.includes(real.class)) throw new Error("real result class must be FUNC, INT or LOF");
  if (real.score !== undefined && real.score !== null && !Number.isFinite(real.score)) {
    throw new Error("real result score must be a finite number");
  }
  if (real.source !== "demo_reveal" && real.source !== "user_entry") throw new Error("unknown real result source");
}

function triage(p: SimResult, real: RealResult, ctx: CompareContext): TriageItem[] {
  const modelFacts: string[] = [];
  if (p.method === "calibrated_model" && p.confidence !== null) modelFacts.push(`The model gave ${pct(p.confidence)} confidence.`);
  if (p.method === "rule") modelFacts.push("This was a rule-based prediction, not a fitted model.");
  if (ctx.benchmarkAccuracyForMethod != null) {
    modelFacts.push(`On the sealed benchmark this method was right ${pct(ctx.benchmarkAccuracyForMethod)} of the time.`);
  }
  modelFacts.push(...p.caveats);

  const assayFacts: string[] = [];
  if (real.score != null) {
    assayFacts.push(`Reported lab score: ${real.score}.`);
    if (p.predictedScoreInterval) {
      const [lo, hi] = p.predictedScoreInterval;
      assayFacts.push(`Predicted range was ${lo} to ${hi}.`);
    }
  }
  assayFacts.push("Check the assay's positive and negative controls and its replicates, and whether the score sits close to a class cut-off.");

  return [
    {
      id: "model",
      title: "The model may be wrong for this variant type or region",
      detail: modelFacts.join(" "),
    },
    {
      id: "assay",
      title: "The lab result may need checking",
      detail: assayFacts.join(" "),
    },
    {
      id: "novel",
      title: "Possibly something new: worth a closer look",
      detail: "If both the model and the assay hold up, this variant may affect BRCA1 in a way the model does not capture.",
    },
  ];
}

export function compare(p: SimResult, real: RealResult, ctx: CompareContext = {}): Comparison {
  validateRealResult(real);
  const scoreInInterval =
    real.score != null && p.predictedScoreInterval
      ? real.score >= p.predictedScoreInterval[0] && real.score <= p.predictedScoreInterval[1]
      : null;

  if (p.status !== "predicted" || !p.predictedClass) {
    return {
      outcome: "n/a",
      predictedClass: null,
      realClass: real.class,
      distance: null,
      scoreInInterval: null,
      summary: `No prediction was made (the virtual experiment abstained). The lab result is ${NAME[real.class]}.`,
      triage: [],
    };
  }

  const distance = Math.abs(ORDER[p.predictedClass] - ORDER[real.class]) as 0 | 1 | 2;
  const outcome: Outcome = distance === 0 ? "match" : distance === 1 ? "partial" : "mismatch";
  const summary =
    outcome === "match"
      ? `Match: predicted ${NAME[p.predictedClass]}, lab result ${NAME[real.class]}.`
      : outcome === "partial"
        ? `Partial: predicted ${NAME[p.predictedClass]}, lab result ${NAME[real.class]} (one step apart).`
        : `Mismatch: predicted ${NAME[p.predictedClass]}, lab result ${NAME[real.class]}.`;

  return {
    outcome,
    predictedClass: p.predictedClass,
    realClass: real.class,
    distance,
    scoreInInterval,
    summary,
    triage: outcome === "match" ? [] : triage(p, real, ctx),
  };
}
