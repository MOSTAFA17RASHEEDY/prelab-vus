// Foresay HTTP API (PLAN.md §2 and Phase 6). Exported, not listened on here:
// src/server.ts listens for local runs; Vercel imports this module.
//
// Stateless toward visitors: no database, nothing stored about anyone. Locks and
// reveal history live in the visitor's browser (localStorage). The Gemini key
// arrives per request in X-Gemini-Api-Key, is used for that request only, and
// is never stored or logged. There is no server-side key.

import express, { type NextFunction, type Request, type Response } from "express";

import { runPlan } from "./agent/graph.js";
import { GeminiClient, GEMINI_MODEL } from "./agent/llm.js";
import { audit, looksLikeApiKey, rateLimit, type AuditEvent } from "./agent/security.js";
import type { TraceStep } from "./agent/state.js";
import { hiddenLabResult } from "./data/hiddenLabels.js";
import { loadAccuracy, loadCalibration, loadExperiments, loadOpenVariants, loadPublicVariants, loadSgeClasses, publicScoreRange, variantById } from "./data/load.js";
import { canonicalJson } from "./shared/canonical.js";
import { compare, type RealResult } from "./shared/compare.js";
import { buildEvidence, type EvidenceVariant } from "./shared/evidence.js";
import { verifyLock, type LockRecord } from "./shared/lock.js";
import type { ExperimentId } from "./shared/types.js";
import { DEFAULT_FUNCTIONAL_STRENGTHS, whatIf, withRealResult, type FunctionalStrengths } from "./shared/worthIt.js";
import { TESTED_EXONS, explainRun, runExperiment, toSimInput, type VariantRecord } from "./sim/index.js";

export const app = express();
app.disable("x-powered-by");
app.set("trust proxy", true);
app.use(express.json({ limit: "32kb" }));

// Permissive CORS is safe here: no cookies or sessions, and the server holds
// no per-visitor data a cross-origin page could read.
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Gemini-Api-Key, X-Client-Id");
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

const clientKey = (req: Request) => (req.header("X-Client-Id") ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 64) || req.ip || "anonymous";

/** Per-route, per-client limits (protect the visitor's Gemini quota and NCBI). */
function limit(name: string, max: number, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const r = rateLimit(`${name}:${clientKey(req)}`, max, windowMs);
    if (!r.allowed) {
      res.setHeader("Retry-After", String(Math.ceil(r.retryAfterMs / 1000)));
      res.status(429).json({ error: `Too many requests. Try again in ${Math.ceil(r.retryAfterMs / 1000)} s.`, auditEvents: [audit("rate_limited", "blocked", `Rate limit for ${name}.`)] });
      return;
    }
    next();
  };
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

const EXPERIMENTS: ExperimentId[] = ["cell_function_assay", "rna_splicing_assay"];
const PS3 = ["supporting", "moderate", "strong", "very_strong"] as const;
const BS3 = ["supporting", "moderate", "strong"] as const;

function parseStrengths(raw: unknown): FunctionalStrengths {
  const r = (raw ?? {}) as { ps3?: unknown; bs3?: unknown };
  return {
    ps3: PS3.includes(r.ps3 as never) ? (r.ps3 as FunctionalStrengths["ps3"]) : DEFAULT_FUNCTIONAL_STRENGTHS.ps3,
    bs3: BS3.includes(r.bs3 as never) ? (r.bs3 as FunctionalStrengths["bs3"]) : DEFAULT_FUNCTIONAL_STRENGTHS.bs3,
  };
}

function requireVariant(id: unknown): VariantRecord {
  if (typeof id !== "string" || id.length > 40) throw new HttpError(400, "variantId is required");
  const v = variantById(id);
  if (!v) throw new HttpError(404, "This variant is not in Foresay's BRCA1 data (single-letter changes in the coding sequence and intron edges).");
  return v;
}

/** Public view of a variant: never includes a lab result. */
function publicView(v: VariantRecord) {
  const { sge: _lab, ...rest } = v;
  return { ...rest, hiddenLabResult: v.split === "test" };
}

function geminiFrom(req: Request) {
  const key = req.header("X-Gemini-Api-Key") || undefined;
  if (key === undefined) return null;
  if (!looksLikeApiKey(key)) throw new HttpError(400, "The Gemini API key format looks wrong. Check it in Settings.", { badKey: true });
  return new GeminiClient(key);
}

function planInput(req: Request) {
  const b = (req.body ?? {}) as Record<string, unknown>;
  return {
    question: typeof b.question === "string" ? b.question.slice(0, 2000) : "",
    variantId: typeof b.variantId === "string" ? b.variantId.slice(0, 40) : undefined,
    lang: b.lang === "ar" ? ("ar" as const) : ("en" as const),
    strengths: parseStrengths(b.strengths),
    pubmed: b.pubmed === true,
  };
}

