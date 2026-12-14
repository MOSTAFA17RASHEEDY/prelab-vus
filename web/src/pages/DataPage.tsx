// Mirrors docs/LICENSES.md and docs/SOURCES.md (the repo files are the source
// of truth; keep this page in step when they change).

import { Mono, PageTitle, SectionHead } from "../components/ui";
import { DISCLAIMER } from "../content/disclaimer";
import { useI18n } from "../lib/i18n";

const SOURCES = [
  {
    name: "BRCA1 saturation genome editing (SGE) function scores",
    cite: "Findlay GM et al. Nature 562:217–222 (2018). doi:10.1038/s41586-018-0461-z",
    link: "https://www.mavedb.org/score-sets/urn:mavedb:00000097-0-2",
    linkText: "MaveDB urn:mavedb:00000097-0-2",
    use: "The lab result (3,893 variants), its class cut-offs, the train/test split and the hidden results for the demo.",
    license: "CC0 1.0",
  },
  {
    name: "AlphaMissense",
    cite: "Cheng J et al. Science 381:eadg7492 (2023). Predictions © DeepMind Technologies Limited 2023. Not validated for clinical use.",
    link: "https://doi.org/10.5281/zenodo.10813168",
    linkText: "Zenodo 10813168 (v3)",
    use: "Missense pathogenicity score: model input, and PP3/BP4 by ClinGen-calibrated thresholds.",
    license: "CC BY 4.0",
  },
  {
    name: "ClinVar",
    cite: "Landrum MJ et al. ClinVar. Nucleic Acids Res. Data from NCBI; submitters may hold their own rights.",
    link: "https://www.ncbi.nlm.nih.gov/clinvar/",
    linkText: "NCBI ClinVar",
    use: "Current classification and review status (context only; not scored as evidence).",
    license: "NCBI: no restrictions on use",
  },
  {
    name: "gnomAD v4.1",
    cite: "This tool includes data from the gnomAD v4.1 release. Chen S et al. Nature 625:92–100 (2024). Users must not try to re-identify participants.",
    link: "https://gnomad.broadinstitute.org/",
    linkText: "gnomad.broadinstitute.org",
    use: "Population frequency (FAF) for BA1 / BS1 / PM2. No SpliceAI or other annotations are taken from gnomAD.",
    license: "CC0 1.0",
  },
  {
    name: "Ensembl (GRCh38, MANE transcript ENST00000357654)",
    cite: "Martin FJ et al. Ensembl 2023. Nucleic Acids Res 51:D933 (2023).",
    link: "https://www.ensembl.org/",
    linkText: "ensembl.org",
    use: "Mapping SGE variants to GRCh38 and naming their consequence. Only derived coordinates are kept.",
    license: "No restrictions",
  },
  {
    name: "PubMed (live, optional)",
    cite: "NCBI E-utilities. Only titles, PMIDs and links are shown; abstracts may be under publisher copyright and are never stored.",
    link: "https://www.ncbi.nlm.nih.gov/home/about/policies/",
    linkText: "NCBI policies",
    use: "Up to 3 article titles when the visitor turns it on.",
    license: "NCBI policies",
  },
];

