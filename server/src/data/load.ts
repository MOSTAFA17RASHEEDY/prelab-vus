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

// --- Phase 7b: variants never tested in a lab ----------------------------------

interface OpenFile {
  meta: { scope: string; sge_exons: number[]; test_exons: number[]; stats: Record<string, number> };
  columns: string[];
  rows: unknown[][];
}

const OPEN_COLUMNS = ["id", "c", "p", "consequence", "type", "exon", "splice_region", "aa_pos", "am", "clinvar", "gnomad"];
const CLINVAR_KEYS = ["variation_id", "significance", "review_status", "n_submissions", "conditions"];
const GNOMAD_KEYS = ["ac", "an", "af", "ac_mid", "an_mid", "af_mid", "faf95_max", "filters"];
const zip = (keys: string[], vals: unknown[]) => Object.fromEntries(keys.map((k, i) => [k, vals[i]]));

/** Expands one compact row of variants_open.json (same as from_row in scripts/build_open.py). */
export function openRowToRecord(row: unknown[]): VariantRecord {
  const d = zip(OPEN_COLUMNS, row) as {
    id: string; c: string; p: string | null; consequence: string; type: VariantRecord["type"]; exon: number;
    splice_region: 0 | 1; aa_pos: number | null; am: [number, string] | null; clinvar: unknown[] | null; gnomad: unknown[] | null;
  };
  return {
    id: d.id,
    hgvs_c: `NM_007294.4:${d.c}`,
    hgvs_p: d.p ? `NP_009225.1:${d.p}` : null,
    consequence: d.consequence,
    type: d.type,
    exon: d.exon,
    legacy_exon: d.exon <= 3 ? d.exon : d.exon + 1,
    splice_region: d.splice_region === 1,
    aa_pos: d.aa_pos,
    split: "open",
    am: d.am ? { score: d.am[0], class: d.am[1] } : null,
    clinvar: d.clinvar ? zip(CLINVAR_KEYS, d.clinvar) : null,
    gnomad: d.gnomad ? zip(GNOMAD_KEYS, d.gnomad) : null,
    sge: null,
  };
}

let open: { meta: OpenFile["meta"]; variants: VariantRecord[] } | undefined;
export function loadOpenVariants(): { meta: OpenFile["meta"]; variants: VariantRecord[] } {
  if (!open) {
    const f = readJson<OpenFile>("variants_open.json");
    if (f.columns.join() !== OPEN_COLUMNS.join()) throw new Error("variants_open.json has unexpected columns; rebuild it with scripts/build_open.py");
    open = { meta: f.meta, variants: f.rows.map(openRowToRecord) };
  }
  return open;
}

let everything: VariantRecord[] | undefined;
/** The 2018 SGE variants first, then the never-tested ones. */
export function allVariants(): VariantRecord[] {
  return (everything ??= [...loadPublicVariants().variants, ...loadOpenVariants().variants]);
}

let index: Map<string, VariantRecord> | undefined;
export function variantById(id: string): VariantRecord | undefined {
  index ??= new Map(allVariants().map((v) => [v.id, v]));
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