const wrap = (fn: (req: Request, res: Response) => Promise<void> | void) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res)).catch(next);
};

// --- Routes ----------------------------------------------------------------------

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, llm: { mode: "byok", model: GEMINI_MODEL, serverKey: false }, modelVersion: loadCalibration().modelVersion });
});

app.get("/api/variants", limit("variants", 60), (_req, res) => {
  const { meta, variants } = loadPublicVariants();
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.json({
    meta,
    variants: variants.map((v) => ({ id: v.id, hgvs_c: v.hgvs_c, hgvs_p: v.hgvs_p, type: v.type, exon: v.exon, hiddenLabResult: v.split === "test" })),
  });
});

app.get("/api/variants/random-hidden", limit("variants", 60), (_req, res) => {
  const hidden = loadPublicVariants().variants.filter((v) => v.split === "test");
  res.json({ id: hidden[Math.floor(Math.random() * hidden.length)]!.id });
});

/**
 * Example never-tested variants, picked by fixed rules (never by hand): ClinVar
 * "Uncertain significance" missense with the highest / lowest AlphaMissense
 * score outside the tested exons, the highest inside them, and the first
 * nonsense VUS outside them.
 */
app.get("/api/variants/open-examples", (_req, res) => {
  const vus = openVus();
  const mis = vus.filter((v) => v.type === "missense" && v.am);
  const outside = mis.filter((v) => !TESTED_EXONS.includes(v.exon)).sort((a, b) => b.am!.score - a.am!.score || (a.id < b.id ? -1 : 1));
  const inside = mis.filter((v) => TESTED_EXONS.includes(v.exon)).sort((a, b) => b.am!.score - a.am!.score || (a.id < b.id ? -1 : 1));
  const nonsense = vus.filter((v) => v.type === "nonsense" && !TESTED_EXONS.includes(v.exon));
  const pick = [
    { v: outside[0], why: "outside_high_am" },
    { v: outside[outside.length - 1], why: "outside_low_am" },
    { v: inside[0], why: "inside_high_am" },
    { v: nonsense[0], why: "nonsense_outside" },
  ].filter((x): x is { v: VariantRecord; why: string } => !!x.v);
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.json({ examples: pick.map(({ v, why }) => ({ id: v.id, hgvs_c: v.hgvs_c, hgvs_p: v.hgvs_p, type: v.type, exon: v.exon, hiddenLabResult: false, why })) });
});

/** A random never-tested variant that ClinVar lists as "Uncertain significance": the real "nobody knows" case. */
app.get("/api/variants/random-open", limit("variants", 60), (_req, res) => {
  const vus = openVus();
  res.json({ id: vus[Math.floor(Math.random() * vus.length)]!.id });
});

app.get("/api/variants/:id", limit("variants", 60), (req, res) => {
  res.json(publicView(requireVariant(req.params.id)));
});

let vusCache: VariantRecord[] | undefined;
function openVus(): VariantRecord[] {
  return (vusCache ??= loadOpenVariants().variants.filter((v) => (v.clinvar as { significance?: string | null } | null)?.significance === "Uncertain significance"));
}

/** Watch the virtual experiment: the same deterministic prediction, explained step by step (Phase 7b). */
app.get("/api/run/:id", limit("variants", 60), (req, res) => {
  const v = requireVariant(req.params.id);
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.json(explainRun(v, loadCalibration(), loadPublicVariants().variants));
});

/** Small facts the web app needs to draw and explain results. */
app.get("/api/meta", (_req, res) => {
  const acc = loadAccuracy();
  const { meta } = loadPublicVariants();
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.json({
    gene: "BRCA1",
    modelVersion: loadCalibration().modelVersion,
    sgeClasses: loadSgeClasses(),
    publicScoreRange: publicScoreRange(),
    seal: acc.seal,
    split: (meta as { split: unknown }).split,
    testedExons: TESTED_EXONS,
    model: { version: loadCalibration().modelVersion, missenseN: loadCalibration().fittedOn.missenseN, trainExons: loadCalibration().fittedOn.trainExons },
    open: { n: loadOpenVariants().variants.length, clinvarVus: openVus().length, scope: loadOpenVariants().meta.scope },
    llm: { mode: "byok", model: GEMINI_MODEL },
  });
});

app.get("/api/experiments", (_req, res) => {
  res.json({ experiments: loadExperiments() });
});

app.get("/api/accuracy", (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.json(loadAccuracy());
});

