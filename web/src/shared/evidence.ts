// Evidence from existing data -> ACMG points (PLAN.md Phase 5).
// Simplified on purpose and labelled so: only population frequency and
// AlphaMissense are scored. ClinVar is shown as the authority but never adds
// points (it may already include the SGE data: no double counting).
// No lab (SGE) result and no PREDICTED result is used here.
//
// SHARED FILE: source of truth is server/src/shared/; web/src/shared/ is a copy.

import { signedPoints, tierFromPoints, type Strength, type Tier } from "./acmg.js";

export type EvidenceCode = "BA1" | "BS1" | "PM2" | "PP3" | "BP4" | "PS3" | "BS3";

export interface EvidenceItem {
  code: EvidenceCode;
  direction: "pathogenic" | "benign";
  /** null only for BA1, which is stand-alone and not scored in points. */
  strength: Strength | null;
  points: number;
  reason: string;
  /** Key into docs/SOURCES.md. */
  source: string;
  /** ID in the shared evidence list (Phase 6 citation checks). */
  evidenceId: string;
}

/** The variant fields this module reads (a subset of variants_public.json). */
export interface EvidenceVariant {
  id: string;
  type: string;
  am: { score: number } | null;
  gnomad: { ac: number; an: number; faf95_max: number | null; filters: string[] } | null;
  clinvar: { variation_id: string; significance: string | null; review_status: string | null } | null;
}

export interface ClinvarView {
  variationId: string;
  significance: string | null;
  reviewStatus: string | null;
  /** Reviewed by an expert panel or a practice guideline (ClinVar's own wording). */
  expertReviewed: boolean;
}

export interface EvidenceSummary {
  variantId: string;
  items: EvidenceItem[];
  /** Sum of points; null when a stand-alone code (BA1) decides the tier. */
  points: number | null;
  tier: Tier;
  standAlone: "BA1" | null;
  clinvar: ClinvarView | null;
  /** Evidence types this prototype does not evaluate for this variant. */
  notEvaluated: string[];
  caveats: string[];
}

// --- Population frequency: ClinGen ENIGMA BRCA1/BRCA2 VCEP ------------------
// Parsons MT, et al. AJHG 111(9):2044-2058 (2024), PMC11393667, Table 1
// (docs/SOURCES.md §5, VERIFIED):
//   BA1  filtering allele frequency >= 0.001 (stand-alone)
//   BS1  Strong at FAF >= 0.0001; Supporting at FAF >= 0.00002 and < 0.0001
//   PM2  Supporting, only when ABSENT from the population dataset
// Simplification: we use gnomAD v4 joint fafmax.faf95_max and do not apply the
// VCEP's exome/genome and read-depth rules.
export const ENIGMA_BA1_FAF = 0.001;
export const ENIGMA_BS1_STRONG_FAF = 0.0001;
export const ENIGMA_BS1_SUPPORTING_FAF = 0.00002;

// --- AlphaMissense PP3/BP4: ClinGen SVI calibration --------------------------
// Bergquist T, et al. Genet Med 27:101402 (2025), PMC12208618, Table 1
// (docs/SOURCES.md §2, VERIFIED). Published intervals:
//   BP4 (-3) <= 0.070 | Moderate [0.071, 0.099] | Supporting [0.100, 0.169]
//   indeterminate [0.170, 0.791]
//   PP3 Supporting [0.792, 0.905] | Moderate [0.906, 0.971] | (+3) [0.972, 0.989] | Strong >= 0.990
// Bounds are rounded to 3 decimals but scores have 4, so a score between two
// published bounds gets the WEAKER strength. The +/-3 intervals become Moderate
// (+/-2): Tavtigian 2020 has no 3-point level.
export const AM_PP3_STRONG = 0.99;
export const AM_PP3_MODERATE = 0.906; // also covers the (+3) interval
export const AM_PP3_SUPPORTING = 0.792;
export const AM_BP4_MODERATE = 0.099; // also covers the (-3) interval
export const AM_BP4_SUPPORTING = 0.169;

const NULL_TYPES = new Set(["nonsense", "frameshift", "canonical_splice", "start_lost"]);

function item(code: EvidenceCode, direction: EvidenceItem["direction"], strength: Strength, reason: string, source: string, evidenceId: string): EvidenceItem {
  return { code, direction, strength, points: signedPoints(direction, strength), reason, source, evidenceId };
}

