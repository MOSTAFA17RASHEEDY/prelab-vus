// Response shapes of the Foresay API (server/src/app.ts, server/src/agent/graph.ts).
// Result types shared with the server come from ../shared (an exact copy).

import type { Tier } from "../shared/acmg.js";
import type { Comparison, RealResult } from "../shared/compare.js";
import type { EvidenceItem, EvidenceSummary } from "../shared/evidence.js";
import type { BenchmarkAccuracy } from "../shared/record.js";
import type { ExperimentId, SgeClass, SimResult } from "../shared/types.js";
import type { WhatIf } from "../shared/worthIt.js";

export type { Comparison, EvidenceSummary, RealResult, SgeClass, SimResult, Tier, WhatIf };

export interface VariantSummary {
  id: string;
  hgvs_c: string;
  hgvs_p: string | null;
  type: string;
  exon: number;
  hiddenLabResult: boolean;
}

export interface VariantDetail extends VariantSummary {
  consequence: string;
  splice_region: boolean;
  aa_pos: number | null;
  split: "train" | "test" | "open";
  am: { score: number; class: string } | null;
  clinvar: { variation_id: string; significance: string | null; review_status: string | null; n_submissions?: number; conditions?: string[] } | null;
  gnomad: { ac: number; an: number; faf95_max: number | null; filters: string[] } | null;
}

export interface SgeClassRange {
  code: SgeClass;
  lo: number | null;
  hi: number | null;
  lo_incl: boolean;
  hi_incl: boolean;
}

export interface Meta {
  gene: string;
  modelVersion: string;
  sgeClasses: { source: { urn: string; calibration: string; thresholdSources: string }; scale: string; classes: SgeClassRange[] };
  publicScoreRange: [number, number];
  seal: BenchmarkAccuracy["seal"] & { file: string; committedAt: string };
  split: { rule: string; test_exons: number[]; train_exons: number[]; train: number; test: number };
  testedExons: number[];
  model: { version: string; missenseN: number; trainExons: number[] };
  open: { n: number; clinvarVus: number; scope: string };
  llm: { mode: "byok"; model: string };
}

export interface Experiment {
  id: ExperimentId;
  name: string;
  whatItMeasures: string;
  readoutClasses: { class: string; label: string; meaning: string }[];
  whenToUse: string;
  simulatorAvailable: boolean;
}

export interface CitedSentence {
  text: string;
  cites: string[];
}

export interface EvidenceEntry {
  ref: string;
  id: string;
  kind: string;
  text: string;
}

export type NodeName = "intake" | "researcher" | "predictor" | "designer" | "virtualExperimenter" | "critic" | "writer";

export interface TraceStep {
  node: NodeName;
  kind: "code" | "code+llm";
  llm: "not_needed" | "used" | "used_after_retry" | "skipped_no_key" | "failed_fallback" | "rejected_fallback";
  ms: number;
  summary: string;
}

export interface AuditEvent {
  at: string;
  type: string;
  node?: string;
  status: string;
  message: string;
}

export interface Decline {
  reason: string;
  message: string;
  candidates?: { id: string; hgvs_c: string; hgvs_p: string | null }[];
}

export interface PlanResult {
  declined: Decline | null;
  goal: string | null;
  variant: VariantDetail | null;
  acmg: EvidenceSummary | null;
  design: { primary: ExperimentId; secondary: ExperimentId | null; ruleId: string; explanation: CitedSentence; explanationSource: "llm" | "template" } | null;
  predictions: SimResult[];
  lockable: SimResult | null;
  whatIf: WhatIf | null;
  warnings: (CitedSentence & { source: "code" | "llm" })[];
  report: { lang: "en" | "ar"; sentences: CitedSentence[]; source: "llm" | "llm_retry" | "template"; problems: string[] } | null;
  evidence: EvidenceEntry[];
  trace: TraceStep[];
  audit: AuditEvent[];
  llm: { mode: "byok" | "off"; model: string | null; calls: number; keyRejected: boolean };
}

/** GET /api/run/:id: the virtual experiment, step by step (server/src/sim/explain.ts). */
export type RunStepKind = "input" | "region" | "neighbors" | "model" | "interval" | "rule" | "no_simulator" | "result";
export interface ExperimentRun {
  variantId: string;
  experiment: "cell_function_assay";
  modelVersion: string;
  fittedMissenseN: number;
  steps: RunStepKind[];
  input: { type: string; hgvs_c: string; hgvs_p: string | null; exon: number; splice_region: boolean; am: { score: number; class: string } | null; split: VariantDetail["split"] };
  region: { exon: number; tested: boolean; testedExons: number[]; trainExons: number[] };
  neighbors: {
    basis: "am_bin" | "variant_type";
    amRange: [number, number] | null;
    type: string | null;
    n: number;
    counts: Record<SgeClass, number>;
    scores: { s: number; c: SgeClass }[];
    includesThisVariant: boolean;
    interval: [number, number];
  } | null;
  curve: { am: number[]; FUNC: number[]; INT: number[]; LOF: number[] } | null;
  result: SimResult;
}

export interface RevealResponse {
  lockSha256: string;
  real: RealResult;
  fairTest: boolean;
  comparison: Comparison;
  evidence: {
    before: { points: number | null; tier: Tier };
    after: { points: number | null; tier: Tier; added: EvidenceItem[] };
  };
  auditEvents: AuditEvent[];
}

export interface PerClass {
  n_true: number;
  n_predicted: number;
  sensitivity: number | null;
  specificity: number | null;
  precision: number | null;
}

interface Slice {
  n: number;
  predicted: number;
  abstained: number;
  accuracy: number | null;
  abstain_rate?: number | null;
  true_class_counts?: Record<SgeClass, number>;
}

export interface Accuracy {
  benchmark: string;
  modelVersion: string;
  seal: Meta["seal"];
  evaluatedAt: string;
  overall: Slice & {
    abstain_rate: number;
    per_class: Record<SgeClass, PerClass>;
    confusion: { rows_true_cols_pred: SgeClass[]; matrix: number[][] };
  };
  by_type: Record<string, Slice>;
  by_method: Record<string, Slice>;
  missense: {
    n: number;
    interval_coverage: number;
    interval_target: number;
    brier_score: number;
    log_loss: number;
    confidence_vs_accuracy: { confidence_bin: [number, number]; n: number; mean_confidence: number; accuracy: number }[];
  };
  baselines: {
    n: number;
    prelab_model_accuracy: number;
    always_FUNC_accuracy: number;
    alphamissense_own_classes: { calls: number; no_call_ambiguous: number; accuracy_on_calls: number };
  };
  missed_signal: { abstained_but_LOF: number; by_type: Record<string, number> };
  clinvar_vus: Slice & { per_class: Record<SgeClass, PerClass>; confusion: { rows_true_cols_pred: SgeClass[]; matrix: number[][] } };
}
