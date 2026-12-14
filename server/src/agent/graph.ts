// The fixed Foresay workflow graph (PLAN.md Phase 6; design approved 2026-12-10):
//
//   START -> intake --(declined)--> END
//              |
//          researcher -> predictor -> designer -> virtualExperimenter -> critic -> writer -> END
//
// Fixed edges, no agent loop. The Comparator is not in the graph: it runs on
// reveal (POST /api/reveal), after the human locks and reveals.

import { END, START, StateGraph } from "@langchain/langgraph";

import { critic, designer, intake, predictor, researcher, virtualExperimenter, writer } from "./nodes.js";
import { PlanState, type PlanInput, type PlanStateType, type RunContext, type TraceStep } from "./state.js";
import type { LlmClient } from "./llm.js";
import { GEMINI_MODEL } from "./llm.js";

export const planGraph = new StateGraph(PlanState)
  .addNode("intake", intake)
  .addNode("researcher", researcher)
  .addNode("predictor", predictor)
  .addNode("designer", designer)
  .addNode("virtualExperimenter", virtualExperimenter)
  .addNode("critic", critic)
  .addNode("writer", writer)
  .addEdge(START, "intake")
  .addConditionalEdges("intake", (s: PlanStateType) => (s.decline ? END : "researcher"), ["researcher", END])
  .addEdge("researcher", "predictor")
  .addEdge("predictor", "designer")
  .addEdge("designer", "virtualExperimenter")
  .addEdge("virtualExperimenter", "critic")
  .addEdge("critic", "writer")
  .addEdge("writer", END)
  .compile();

export interface RunOptions {
  llm: LlmClient | null;
  fetchImpl?: RunContext["fetchImpl"];
  /** Called as each step finishes (for streaming the trace). */
  onStep?: (step: TraceStep) => void;
}

export interface PlanResult {
  declined: PlanStateType["decline"];
  goal: string | null;
  /** The public record, without any lab result. */
  variant: Omit<NonNullable<PlanStateType["variant"]>, "sge"> | null;
  acmg: PlanStateType["acmg"];
  design: PlanStateType["design"];
  predictions: PlanStateType["predictions"];
  lockable: PlanStateType["lockable"];
  whatIf: PlanStateType["whatIf"];
  warnings: PlanStateType["warnings"];
  report: PlanStateType["report"];
  evidence: PlanStateType["evidence"];
  trace: PlanStateType["trace"];
  audit: PlanStateType["audit"];
  llm: { mode: "byok" | "off"; model: string | null; calls: number; keyRejected: boolean };
}

export async function runPlan(input: PlanInput, opts: RunOptions): Promise<PlanResult> {
  const ctx: RunContext = { llm: opts.llm, keyRejected: false, llmCalls: 0, fetchImpl: opts.fetchImpl };
  let final: PlanStateType | undefined;
  let seen = 0;
  const stream = await planGraph.stream({ input }, { configurable: { ctx }, streamMode: "values" });
  for await (const chunk of stream) {
    final = chunk as PlanStateType;
    for (const step of final.trace.slice(seen)) opts.onStep?.(step);
    seen = final.trace.length;
  }
  if (!final) throw new Error("workflow produced no state");
  let variant: PlanResult["variant"] = null;
  if (final.variant) {
    const { sge: _hidden, ...rest } = final.variant;
    variant = rest;
  }
  return {
    declined: final.decline,
    goal: final.goal,
    variant,
    acmg: final.acmg,
    design: final.design,
    predictions: final.predictions,
    lockable: final.lockable,
    whatIf: final.whatIf,
    warnings: final.warnings,
    report: final.report,
    evidence: final.evidence,
    trace: final.trace,
    audit: final.audit,
    llm: { mode: opts.llm ? "byok" : "off", model: opts.llm ? GEMINI_MODEL : null, calls: ctx.llmCalls, keyRejected: ctx.keyRejected },
  };
}
