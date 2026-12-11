// Loads the small pre-built JSON files in server/data/ (written by scripts/).
// test_labels.json is deliberately NOT loaded here: only the Phase 3 evaluation
// (after the seal commit) and the demo reveal endpoint may read it.

import { readFileSync } from "node:fs";
import type { Calibration, VariantRecord } from "../sim/types.js";

const DATA_DIR = new URL("../../data/", import.meta.url);

function readJson<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(name, DATA_DIR), "utf8")) as T;
}

let calibration: Calibration | undefined;
interface PublicVariants {
  meta: unknown;
  variants: VariantRecord[];
}

let variants: PublicVariants | undefined;

export function loadCalibration(): Calibration {
  return (calibration ??= readJson<Calibration>("calibration.json"));
}

export function loadPublicVariants(): PublicVariants {
  return (variants ??= readJson<PublicVariants>("variants_public.json"));
}

// --- Phase 6 -----------------------------------------------------------------

export interface ExperimentInfo {
  id: "cell_function_assay" | "rna_splicing_assay";
  name: string;
  whatItMeasures: string;
  readoutClasses: { class: string; label: string; meaning: string }[];
  whenToUse: string;
  simulatorAvailable: boolean;
}

let experiments: ExperimentInfo[] | undefined;
export function loadExperiments(): ExperimentInfo[] {
  return (experiments ??= readJson<{ experiments: ExperimentInfo[] }>("experiments.json").experiments);
}

let accuracy: import("../shared/record.js").BenchmarkAccuracy & Record<string, unknown> | undefined;
export function loadAccuracy() {
  return (accuracy ??= readJson<NonNullable<typeof accuracy>>("accuracy.json"));
}

let index: Map<string, VariantRecord> | undefined;
export function variantById(id: string): VariantRecord | undefined {
  index ??= new Map(loadPublicVariants().variants.map((v) => [v.id, v]));
  return index.get(id);
}

export interface SgeClasses {
  source: { urn: string; calibration: string; thresholdSources: string };
  scale: string;
  classes: { code: "FUNC" | "INT" | "LOF"; lo: number | null; hi: number | null; lo_incl: boolean; hi_incl: boolean }[];
}

let sgeClasses: SgeClasses | undefined;
/** Class cut-offs exported from the MaveDB record by scripts/map_sge.py (never typed by hand). */
export function loadSgeClasses(): SgeClasses {
  return (sgeClasses ??= readJson<SgeClasses>("sge_classes.json"));
}

/** Min and max of the PUBLIC (training) lab scores: only a display range for the score chart. */
export function publicScoreRange(): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of loadPublicVariants().variants) {
    if (!v.sge) continue;
    lo = Math.min(lo, v.sge.score);
    hi = Math.max(hi, v.sge.score);
  }
  return [lo, hi];
}
