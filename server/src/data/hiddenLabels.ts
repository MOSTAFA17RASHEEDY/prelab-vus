// The sealed hidden lab results (test split). Read ONLY by the demo reveal
// (POST /api/reveal), and only for a prediction that was locked first.
// The agent graph never imports this file (checked by a test).

import { readFileSync } from "node:fs";
import type { SgeClass } from "../shared/types.js";

export interface LabResult {
  score: number;
  class: SgeClass;
}

let labels: Record<string, LabResult> | undefined;

export function hiddenLabResult(variantId: string): LabResult | undefined {
  labels ??= (JSON.parse(readFileSync(new URL("../../data/test_labels.json", import.meta.url), "utf8")) as { labels: Record<string, LabResult> }).labels;
  return labels[variantId];
}