const NUMBERS = [
  { what: "ACMG/AMP points (1/2/4/8) and tiers", src: "Tavtigian et al. 2020, Hum Mutat 41:1734", link: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8011844/" },
  { what: "AlphaMissense → PP3/BP4 strength thresholds", src: "Bergquist et al. 2025, Table 1", link: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12208618/" },
  { what: "BRCA1 frequency rules (BA1 / BS1 / PM2)", src: "ENIGMA VCEP, Parsons et al. 2024, AJHG 111:2044", link: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11393667/" },
  { what: "SGE OddsPath 52.4 / 0.02 → PS3 / BS3 strong", src: "Fayer et al. 2021, AJHG 108:2248", link: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8715144/" },
  { what: "OddsPath → evidence strength table", src: "Brnich et al. 2019, Genome Med 12:3, Table 3", link: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6938631/" },
  { what: "SGE class cut-offs (−1.328 / −0.748)", src: "Findlay et al. 2018 via MaveDB calibration", link: "https://www.mavedb.org/score-sets/urn:mavedb:00000097-0-2" },
];

const LIMITS = {
  en: [
    "One gene (BRCA1), one assay (SGE), four hidden test exons. Do not generalise beyond that.",
    "The virtual assay never predicts \"intermediate\". It abstains on nearly half of the test variants (it covers missense, nonsense and canonical splice only).",
    "On missense, the gain over \"always say functional\" is modest (86.8% vs 81.1%), because most test missense variants are functional.",
    "The ACMG view is simplified: splicing predictions, PVS1, clinical, family and same-residue evidence are not evaluated.",
    "Training variants' lab results were used to fit the model, so revealing one is not a fair test (the page says so).",
    "Gemini text (when a key is used) is checked by code for citations and numbers, but it is still machine-written language.",
    "Never-tested variants: single-letter changes (SNVs) in the coding sequence and up to 30 bases into each intron only. No insertions, deletions or UTRs.",
    "Outside the 13 exons the 2018 lab tested, every prediction is an extrapolation: the model never saw a lab result there, and no accuracy is claimed.",
    "Lab results you enter are not checked by Foresay. A new model version is made offline by scripts/retrain.py and goes live only if a person decides so.",
  ],
  ar: [
    "جين واحد (BRCA1)، واختبار واحد (SGE)، وأربعة exons اختبار مخفية. لا تعمّم أبعد من ذلك.",
    "الاختبار الافتراضي لا يتوقع «متوسط» أبدًا، ويمتنع في نحو نصف متغيرات الاختبار (يغطي missense وnonsense ومواقع التضفير الأساسية فقط).",
    "في missense، التحسن مقارنة بـ«دائمًا يعمل» متواضع (86.8% مقابل 81.1%)، لأن أغلب متغيرات missense في الاختبار تعمل.",
    "عرض ACMG مبسّط: تنبؤات التضفير وPVS1 والأدلة السريرية والعائلية وأدلة نفس الحمض الأميني غير مُقيّمة.",
    "نتائج متغيرات التدريب استُخدمت في تدريب النموذج، لذلك كشف أحدها ليس اختبارًا عادلًا (والصفحة تقول ذلك).",
    "نص Gemini (عند استخدام مفتاح) يفحصه الكود من حيث الاستشهادات والأرقام، لكنه يبقى لغة مكتوبة آليًا.",
    "المتغيرات التي لم تُختبر: تغييرات الحرف الواحد (SNV) في الجزء المُشفِّر وحتى 30 قاعدة داخل كل intron فقط. لا إدخال ولا حذف ولا UTR.",
    "خارج الـ13 exon التي اختبرها معمل 2018، كل توقع استنتاج خارج نطاق التدريب: النموذج لم يرَ نتيجة معملية هناك، ولا ندّعي أي دقة.",
    "النتائج التي تُدخلها لا يتحقق منها Foresay. النسخة الجديدة من النموذج تُصنع خارج الموقع بالسكربت scripts/retrain.py، ولا تُستخدم إلا إذا قرر إنسان ذلك.",
  ],
};

export function DataPage() {
  const { s, lang } = useI18n();
  return (
    <div className="max-w-4xl">
      <PageTitle title={s.data.title} />

      <section className="mb-12">
        <SectionHead n="01" title={s.data.sources} />
        <div className="border-t border-ink" dir="ltr" lang="en">
          {SOURCES.map((x) => (
            <div key={x.name} className="grid gap-x-6 gap-y-1 border-b border-hairline py-4 text-left md:grid-cols-[1fr_9rem]">
              <div>
                <h3 className="font-serif text-body-lg font-semibold text-ink">{x.name}</h3>
                <p className="font-sans text-body-sm text-ink">{x.use}</p>
                <p className="mt-1 font-sans text-body-sm text-ink-muted">{x.cite}</p>
                <a href={x.link} target="_blank" rel="noreferrer" className="mt-1 inline-block font-mono text-code-sm text-verified hover:underline">
                  {x.linkText}
                </a>
              </div>
              <div className="font-mono text-code-sm text-ink md:text-end">{x.license}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-12">
        <SectionHead n="02" title={s.data.methods} />
        <ul className="border-t border-hairline" dir="ltr" lang="en">
          {NUMBERS.map((n) => (
            <li key={n.what} className="grid gap-x-6 border-b border-hairline py-2.5 text-left font-sans text-body-sm md:grid-cols-[1fr_1fr]">
              <span className="text-ink">{n.what}</span>
              <a href={n.link} target="_blank" rel="noreferrer" className="text-verified hover:underline">
                {n.src}
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-3 font-sans text-body-sm text-ink-muted">
          <Mono>docs/SOURCES.md</Mono> · <Mono>docs/LICENSES.md</Mono>
        </p>
      </section>

      <section className="mb-12">
        <SectionHead n="03" title={s.data.limits} />
        <ul className="space-y-2">
          {LIMITS[lang].map((t) => (
            <li key={t} className="border-s-2 border-hairline-strong ps-3 font-serif text-body-md text-ink">
              {t}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <SectionHead n="04" title={s.data.disclaimer} />
        <div className="space-y-3">
          {DISCLAIMER[lang].full.map((t) => (
            <p key={t} className="font-serif text-body-md text-ink">
              {t}
            </p>
          ))}
        </div>
      </section>
    </div>
  );
}