export function frequencyEvidence(v: EvidenceVariant): EvidenceItem | null {
  const g = v.gnomad;
  const eid = `gnomad:${v.id}`;
  if (g === null) {
    return item("PM2", "pathogenic", "supporting", "Not seen in gnomAD v4.", "ENIGMA-VCEP-2024", eid);
  }
  if (g.filters.length > 0 || g.faf95_max === null) return null; // failed QC, or too few alleles for a FAF
  const faf = g.faf95_max;
  if (faf >= ENIGMA_BA1_FAF) {
    return { code: "BA1", direction: "benign", strength: null, points: 0, reason: `gnomAD filtering allele frequency ${faf} is at or above ${ENIGMA_BA1_FAF}.`, source: "ENIGMA-VCEP-2024", evidenceId: eid };
  }
  if (faf >= ENIGMA_BS1_STRONG_FAF) {
    return item("BS1", "benign", "strong", `gnomAD filtering allele frequency ${faf} is at or above ${ENIGMA_BS1_STRONG_FAF}.`, "ENIGMA-VCEP-2024", eid);
  }
  if (faf >= ENIGMA_BS1_SUPPORTING_FAF) {
    return item("BS1", "benign", "supporting", `gnomAD filtering allele frequency ${faf} is between ${ENIGMA_BS1_SUPPORTING_FAF} and ${ENIGMA_BS1_STRONG_FAF}.`, "ENIGMA-VCEP-2024", eid);
  }
  return null;
}

export function alphaMissenseEvidence(v: EvidenceVariant): EvidenceItem | null {
  if (v.type !== "missense" || !v.am) return null;
  const s = v.am.score;
  const eid = `am:${v.id}`;
  const src = "Bergquist-2025";
  const why = (level: string) => `AlphaMissense score ${s} is in the ClinGen-calibrated ${level} range.`;
  if (s >= AM_PP3_STRONG) return item("PP3", "pathogenic", "strong", why("PP3 Strong"), src, eid);
  if (s >= AM_PP3_MODERATE) return item("PP3", "pathogenic", "moderate", why("PP3 Moderate"), src, eid);
  if (s >= AM_PP3_SUPPORTING) return item("PP3", "pathogenic", "supporting", why("PP3 Supporting"), src, eid);
  if (s <= AM_BP4_MODERATE) return item("BP4", "benign", "moderate", why("BP4 Moderate"), src, eid);
  if (s <= AM_BP4_SUPPORTING) return item("BP4", "benign", "supporting", why("BP4 Supporting"), src, eid);
  return null;
}

export function clinvarView(v: EvidenceVariant): ClinvarView | null {
  const c = v.clinvar;
  if (!c) return null;
  const rs = c.review_status;
  return {
    variationId: c.variation_id,
    significance: c.significance,
    reviewStatus: rs,
    expertReviewed: rs === "reviewed by expert panel" || rs === "practice guideline",
  };
}

export function summarizeItems(variantId: string, items: EvidenceItem[], base: Omit<EvidenceSummary, "variantId" | "items" | "points" | "tier" | "standAlone">): EvidenceSummary {
  const ba1 = items.some((i) => i.code === "BA1");
  const points = ba1 ? null : items.reduce((s, i) => s + i.points, 0);
  return {
    variantId,
    items,
    points,
    tier: points === null ? "Benign" : tierFromPoints(points),
    standAlone: ba1 ? "BA1" : null,
    ...base,
  };
}

export function buildEvidence(v: EvidenceVariant): EvidenceSummary {
  const items = [frequencyEvidence(v), alphaMissenseEvidence(v)].filter((x): x is EvidenceItem => x !== null);

  const notEvaluated = ["splicing predictions (SpliceAI: PP3/BP4 for splicing, BP7)", "clinical and family data (PS4, PP1, PP4, BP5, BS2, BS4, PM3)", "same-residue evidence (PS1, PM5)"];
  if (NULL_TYPES.has(v.type)) notEvaluated.unshift("PVS1 (loss-of-function variant decision tree)");
  if (v.type === "missense") notEvaluated.push("BP1_Strong (ENIGMA: missense outside a clinically important domain)");

  const caveats: string[] = ["Simplified evidence: only population frequency and AlphaMissense are scored."];
  if (v.type === "missense") {
    caveats.push("The ENIGMA BRCA1 expert panel uses BayesDel, not AlphaMissense, for PP3/BP4, and only inside clinically important domains. This prototype uses the general ClinGen AlphaMissense calibration.");
  }
  if (v.gnomad && v.gnomad.filters.length > 0) caveats.push(`gnomAD flags this variant (${v.gnomad.filters.join(", ")}), so frequency evidence is not used.`);
  if (NULL_TYPES.has(v.type)) caveats.push("Loss-of-function variants are usually classified with PVS1, which is not evaluated here. Check ClinVar.");

  return summarizeItems(v.id, items, { clinvar: clinvarView(v), notEvaluated, caveats });
}
