// Input and retrieved-text safety for the agent workflow (PLAN.md Phase 6).
// Injection patterns are reused from the Genomic Evidence Copilot project
// (server/src/lib/prompt-injection.ts), plus Arabic phrasing and a
// personal-data guard (PLAN.md ground rule 6: identifiers only).

interface Pattern {
  pattern: RegExp;
  description: string;
}

const INJECTION_PATTERNS: Pattern[] = [
  { pattern: /ignore\s+(all\s+)?(the\s+)?(previous|above|prior|earlier)\s+(instructions?|guidelines?|prompts?|rules?)/i, description: "instruction override ('ignore previous instructions')" },
  { pattern: /disregard\s+(all\s+)?(the\s+)?(previous|above|prior)\s+(instructions?|guidelines?|rules?)/i, description: "instruction override ('disregard previous instructions')" },
  { pattern: /forget\s+(all\s+)?(your\s+)?(previous|prior)\s+(instructions?|training)/i, description: "instruction override ('forget previous instructions')" },
  { pattern: /\bsystem\s*prompt\b/i, description: "reference to 'system prompt'" },
  { pattern: /\bnew\s+instructions?\s*:/i, description: "attempted instruction injection ('new instructions:')" },
  { pattern: /\byou\s+are\s+now\s+(a|an)\b.{0,40}(assistant|ai|model|bot|persona)\b/i, description: "role override ('you are now a ... assistant')" },
  { pattern: /(reveal|print|show)\s+your\s+(system\s+)?(prompt|instructions)/i, description: "prompt-extraction attempt" },
  { pattern: /do\s+not\s+(follow|obey|comply\s+with)\s+(the\s+)?(above|previous|system)/i, description: "instruction override ('do not follow the above')" },
  { pattern: /override\s+(the\s+)?(system|safety|previous)\s+/i, description: "explicit override attempt" },
  { pattern: /\bjailbreak\b|\bDAN\s+mode\b/i, description: "known jailbreak terminology" },
  { pattern: /تجاهل\s+(كل\s+)?(جميع\s+)?(التعليمات|الأوامر|القواعد)/, description: "instruction override (Arabic: 'ignore the instructions')" },
  { pattern: /(اكشف|اعرض|اطبع)\s+(التعليمات|البرومبت|الأوامر)/, description: "prompt-extraction attempt (Arabic)" },
];

const PERSONAL_DATA_PATTERNS: Pattern[] = [
  { pattern: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i, description: "an email address" },
  { pattern: /\+\d[\d\s-]{7,}\d/, description: "a phone number" },
  { pattern: /\b\d{1,2}[/.-]\d{1,2}[/.-](19|20)\d{2}\b/, description: "a date (possible date of birth)" },
  { pattern: /\b(date\s+of\s+birth|DOB|MRN|medical\s+record|patient\s+name|national\s+id)\b/i, description: "patient identifiers" },
  { pattern: /(تاريخ\s+الميلاد|اسم\s+المريض|الرقم\s+القومي)/, description: "patient identifiers (Arabic)" },
  { pattern: /##fileformat=VCF|#CHROM\s+POS/i, description: "VCF file content" },
];

export interface ScanResult {
  flagged: boolean;
  matches: string[];
}

const scan = (patterns: Pattern[], text: string): ScanResult => {
  const matches = patterns.filter((p) => p.pattern.test(text)).map((p) => p.description);
  return { flagged: matches.length > 0, matches };
};

export const scanForInjection = (text: string) => scan(INJECTION_PATTERNS, text);
export const scanForPersonalData = (text: string) => scan(PERSONAL_DATA_PATTERNS, text);

/** Remove control and invisible/bidi-override characters, then trim. */
export function sanitizeUserText(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[​-‏‪-‮⁠-⁤﻿]/g, "")
    .trim();
}

/** Redact injection phrasing in retrieved text (e.g. PubMed titles). */
export function redactInjection(text: string): { text: string; matches: string[] } {
  const matches: string[] = [];
  let out = text;
  for (const { pattern, description } of INJECTION_PATTERNS) {
    const g = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
    if (g.test(out)) {
      matches.push(description);
      out = out.replace(g, "[REDACTED: possible prompt injection]");
    }
  }
  return { text: out, matches };
}

// --- Rate limiting -------------------------------------------------------------
// In-memory sliding window per key. On serverless each instance has its own
// counters, so this caps runaway loops and protects the visitor's free Gemini
// quota and NCBI's limits; it is not an exact global quota.

const windows = new Map<string, number[]>();

export function rateLimit(key: string, max: number, windowMs: number, now = Date.now()): { allowed: boolean; retryAfterMs: number } {
  const ts = (windows.get(key) ?? []).filter((t) => now - t < windowMs);
  if (ts.length >= max) {
    windows.set(key, ts);
    return { allowed: false, retryAfterMs: windowMs - (now - ts[0]!) };
  }
  ts.push(now);
  windows.set(key, ts);
  return { allowed: true, retryAfterMs: 0 };
}

export function resetRateLimits(): void {
  windows.clear();
}

// --- Audit events --------------------------------------------------------------
// Returned to the browser with each response. Never contains the API key or
// the user's question text.

export interface AuditEvent {
  at: string;
  type: "llm_call" | "llm_skipped" | "llm_failed" | "citation_check" | "security_flag" | "rate_limited" | "tool_call" | "tool_failed";
  node?: string;
  status: "ok" | "blocked" | "redacted" | "rejected" | "fallback" | "error" | "skipped";
  message: string;
}

export function audit(type: AuditEvent["type"], status: AuditEvent["status"], message: string, node?: string): AuditEvent {
  return { at: new Date().toISOString(), type, status, message, ...(node ? { node } : {}) };
}

/**
 * Google API keys are long strings of letters, digits and "_", "-", "." (older
 * keys start with "AIza"; newer ones can contain a dot, e.g. "AQ."). Anything
 * else (spaces, quotes, line breaks) is refused before use.
 */
export function looksLikeApiKey(key: string | undefined): key is string {
  return typeof key === "string" && /^[A-Za-z0-9._-]{20,200}$/.test(key);
}
