// Manual check with a REAL Gemini key (PLAN.md Phase 6 "done when").
// The key is read from the GEMINI_API_KEY environment variable of THIS local
// shell only; it is never printed, saved, or used by the API server.
//   PowerShell:  $env:GEMINI_API_KEY="..."; npm run live-check
//   bash:        GEMINI_API_KEY=... npm run live-check

import { runPlan } from "../agent/graph.js";
import { GeminiClient } from "../agent/llm.js";
import { looksLikeApiKey } from "../agent/security.js";
import { loadPublicVariants } from "../data/load.js";

const key = process.env.GEMINI_API_KEY?.trim();
if (!looksLikeApiKey(key)) {
  console.error("Set GEMINI_API_KEY in this shell first (see the comment at the top of this file).");
  process.exit(1);
}
const v = loadPublicVariants().variants.find((x) => x.split === "test" && x.type === "missense" && x.am)!;
const cases = [
  { name: "variant id, English", input: { question: "", variantId: v.id, lang: "en" as const } },
  { name: "free text, Arabic", input: { question: `هل يستحق اختبار تغيير ${v.hgvs_p!.split(":")[1]} في BRCA1 معمليا؟`, lang: "ar" as const } },
];
for (const c of cases) {
  const r = await runPlan({ ...c.input, strengths: { ps3: "strong", bs3: "strong" }, pubmed: false }, { llm: new GeminiClient(key) });
  console.log(`\n=== ${c.name} ===`);
  if (r.declined) console.log(`declined: ${r.declined.reason}: ${r.declined.message}`);
  for (const t of r.trace) console.log(`  ${t.node.padEnd(20)} llm=${t.llm.padEnd(18)} ${t.ms} ms  ${t.summary}`);
  console.log(`LLM calls: ${r.llm.calls}; key refused: ${r.llm.keyRejected}; report source: ${r.report?.source ?? "-"}`);
  if (r.report?.problems.length) console.log(`refused LLM text: ${r.report.problems.join(" | ")}`);
  if (r.design) console.log(`designer (${r.design.explanationSource}): ${r.design.explanation.text}`);
  for (const w of r.warnings.filter((x) => x.source === "llm")) console.log(`critic (llm): ${w.text} [${w.cites.join(",")}]`);
  for (const s of r.report?.sentences ?? []) console.log(`  - ${s.text} [${s.cites.join(",")}]`);
  for (const a of r.audit.filter((x) => x.status !== "ok" && x.status !== "skipped")) console.log(`  audit: ${a.node} ${a.type} ${a.status}: ${a.message}`);
}
