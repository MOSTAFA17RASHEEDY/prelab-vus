// Applies the calibration fitted by scripts/calibrate.py (train split only).
// The formulas must match the Python exactly; calibration.test.ts checks the
// "golden" examples written by the script.

import type { Calibration, SgeClass } from "./types.js";

/** P(FUNC), P(INT), P(LOF) for an AlphaMissense score (softmax; FUNC logit = 0). */
export function missenseProbabilities(cal: Calibration, amScore: number): Record<SgeClass, number> {
  const [bInt, wInt] = cal.missense.theta.INT;
  const [bLof, wLof] = cal.missense.theta.LOF;
  const z = [0, bInt + wInt * amScore, bLof + wLof * amScore];
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return { FUNC: e[0]! / s, INT: e[1]! / s, LOF: e[2]! / s };
}

/** Most probable class. Ties keep the first class in FUNC, INT, LOF order (same as Python's max). */
export function argmaxClass(p: Record<SgeClass, number>): SgeClass {
  let best: SgeClass = "FUNC";
  for (const k of ["INT", "LOF"] as const) if (p[k] > p[best]) best = k;
  return best;
}

/** 80% score interval: the bin of train missense with a similar AlphaMissense score. */
export function missenseInterval(cal: Calibration, amScore: number): [number, number] {
  const bins = cal.missense.scoreInterval.bins;
  for (const b of bins) if (amScore < b.hi) return [b.interval[0], b.interval[1]];
  const last = bins[bins.length - 1]!;
  return [last.interval[0], last.interval[1]];
}
