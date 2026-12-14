// Turn the user's text into a variant in our BRCA1 dataset (deterministic).
// Accepted forms (identifiers only, PLAN.md ground rule 6):
//   17:43057063:C:T  chr17-43057063-C-T  chr17:g.43057063C>T
//   c.5096G>A  NM_007294.4:c.5096G>A
//   p.Arg1699Gln  p.R1699Q  R1699Q   (may match several SNVs -> candidates)

import type { VariantRecord } from "../sim/types.js";

const ONE_TO_THREE: Record<string, string> = {
  A: "Ala", R: "Arg", N: "Asn", D: "Asp", C: "Cys", E: "Glu", Q: "Gln", G: "Gly", H: "His", I: "Ile",
  L: "Leu", K: "Lys", M: "Met", F: "Phe", P: "Pro", S: "Ser", T: "Thr", W: "Trp", Y: "Tyr", V: "Val", "*": "Ter", X: "Ter",
};

export interface Resolution {
  status: "found" | "ambiguous" | "not_in_dataset" | "no_identifier" | "unsupported_kind";
  variant?: VariantRecord;
  candidates?: VariantRecord[];
  query?: string;
}

const OTHER_GENES = /\b(BRCA2|PALB2|TP53|PTEN|ATM|CHEK2|CDH1|STK11|MLH1|MSH2|MSH6|PMS2|EPCAM|APC|RAD51C|RAD51D|BRIP1|BARD1|NBN|CFTR|HBB)\b/i;

export function mentionsOtherGene(text: string): string | null {
  return OTHER_GENES.exec(text)?.[1]?.toUpperCase() ?? null;
}

export function resolveVariant(text: string, all: readonly VariantRecord[]): Resolution {
  const t = text.replace(/\s+/g, " ").trim();

  // Insertions, deletions and duplications are real variants, but Foresay only
  // covers single-letter changes (SNVs). Say so instead of "not found".
  const indel = /\b(?:c|g)\.[-*]?\d+(?:[+-]\d+)?(?:_[-*]?\d+(?:[+-]\d+)?)?(del|dup|ins|delins)[ACGT\d]*/i.exec(t);
  if (indel) return { status: "unsupported_kind", query: indel[0] };

  const g = /(?:chr)?17\s*[:\-_ ]\s*(?:g\.)?(\d{6,9})\s*[:\-_ ]?\s*([ACGT])\s*(?:[:\-_ ]|>)\s*([ACGT])\b/i.exec(t);
  if (g) {
    const id = `17:${g[1]}:${g[2]!.toUpperCase()}:${g[3]!.toUpperCase()}`;
    const v = all.find((x) => x.id === id);
    return v ? { status: "found", variant: v, query: id } : { status: "not_in_dataset", query: id };
  }

  const c = /\bc\.([-*]?\d+(?:[+-]\d+)?)\s*([ACGT])\s*>\s*([ACGT])/i.exec(t);
  if (c) {
    const q = `c.${c[1]}${c[2]!.toUpperCase()}>${c[3]!.toUpperCase()}`;
    const v = all.find((x) => x.hgvs_c.endsWith(`:${q}`));
    return v ? { status: "found", variant: v, query: q } : { status: "not_in_dataset", query: q };
  }

  let p: string | null = null;
  const p3 = /\bp\.\(?([A-Z][a-z]{2})(\d{1,4})([A-Z][a-z]{2}|\*|=)\)?/.exec(t);
  const p1 = /\b(?:p\.)?\(?([ACDEFGHIKLMNPQRSTVWY])(\d{1,4})([ACDEFGHIKLMNPQRSTVWYX*])\)?(?![A-Za-z0-9])/.exec(t);
  if (p3) p = `p.${p3[1]}${p3[2]}${p3[3] === "*" ? "Ter" : p3[3]}`;
  else if (p1) p = `p.${ONE_TO_THREE[p1[1]!]}${p1[2]}${ONE_TO_THREE[p1[3]!]}`;
  if (p) {
    const matches = all.filter((x) => x.hgvs_p?.endsWith(`:${p}`));
    if (matches.length === 1) return { status: "found", variant: matches[0], query: p };
    if (matches.length > 1) return { status: "ambiguous", candidates: matches, query: p };
    return { status: "not_in_dataset", query: p };
  }

  return { status: "no_identifier" };
}
