// Labels and number formatting shared by evidence texts, code warnings and the
// template writer. Arabic text keeps gene/HGVS names and evidence codes in
// Latin script and uses Western digits, so the number check stays simple.

import type { Tier } from "../shared/acmg.js";
import type { ExperimentId, SgeClass } from "../shared/types.js";
import type { Lang } from "./checks.js";

export const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

export const TYPE_LABEL: Record<string, { en: string; ar: string }> = {
  missense: { en: "missense variant (one amino acid changes)", ar: "متغير missense (يتغير حمض أميني واحد)" },
  synonymous: { en: "synonymous variant (the amino acid stays the same)", ar: "متغير synonymous (الحمض الأميني لا يتغير)" },
  nonsense: { en: "nonsense variant (an early stop signal)", ar: "متغير nonsense (إشارة توقف مبكرة)" },
  start_lost: { en: "start-lost variant (the start signal is changed)", ar: "متغير start-lost (إشارة البداية تغيرت)" },
  stop_lost: { en: "stop-lost variant (the stop signal is changed)", ar: "متغير stop-lost (إشارة التوقف تغيرت)" },
  canonical_splice: { en: "canonical splice-site variant", ar: "متغير في موقع التضفير الأساسي (canonical splice site)" },
  splice_region: { en: "splice-region variant (near an exon-intron border)", ar: "متغير في منطقة التضفير (قرب حدود exon-intron)" },
  intronic: { en: "intronic variant", ar: "متغير داخل الـintron" },
  utr5: { en: "variant in the untranslated start region (UTR)", ar: "متغير في منطقة البداية غير المترجمة (UTR)" },
  utr3: { en: "variant in the untranslated end region (UTR)", ar: "متغير في منطقة النهاية غير المترجمة (UTR)" },
  frameshift: { en: "frameshift variant", ar: "متغير frameshift" },
};

export const CLASS_LABEL: Record<SgeClass, { en: string; ar: string }> = {
  FUNC: { en: "functional", ar: "يعمل (functional)" },
  INT: { en: "intermediate", ar: "متوسط (intermediate)" },
  LOF: { en: "non-functional", ar: "لا يعمل (non-functional)" },
};

export const TIER_LABEL: Record<Tier, { en: string; ar: string }> = {
  Pathogenic: { en: "Pathogenic", ar: "ممرض (Pathogenic)" },
  "Likely pathogenic": { en: "Likely pathogenic", ar: "غالبا ممرض (Likely pathogenic)" },
  "Uncertain significance": { en: "Uncertain significance (VUS)", ar: "غير مؤكد الأهمية (VUS)" },
  "Likely benign": { en: "Likely benign", ar: "غالبا غير ضار (Likely benign)" },
  Benign: { en: "Benign", ar: "غير ضار (Benign)" },
};

export const EXPERIMENT_LABEL: Record<ExperimentId, { en: string; ar: string }> = {
  cell_function_assay: { en: "cell function assay", ar: "اختبار وظيفة الخلية" },
  rna_splicing_assay: { en: "RNA splicing assay", ar: "اختبار تضفير الـRNA" },
};

export const typeLabel = (t: string, lang: Lang = "en") => TYPE_LABEL[t]?.[lang] ?? t;
export const tierLabel = (t: Tier, lang: Lang = "en") => TIER_LABEL[t][lang];
export const classLabel = (c: SgeClass, lang: Lang = "en") => CLASS_LABEL[c][lang];
export const expLabel = (e: ExperimentId, lang: Lang = "en") => EXPERIMENT_LABEL[e][lang];
