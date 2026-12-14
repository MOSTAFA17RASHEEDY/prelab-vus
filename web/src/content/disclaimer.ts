// Global disclaimer text (PLAN.md §0.6, §0.8). Used by the banner on every
// page (Phase 7). Keep this file the single source of the wording; docs/DISCLAIMER.md
// mirrors it for readers of the repo.

export type Lang = "en" | "ar";

export interface DisclaimerText {
  /** One-line banner shown at the top of every page. */
  banner: string;
  /** Longer text for Home and Data & Licenses. */
  full: string[];
  /** Label attached to every virtual (simulated) result. */
  predictedLabel: string;
  /** Short note next to the variant input. */
  noPersonalData: string;
  /** Footer line. */
  footer: string;
}

export const DISCLAIMER: Record<Lang, DisclaimerText> = {
  en: {
    banner:
      "Research prototype — not a medical device, not for clinical use.",
    full: [
      "Foresay is a non-commercial research prototype. It is not a medical device and must not be used for diagnosis, treatment, or any clinical decision.",
      "Virtual experiment results are computer predictions. They are always labelled PREDICTED and are never counted as laboratory evidence (PS3/BS3) in any classification shown here.",
      "Classifications shown here are simplified and for demonstration only. For any real person, consult a qualified clinical genetics service.",
      "Experiments are described only by what they measure and how to read the result. This site does not provide laboratory protocols.",
      "The demo covers one gene (BRCA1) and uses public data under their own licenses (see Data & Licenses).",
    ],
    predictedLabel: "PREDICTED — not lab evidence",
    noPersonalData:
      "Enter a variant identifier only (gene + HGVS, or chr:pos:ref:alt). Do not enter names, patient details, or upload files.",
    footer: "Non-commercial research prototype. Hosted on Vercel Hobby.",
  },
  ar: {
    banner:
      "نموذج بحثي أولي — ليس جهازًا طبيًا، وغير مخصص للاستخدام السريري.",
    full: [
      "Foresay نموذج بحثي أولي غير تجاري. ليس جهازًا طبيًا، ولا يجوز استخدامه للتشخيص أو العلاج أو اتخاذ أي قرار سريري.",
      "نتائج التجربة الافتراضية هي تنبؤات حاسوبية. تحمل دائمًا وسم «متنبَّأ به»، ولا تُحتسب أبدًا دليلًا مخبريًا (PS3/BS3) في أي تصنيف يظهر هنا.",
      "التصنيفات المعروضة هنا مبسّطة ولأغراض العرض فقط. لأي حالة حقيقية، يُرجى استشارة خدمة وراثة سريرية مؤهلة.",
      "تُوصف التجارب فقط بما تقيسه وبكيفية قراءة نتيجتها. لا يقدّم هذا الموقع بروتوكولات مخبرية.",
      "يغطي العرض جينًا واحدًا (BRCA1) ويستخدم بيانات عامة وفق تراخيصها الخاصة (انظر صفحة البيانات والتراخيص).",
    ],
    predictedLabel: "متنبَّأ به — ليس دليلًا مخبريًا",
    noPersonalData:
      "أدخل مُعرّف المتغيّر فقط (اسم الجين + HGVS، أو chr:pos:ref:alt). لا تُدخل أسماء أو بيانات مرضى، ولا ترفع ملفات.",
    footer: "نموذج بحثي أولي غير تجاري. مستضاف على Vercel Hobby.",
  },
};
