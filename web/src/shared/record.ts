// The accuracy record (PLAN.md Phase 4): the committed sealed benchmark and the
// visitor's own demo reveals, shown SIDE BY SIDE and never added together.
// The benchmark is fixed and public; the visitor's record is local to their
// browser and mostly re-uses benchmark variants.
//
// SHARED FILE: source of truth is server/src/shared/; web/src/shared/ is a copy.

import type { Outcome } from "./compare.js";

export interface OutcomeSummary {
  n: number;
  match: number;
  partial: number;
  mismatch: number;
  notApplicable: number;
  /** match / (match + partial + mismatch); null when nothing was compared. */
  accuracy: number | null;
}

export function summarizeOutcomes(outcomes: Outcome[]): OutcomeSummary {
  const c = { match: 0, partial: 0, mismatch: 0, "n/a": 0 } as Record<Outcome, number>;
  for (const o of outcomes) c[o]++;
  const compared = c.match + c.partial + c.mismatch;
  return {
    n: outcomes.length,
    match: c.match,
    partial: c.partial,
    mismatch: c.mismatch,
    notApplicable: c["n/a"],
    accuracy: compared ? c.match / compared : null,
  };
}

/** The fields of server/data/accuracy.json that the record shows. */
export interface BenchmarkAccuracy {
  modelVersion: string;
  seal: { sha256: string; commit: string; sealedAt: string };
  overall: { n: number; predicted: number; abstain_rate: number | null; accuracy: number | null };
}

export interface AccuracyRecord {
  benchmark: {
    modelVersion: string;
    variants: number;
    predicted: number;
    accuracy: number | null;
    abstainRate: number | null;
    sealSha256: string;
    sealCommit: string;
    sealedAt: string;
  };
  visitor: OutcomeSummary & { scope: "this browser only" };
  note: string;
}

export function accuracyRecord(benchmark: BenchmarkAccuracy, visitorOutcomes: Outcome[]): AccuracyRecord {
  return {
    benchmark: {
      modelVersion: benchmark.modelVersion,
      variants: benchmark.overall.n,
      predicted: benchmark.overall.predicted,
      accuracy: benchmark.overall.accuracy,
      abstainRate: benchmark.overall.abstain_rate,
      sealSha256: benchmark.seal.sha256,
      sealCommit: benchmark.seal.commit,
      sealedAt: benchmark.seal.sealedAt,
    },
    visitor: { ...summarizeOutcomes(visitorOutcomes), scope: "this browser only" },
    note: "The sealed benchmark and your own reveals are shown separately and never added together.",
  };
}
