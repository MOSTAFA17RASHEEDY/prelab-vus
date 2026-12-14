// LangGraph state for the Foresay workflow (PLAN.md Phase 6).
// The API key and the LLM client are NOT in the state: they travel in the
// run config (configurable), so they can never be returned to the browser.

import { Annotation } from "@langchain/langgraph";

import type { EvidenceSummary } from "../shared/evidence.js";
import type { ExperimentId, SimResult } from "../shared/types.js";
import type { FunctionalStrengths, WhatIf } from "../shared/worthIt.js";
import type { VariantRecord } from "../sim/types.js";
import type { CitedSentence, Lang } from "./checks.js";
import type { EvidenceEntry } from "./evidenceList.js";
import type { LlmClient } from "./llm.js";
import type { AuditEvent } from "./security.js";

export type NodeName = "intake" | "researcher" | "predictor" | "designer" | "virtualExperimenter" | "critic" | "writer";

export interface TraceStep {
  node: NodeName;
  /** What did the work. "llm" parts only write or parse language. */
  kind: "code" | "code+llm";
  llm: "not_needed" | "used" | "used_after_retry" | "skipped_no_key" | "failed_fallback" | "rejected_fallback";
  ms: number;
  summary: string;
}

export interface Decline {
  reason: "empty" | "too_long" | "personal_data" | "injection" | "other_gene" | "not_in_dataset" | "unsupported_kind" | "ambiguous" | "no_identifier";
  message: string;
  candidates?: { id: string; hgvs_c: string; hgvs_p: string | null }[];
}

export interface Design {
  primary: ExperimentId;
  secondary: ExperimentId | null;
  ruleId: string;
  explanation: CitedSentence;
  explanationSource: "llm" | "template";
}

export interface Warning extends CitedSentence {
  source: "code" | "llm";
}

export interface Report {
  lang: Lang;
  sentences: CitedSentence[];
  source: "llm" | "llm_retry" | "template";
  /** Why the LLM text was refused, if it was. */
  problems: string[];
}

export interface PlanInput {
  question: string;
  variantId?: string;
  lang: Lang;
  strengths: FunctionalStrengths;
  pubmed: boolean;
}

const last = <T>(init: () => T) => Annotation<T>({ default: init, reducer: (_a, b) => b });
const concat = <T>() => Annotation<T[]>({ default: () => [], reducer: (a, b) => [...a, ...b] });

export const PlanState = Annotation.Root({
  input: Annotation<PlanInput>,
  goal: last<string | null>(() => null),
  decline: last<Decline | null>(() => null),
  variant: last<VariantRecord | null>(() => null),
  acmg: last<EvidenceSummary | null>(() => null),
  design: last<Design | null>(() => null),
  predictions: last<SimResult[]>(() => []),
  /** The prediction the browser locks (the experiment that has a simulator). */
  lockable: last<SimResult | null>(() => null),
  whatIf: last<WhatIf | null>(() => null),
  warnings: concat<Warning>(),
  report: last<Report | null>(() => null),
  evidence: concat<EvidenceEntry>(),
  trace: concat<TraceStep>(),
  audit: concat<AuditEvent>(),
});

export type PlanStateType = typeof PlanState.State;
export type PlanUpdate = typeof PlanState.Update;

/** Per-run context passed in config.configurable (never part of the output). */
export interface RunContext {
  llm: LlmClient | null;
  /** Set when Gemini refuses the key: later LLM steps are skipped. */
  keyRejected: boolean;
  llmCalls: number;
  fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>;
}