app.post("/api/simulate", limit("simulate", 60), (req, res) => {
  const v = requireVariant(req.body?.variantId);
  const experiment: ExperimentId = EXPERIMENTS.includes(req.body?.experiment) ? req.body.experiment : "cell_function_assay";
  res.json(runExperiment(experiment, toSimInput(v), loadCalibration()));
});

app.post("/api/evidence", limit("evidence", 60), (req, res) => {
  const v = requireVariant(req.body?.variantId);
  const acmg = buildEvidence(v as unknown as EvidenceVariant);
  const prediction = runExperiment("cell_function_assay", toSimInput(v), loadCalibration());
  res.json({ acmg, whatIf: whatIf(acmg, parseStrengths(req.body?.strengths), prediction) });
});

app.post(
  "/api/plan",
  limit("plan", 6),
  wrap(async (req, res) => {
    const llm = geminiFrom(req);
    const result = await runPlan(planInput(req), { llm });
    res.json(result);
  }),
);

/** Same as /api/plan, streamed as Server-Sent Events: "step" per finished node, then "done". */
app.post(
  "/api/plan/stream",
  limit("plan", 6),
  wrap(async (req, res) => {
    const llm = geminiFrom(req);
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();
    const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    try {
      const result = await runPlan(planInput(req), { llm, onStep: (s: TraceStep) => send("step", s) });
      send("done", result);
    } catch (e) {
      console.error("plan stream failed:", e instanceof Error ? e.message : e);
      send("error", { error: "The workflow failed. Please try again." });
    }
    res.end();
  }),
);

/**
 * Demo reveal (the human step). Returns the hidden lab result ONLY for a
 * prediction that was locked first, whose hash is valid, and that equals the
 * server's own deterministic prediction for that variant.
 */
app.post(
  "/api/reveal",
  limit("reveal", 30),
  wrap(async (req, res) => {
    const lock = req.body?.lock as LockRecord | undefined;
    if (!lock || typeof lock !== "object" || !lock.prediction || typeof lock.sha256 !== "string") throw new HttpError(400, "Send the lock record. Lock the prediction before revealing.");
    if (!(await verifyLock(lock))) throw new HttpError(400, "The lock hash does not match its content, so it cannot be revealed.");
    if (Number.isNaN(Date.parse(lock.lockedAt)) || Date.parse(lock.lockedAt) > Date.now() + 60_000) throw new HttpError(400, "The lock time is not valid.");
    const v = requireVariant(lock.prediction.variantId);
    if (!EXPERIMENTS.includes(lock.prediction.experiment)) throw new HttpError(400, "Unknown experiment.");
    const expected = runExperiment(lock.prediction.experiment, toSimInput(v), loadCalibration());
    if (canonicalJson(expected) !== canonicalJson(lock.prediction)) throw new HttpError(409, "This locked prediction is not the one Foresay made for this variant, so it cannot be revealed.");
    if (lock.prediction.experiment !== "cell_function_assay") throw new HttpError(400, "There is no lab result for this experiment in the demo data.");
    if (v.split === "open") throw new HttpError(404, "No lab has tested this variant in Foresay's data. Enter your own lab result instead.", { noLabResult: true });

    const lab = v.split === "test" ? hiddenLabResult(v.id) : v.sge;
    if (!lab) throw new HttpError(404, "No lab result is available for this variant.");
    const real: RealResult = { class: lab.class, score: lab.score, source: "demo_reveal" };
    const acc = loadAccuracy() as unknown as { by_method: Record<string, { accuracy: number | null }> };
    const comparison = compare(lock.prediction, real, { benchmarkAccuracyForMethod: acc.by_method[lock.prediction.method]?.accuracy ?? null });
    const before = buildEvidence(v as unknown as EvidenceVariant);
    const after = withRealResult(before, real, parseStrengths(req.body?.strengths));
    const events: AuditEvent[] = [audit("tool_call", "ok", "Lock verified; demo lab result revealed.")];
    res.json({
      lockSha256: lock.sha256,
      real,
      fairTest: v.split === "test",
      comparison,
      evidence: { before: { points: before.points, tier: before.tier }, after: { points: after.points, tier: after.tier, added: after.items.filter((i) => i.code === "PS3" || i.code === "BS3") } },
      auditEvents: events,
    });
  }),
);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found." });
});

// Error handler: short messages only; never echo headers (the API key).
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, ...err.extra });
    return;
  }
  if (err && typeof err === "object" && "type" in err && (err as { type: string }).type === "entity.parse.failed") {
    res.status(400).json({ error: "The request body is not valid JSON." });
    return;
  }
  console.error("API error:", err instanceof Error ? err.message : "unknown");
  res.status(500).json({ error: "Internal error." });
});

export default app;
