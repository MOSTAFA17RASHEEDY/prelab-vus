// Foresay API client. The visitor's Gemini key (if saved in Settings) goes in
// the X-Gemini-Api-Key header of plan requests only.

import type { LockRecord } from "../shared/lock.js";
import type { FunctionalStrengths } from "../shared/worthIt.js";
import { getApiKey, getClientId, type Lang } from "./storage";
import type { Accuracy, EvidenceSummary, Experiment, ExperimentRun, Meta, PlanResult, RevealResponse, SimResult, TraceStep, VariantDetail, VariantSummary, WhatIf } from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

function headers(withKey = false): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json", "X-Client-Id": getClientId() };
  const key = withKey ? getApiKey() : null;
  if (key) h["X-Gemini-Api-Key"] = key;
  return h;
}

async function request<T>(path: string, body?: unknown, withKey = false): Promise<T> {
  const res = await fetch(path, body === undefined ? { headers: headers() } : { method: "POST", headers: headers(withKey), body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(typeof data.error === "string" ? data.error : `HTTP ${res.status}`, res.status, data);
  return data as T;
}

const cache = new Map<string, Promise<unknown>>();
function cached<T>(path: string): Promise<T> {
  if (!cache.has(path)) cache.set(path, request<T>(path).catch((e) => (cache.delete(path), Promise.reject(e))));
  return cache.get(path) as Promise<T>;
}

export const getMeta = () => cached<Meta>("/api/meta");
export const getAccuracy = () => cached<Accuracy>("/api/accuracy");
export const getExperiments = () => cached<{ experiments: Experiment[] }>("/api/experiments");
export const getVariants = () => cached<{ variants: VariantSummary[] }>("/api/variants");
export const getVariant = (id: string) => cached<VariantDetail>(`/api/variants/${encodeURIComponent(id)}`);
export const randomHidden = () => request<{ id: string }>("/api/variants/random-hidden");
export const randomOpen = () => request<{ id: string }>("/api/variants/random-open");
export const getOpenExamples = () => cached<{ examples: (VariantSummary & { why: string })[] }>("/api/variants/open-examples");
export const getRun = (id: string) => cached<ExperimentRun>(`/api/run/${encodeURIComponent(id)}`);
export const simulate = (variantId: string) => request<SimResult>("/api/simulate", { variantId, experiment: "cell_function_assay" });
export const evidence = (variantId: string, strengths: FunctionalStrengths) => request<{ acmg: EvidenceSummary; whatIf: WhatIf }>("/api/evidence", { variantId, strengths });
export const reveal = (lock: LockRecord, strengths: FunctionalStrengths) => request<RevealResponse>("/api/reveal", { lock, strengths });

export interface PlanRequest {
  question?: string;
  variantId?: string;
  lang: Lang;
  strengths: FunctionalStrengths;
  pubmed: boolean;
}

/** POST /api/plan/stream: calls onStep as each workflow step finishes. */
export async function runPlanStream(req: PlanRequest, onStep: (s: TraceStep) => void, signal?: AbortSignal): Promise<PlanResult> {
  const res = await fetch("/api/plan/stream", { method: "POST", headers: headers(true), body: JSON.stringify(req), signal });
  if (!res.ok || !res.body) {
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw new ApiError(typeof data.error === "string" ? data.error : `HTTP ${res.status}`, res.status, data);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  let result: PlanResult | null = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const event = /^event: (.*)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (!event || !data) continue;
      const parsed = JSON.parse(data) as unknown;
      if (event === "step") onStep(parsed as TraceStep);
      else if (event === "done") result = parsed as PlanResult;
      else if (event === "error") throw new ApiError((parsed as { error: string }).error, 500);
    }
  }
  if (!result) throw new ApiError("The workflow ended without a result.", 500);
  return result;
}

// --- Plan cache (this tab only) -------------------------------------------------
const PLAN_KEY = (id: string) => `prelab.plan.${id}`;
export function savePlan(p: PlanResult): void {
  if (!p.variant) return;
  try {
    sessionStorage.setItem(PLAN_KEY(p.variant.id), JSON.stringify(p));
  } catch {
    /* too big or blocked: not fatal */
  }
}
export function loadPlan(id: string): PlanResult | null {
  try {
    return JSON.parse(sessionStorage.getItem(PLAN_KEY(id)) ?? "null") as PlanResult | null;
  } catch {
    return null;
  }
}
