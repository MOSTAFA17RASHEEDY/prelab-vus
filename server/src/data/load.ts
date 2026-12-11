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
