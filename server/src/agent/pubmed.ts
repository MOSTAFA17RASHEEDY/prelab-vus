// Optional live PubMed search (NCBI E-utilities, free). Must fail gracefully:
// any error or timeout returns no articles and the workflow continues.
// Titles are untrusted text: injection phrasing is redacted before any prompt.
// No contact email or user data is sent (only the variant name).

import { redactInjection } from "./security.js";

export interface PubmedArticle {
  pmid: string;
  title: string;
  year: string | null;
  redacted: boolean;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";

export async function searchPubmed(terms: string[], fetchImpl: FetchLike = fetch, timeoutMs = 6000, max = 3): Promise<PubmedArticle[]> {
  const quoted = terms.filter(Boolean).map((t) => `"${t.replace(/"/g, "")}"[tiab]`);
  if (quoted.length === 0) return [];
  const term = `BRCA1[tiab] AND (${quoted.join(" OR ")})`;
  const signal = AbortSignal.timeout(timeoutMs);
  const search = await fetchImpl(`${EUTILS}/esearch.fcgi?db=pubmed&retmode=json&tool=prelab&retmax=${max}&sort=relevance&term=${encodeURIComponent(term)}`, { signal });
  if (!search.ok) throw new Error(`PubMed search HTTP ${search.status}`);
  const ids = ((await search.json()) as { esearchresult?: { idlist?: string[] } }).esearchresult?.idlist ?? [];
  if (ids.length === 0) return [];
  const sum = await fetchImpl(`${EUTILS}/esummary.fcgi?db=pubmed&retmode=json&tool=prelab&id=${ids.map(encodeURIComponent).join(",")}`, { signal });
  if (!sum.ok) throw new Error(`PubMed summary HTTP ${sum.status}`);
  const result = ((await sum.json()) as { result?: Record<string, { title?: string; pubdate?: string }> }).result ?? {};
  return ids
    .filter((id) => /^\d+$/.test(id) && result[id]?.title)
    .map((id) => {
      const r = redactInjection(String(result[id]!.title).slice(0, 300));
      return { pmid: id, title: r.text, year: /\b(19|20)\d{2}\b/.exec(result[id]!.pubdate ?? "")?.[0] ?? null, redacted: r.matches.length > 0 };
    });
}
