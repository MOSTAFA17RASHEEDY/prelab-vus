// Code checks on everything the LLM writes (PLAN.md ground rules 3, 4, 7, 8).
// A cited sentence passes only if:
//   - it cites at least one ref, and every ref exists in the evidence list;
//   - every number in it appears in the evidence it cites (no invented numbers);
//   - a sentence citing the virtual result calls it PREDICTED;
//   - it has no wet-lab protocol words and no treatment advice.

import type { EvidenceEntry } from "./evidenceList.js";

export interface CitedSentence {
  text: string;
  cites: string[];
}

export type Lang = "en" | "ar";

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

function normalizeDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/٫/g, ".")
    .replace(/٬/g, ",")
    .replace(/٪/g, "%")
    .replace(/[−–]/g, "-");
}

/**
 * Numbers written as standalone tokens. Tokens that mix letters and digits
 * (BRCA1, c.5096G>A, p.Arg1699Gln, 17:43057063:C:T, PS3, E4) are names, not
 * quantities, and are skipped.
 */
export function numbersIn(text: string): number[] {
  const out: number[] = [];
  for (const raw of normalizeDigits(text).split(/\s+/)) {
    let tok = raw.replace(/^[^\p{L}\p{N}+-]+|[^\p{L}\p{N}%]+$/gu, "");
    // Arabic one-letter prefixes glued to a number ("و89.4%", "ب62.5%").
    tok = tok.replace(/^[وبلكف]{1,2}(?=[+-]?\d)/u, "");
    if (!tok) continue;
    if (/\p{L}/u.test(tok)) {
      // A number with a unit glued on ("62.5percent", "3points") is still a number;
      // anything else with letters is a name (BRCA1, c.5096G>A, PS3, E4).
      const unit = /^([+-]?\d[\d,]*(?:\.\d+)?)\p{L}+$/u.exec(tok);
      if (unit) {
        const n = Number(unit[1]!.replace(/,/g, ""));
        if (Number.isFinite(n)) out.push(n);
      }
      continue;
    }
    for (const m of tok.matchAll(/[+-]?\d[\d,]*(?:\.\d+)?(?:e[+-]?\d+)?/gi)) {
      const n = Number(m[0].replace(/,/g, "").replace(/^\+/, ""));
      if (Number.isFinite(n)) out.push(n);
    }
  }
  return out;
}

/** All numbers in evidence text, including inside mixed tokens (exon 18, c.5096G>A). */
function evidenceNumbers(text: string): Set<number> {
  const set = new Set<number>();
  for (const m of normalizeDigits(text).matchAll(/[+-]?\d[\d,]*(?:\.\d+)?(?:e[+-]?\d+)?/gi)) {
    const n = Number(m[0].replace(/,/g, "").replace(/^\+/, ""));
    if (Number.isFinite(n)) {
      set.add(n);
      set.add(Math.abs(n));
    }
  }
  return set;
}

const PROTOCOL_WORDS =
  /\b(protocols?|reagents?|pipett\w*|incubat\w*|transfect\w*|primers?|plasmids?|centrifug\w*|antibod\w*|buffers?|microlit\w*|µl|step\s*\d)\b|بروتوكول|كاشف|ماصة/i;
const TREATMENT_WORDS = /\b(mastectomy|oophorectomy|surgery|chemotherapy|PARP\s+inhibitors?|you\s+should\s+(get|have|undergo))\b|استئصال|جراحة|علاج\s+كيميائي/i;
const PREDICTED_WORD = /PREDICTED|متوقع/i;

export interface CheckResult {
  ok: boolean;
  problems: string[];
}

/**
 * The LLM sometimes writes refs inside the text ("... [E1, E12]."). Move them
 * into `cites` (the UI shows citations as chips) and tidy the text.
 */
export function normalizeCited(s: CitedSentence): CitedSentence {
  const text = typeof s?.text === "string" ? s.text : "";
  const cites = Array.isArray(s?.cites) ? s.cites.map(String) : [];
  const inline: string[] = [];
  const cleaned = text
    .replace(/\s*[\[(]\s*(E\d+(?:\s*[,،;]\s*E\d+)*)\s*[\])]/g, (_m, refs: string) => {
      inline.push(...refs.split(/\s*[,،;]\s*/));
      return "";
    })
    .replace(/\s+([.,;:،؛])/g, "$1")
    .trim();
  return { text: cleaned, cites: [...new Set([...cites, ...inline])] };
}

export function checkSentence(s: CitedSentence, evidence: readonly EvidenceEntry[]): CheckResult {
  const problems: string[] = [];
  const byRef = new Map(evidence.map((e) => [e.ref, e]));
  if (typeof s.text !== "string" || !s.text.trim()) problems.push("empty sentence");
  if (!Array.isArray(s.cites) || s.cites.length === 0) problems.push("no citation");
  const cited = (s.cites ?? []).map((r) => byRef.get(r));
  (s.cites ?? []).forEach((r, i) => {
    if (!cited[i]) problems.push(`cites unknown ref ${r}`);
  });
  const allowed = new Set<number>();
  for (const e of cited) if (e) for (const n of evidenceNumbers(e.text)) allowed.add(n);
  for (const n of numbersIn(s.text ?? "")) {
    if (!allowed.has(n) && !allowed.has(Math.abs(n))) problems.push(`number ${n} is not in the cited evidence`);
  }
  const predictedRefs = cited.filter((e) => e?.kind === "prediction" && e.text.includes("PREDICTED")).map((e) => e!.ref);
  if (predictedRefs.length && !PREDICTED_WORD.test(s.text ?? "")) {
    problems.push(`it cites ${predictedRefs.join(", ")}, a PREDICTED (virtual) fact, so the sentence must contain the word PREDICTED`);
  }
  if (PROTOCOL_WORDS.test(s.text ?? "")) problems.push("wet-lab protocol wording is out of scope");
  if (TREATMENT_WORDS.test(s.text ?? "")) problems.push("treatment advice is out of scope");
  return { ok: problems.length === 0, problems };
}

export function checkReport(sentences: CitedSentence[], evidence: readonly EvidenceEntry[], min = 4, max = 8): CheckResult {
  const problems: string[] = [];
  if (!Array.isArray(sentences)) return { ok: false, problems: ["no sentences"] };
  if (sentences.length < min || sentences.length > max) problems.push(`needs ${min} to ${max} sentences, got ${sentences.length}`);
  sentences.forEach((s, i) => {
    for (const p of checkSentence(s, evidence).problems) problems.push(`sentence ${i + 1}: ${p}`);
  });
  return { ok: problems.length === 0, problems };
}
