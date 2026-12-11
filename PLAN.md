# PLAN.md — PreLab: Virtual Pre-Lab for VUS (BRCA1 Research Prototype)

> **Research prototype — not a medical device, not for clinical use.**
> A free, public demo showing how an AI-agent system can (1) plan a
> functional experiment for a Variant of Uncertain Significance (VUS),
> (2) run a *virtual* version of that experiment first and **lock** its
> predicted result, then (3) compare the prediction against the real lab
> result once it exists, building a public accuracy record.

---

## 0. Ground rules for Claude Code (read before every phase)

1. **100% free.** No paid APIs, no paid hosting, no paid databases, no
   credit card anywhere. Hosting = Vercel Hobby (free). LLM = Google Gemini
   free tier, **bring-your-own-key** (BYOK) only: each visitor pastes their
   own key in Settings, stored only in their browser `localStorage`. The server
   never stores keys. No `GEMINI_API_KEY` on the deployed project.
2. **Heavy work happens offline, on the laptop, once.** Vercel only serves
   small pre-built JSON + a light API. No ML model runs on Vercel. No GPU
   anywhere. Keep every serverless function well under Vercel's size limit
   (no large native binaries).
3. **Science math is deterministic code, never the LLM.** Calibration,
   virtual-experiment results, ACMG points, locking, and comparison are plain
   TypeScript/Python functions with unit tests. The LLM only plans, explains
   and writes text, and it may only cite evidence the code already produced.
4. **Never invent numbers.** Every threshold (AlphaMissense cut-offs, ACMG
   points, calibrated PP3/BP4 thresholds) must come from a published source.
   Put the citation in a code comment and in `docs/SOURCES.md`. If a number
   cannot be verified, stop and write `TODO(verify)`. Do not guess.
5. **Licenses first.** Before downloading or committing any dataset, record
   its license in `docs/LICENSES.md`. If redistribution is not allowed, do not
   commit the raw file. Download it at build time or commit only derived numbers.
6. **No personal data.** The app accepts **variant identifiers only**
   (gene + HGVS or chr:pos:ref:alt). No VCF upload, no names, no patient
   info. Show this in the UI. (This keeps the demo outside personal-data laws.)
7. **Scope is concept-level biology only.** Describe experiments by *what
   they measure* and *what result means what*. Do **not** generate
   step-by-step wet-lab protocols, reagents, or procedures. Out of scope.
8. **Prototype labels everywhere.** A banner on every page, plus the
   "virtual result" is always labeled **PREDICTED**, never counted as lab
   evidence (PS3/BS3) in any classification.
9. Same stack and habits as my other projects (Genomic Research Copilot,
   Clinical Variant Report Reviewer): Node/TypeScript server + React/Vite/
   Tailwind v4 web, two separate `package.json` (no npm workspaces), Vercel
   Services in `vercel.json`, `.vercelignore`, and a build log in this file.
10. After each phase: update the **Build Log** at the bottom (what was done,
    decisions, real bugs hit), then stop and wait for my OK.

---

## 1. Scope of the demo (keep it small and honest)

- **One gene:** BRCA1.
- **One experiment type with a real simulator:** a *cell function assay*
  (does the gene still work when the variant is present? → functional /
  intermediate / non-functional). Ground truth = the published BRCA1
  saturation genome editing dataset (Findlay et al., *Nature* 2018).
- **A second experiment type listed but marked "no simulator yet":** RNA
  splicing assay. The Designer can recommend it, and the Virtual Experimenter
  honestly says it cannot simulate it in this prototype.
- **Demo mode = blinded benchmark:** part of the real lab results is hidden.
  The system predicts and locks first, then the user clicks "Reveal lab
  result" and the Comparator scores it. The full lab → predict → compare loop
  runs with no wet lab.

---

## 2. Architecture

```
OFFLINE (laptop, once)                          ONLINE (Vercel, free)
──────────────────────                          ─────────────────────
scripts/ (Python)                               web/  React UI
 ├─ download + license check                     │
 ├─ liftover hg19→hg38                           ▼
 ├─ join: SGE + AlphaMissense + ClinVar     server/  Express API (Node/TS)
 │        + gnomAD (+ GME optional)           ├─ /api/variants  (static JSON)
 ├─ train/test split (sealed test set)        ├─ /api/simulate  (deterministic)
 ├─ fit calibration (train only)              ├─ /api/evidence  (ACMG points + what-if)
 ├─ seal predictions (hash) → then evaluate   ├─ /api/plan      (LangGraph agents, BYOK Gemini)
 └─ write small JSON → server/data/           └─ /api/reveal    (demo: hidden result)
```

### The 7 agents (LangGraph.js)

| # | Node | Type | Job |
|---|---|---|---|
| 1 | Intake | LLM | Parse the question → gene, variant, goal. Reject non-BRCA1 politely. |
| 2 | Researcher | Tools | ClinVar + gnomAD from pre-built data. Optional live PubMed search. |
| 3 | Predictor | Code | AlphaMissense score + calibrated PP3/BP4 evidence. |
| 4 | Designer | LLM + rules | Pick an experiment from `experiments.json` (rules decide, LLM explains). |
| 5 | Virtual Experimenter | Code | Run the simulator → predicted readout in *lab units* + interval + confidence, or **abstain**. |
| 6 | Critic | LLM | Check the plan: missing info? "worth it?" result? contradictions? |
| 7 | Comparator | Code | After the real result: match / mismatch → triage → update the accuracy record. |

A Writer step (LLM) turns everything into a short report (English, with an
Arabic toggle), with citations only to evidence IDs the code produced.

---

## Phase 0 — Repo, licenses, guardrails

**Tasks**
- Create the structure: `scripts/`, `server/`, `web/`, `docs/`, `data/` (gitignored raw).
- `docs/LICENSES.md`: a table for every data source (name, URL, license,
  redistribution allowed?, attribution text). Check at least these:
  - Findlay 2018 BRCA1 SGE scores (prefer the MaveDB copy if its license is
    clearer; otherwise the authors' site / paper supplement)
  - AlphaMissense predictions (Zenodo)
  - ClinVar (NCBI, `variant_summary.txt` bulk file)
  - gnomAD (GraphQL API / downloads)
  - GME Variome (optional, check its terms)
- `docs/SOURCES.md`: every published threshold or number used, with citation.
- Global disclaimer component text (EN + AR).

**Done when:** licenses table is filled, no unknown-license data planned for commit.

---

## Phase 1 — Offline data build (Python, `scripts/`)

**Tasks**
1. Download the BRCA1 SGE function scores (≈3,900 SNVs with function score
   + class FUNC / INT / LOF).
2. The SGE coordinates are **hg19**. Lift over to **GRCh38** with a free
   chain file + `pyliftover` or CrossMap. Log any variants that fail.
3. AlphaMissense: stream the hg38 file and keep **BRCA1 rows only**.
4. ClinVar: download `variant_summary.txt.gz`, keep BRCA1 GRCh38 rows
   (significance, review status → star rating, conditions).
5. gnomAD: one GraphQL gene query for BRCA1 (GRCh38) → allele frequencies
   per variant, including the Middle Eastern group (`mid`). Respect rate limits.
6. (Optional) GME Variome: filter the BRCA1 region and lift over to GRCh38.
7. Join everything on `chr:pos:ref:alt` (GRCh38) → `variants.json`.
   Keep each record small. Fields: id, hgvs_c, hgvs_p, consequence, am_score,
   am_class, clinvar{...}, gnomad{af, af_mid}, gme{af}?, sge{score, class}.
8. **Split train/test by genomic blocks** (e.g. by exon), not randomly, to
   reduce position leakage. Test = the **sealed "hidden lab results"** set.
   Write `test_labels.json` separately from `variants_public.json` (the
   public file has **no** SGE labels for test variants).

**Done when:** a summary report prints counts per source, join rate,
liftover failures, and train/test sizes. All output JSON is small enough to commit.

---

## Phase 2 — Virtual Experimenter (deterministic core)

**Simulators** (`server/src/sim/`):
- `cellFunctionAssay(variant)`:
  - **Missense:** AlphaMissense score → *calibration model* → predicted SGE
    class + predicted score interval + confidence.
  - **Nonsense / frameshift / canonical splice (±1–2):** rule-based → predicted
    non-functional, with the rule stated as the reason.
  - **Everything else (synonymous, deep intronic, UTR…):** **ABSTAIN**,
    with the reason "no validated simulator for this variant type in this prototype".
- `rnaSplicingAssay(variant)`: always ABSTAIN in this prototype (listed for the future).

**Calibration** (`scripts/calibrate.py`, train set only):
- Fit the mapping from AlphaMissense score → SGE class (e.g. ordinal/
  logistic, or thresholds chosen on train). Save params to `calibration.json`.
- The confidence = calibrated probability of the predicted class.

**Output schema**
```json
{
  "variantId": "...", "experiment": "cell_function_assay",
  "status": "predicted | abstained",
  "predictedClass": "LOF", "predictedScoreInterval": [-2.1, -1.5],
  "confidence": 0.80, "reason": "...", "evidenceIds": ["am:..."],
  "modelVersion": "calib-v1", "label": "PREDICTED — not lab evidence"
}
```

**Done when:** unit tests cover each branch (missense / LOF rule / abstain).

---

## Phase 3 — Sealed benchmark + public accuracy record

**Order matters (this is the whole point):**
1. Run the simulator on **all test variants** using only public data.
2. Write `sealed_predictions.json`, compute its **SHA-256**, and write
   `SEAL.md` with the hash + timestamp. **Commit this before step 3.**
   (The git history then proves the predictions came before the reveal.)
3. Only then read `test_labels.json` and evaluate.

**Metrics** (`accuracy.json`): overall accuracy, per-class sensitivity /
specificity, confusion matrix, **abstain rate**, metrics per variant type,
and how many test variants are VUS in ClinVar (the cases that matter most).
Report results honestly even if they are weak.

**Done when:** `accuracy.json` + `SEAL.md` are committed, in that order.

---

## Phase 4 — Lock & Compare engine

- **Lock:** a prediction record → canonical JSON → SHA-256 (Web Crypto) +
  ISO timestamp → stored in browser `localStorage` (no server storage needed).
  Show the hash in the UI ("Locked 🔒 sha256: …").
- **Compare:** `compare(prediction, realResult)` → `match | partial | mismatch | n/a (abstained)`.
- **Mismatch triage** (shown as possibilities, not conclusions):
  1. model may be wrong for this region/type
  2. assay issue → check controls
  3. possibly something new → worth a closer look
- **Accuracy record:** combine the committed benchmark (`accuracy.json`)
  with the visitor's own demo reveals (local only), shown separately.

**Done when:** tests verify the hash is stable and the compare cases work.

---

## Phase 5 — Evidence + "Is this experiment worth it?" calculator

- Use the **points-based ACMG/AMP Bayesian framework** (ClinGen SVI):
  points per strength and the tier cut-offs. Verify the exact numbers from the
  published paper and cite it in `SOURCES.md`.
- Evidence used (simplified, labeled so): ClinVar (if confirmed, show it as
  the authority), gnomAD frequency (BA1/BS1/PM2-style), AlphaMissense as
  PP3/BP4 using the **ClinGen-calibrated** AlphaMissense thresholds (verify
  from the published calibration paper, do not invent).
- **What-if:** current points → "if the real assay shows non-functional, add
  PS3 at strength X → new tier?" and "if functional, add BS3 → new tier?".
  Output: `worth_it: true/false` + both possible tiers. Strength X is a
  setting, default from the published functional-evidence guidance.
- **The virtual result never adds PS3/BS3.** Only a real result can.

**Done when:** tests cover tier changes and "won't move" cases.

---

## Phase 6 — Agents (LangGraph.js + Gemini BYOK)

- Graph: Intake → Researcher → Predictor → Designer → Virtual Experimenter →
  Critic → Writer. The Comparator runs on reveal / real-result entry.
- Gemini key comes from the `X-Gemini-Api-Key` header (BYOK). Use the
  free-tier "lite/flash latest" model, like my Copilot project.
- `experiments.json` = a small library: `{id, name, whatItMeasures,
  readoutClasses, whenToUse, simulatorAvailable}`. **No protocols.**
- Designer rules: missense / LOF-type variants → cell function assay; near
  splice sites → RNA splicing assay (simulator not available → say so).
- Security (reuse from the Copilot project): prompt-injection scan on any
  retrieved text, jailbreak check on input, per-tool rate limits, an audit
  event list returned to the browser.
- Writer: 4–8 plain sentences, every claim cites an evidence ID, Arabic
  output when the UI language is Arabic. The code checks citation IDs exist
  (flag if not).
- Optional live PubMed search: NCBI E-utilities (free). It must fail
  gracefully and the demo still works without it.

**Done when:** the full graph runs locally with a BYOK key, and with no key
the UI explains that a key is needed and still shows the deterministic parts
(prediction, lock, evidence, compare).

---

## Phase 7 — Web UI (React + Vite + Tailwind v4, EN/AR toggle, RTL for AR)

Pages:
1. **Home:** what this is, the prototype banner, "no personal data".
2. **Ask:** pick or type a BRCA1 variant. "Random hidden variant" button for the demo.
3. **Plan:** agent trace (step by step), the recommended experiment, the "worth it?" result.
4. **Virtual Result:** predicted readout, interval, confidence, reason,
   **🔒 locked hash**, and the PREDICTED label.
5. **Reveal & Compare (demo mode):** reveal the hidden lab result → match /
   mismatch + triage.
6. **Accuracy:** benchmark metrics, confusion matrix, abstain rate, seal hash + link to the commit.
7. **Data & Licenses:** sources, attributions, limitations.
8. **Settings:** Gemini key (localStorage), language.

**Done when:** the whole demo flow works end to end locally.

---

## Phase 7b — New variants, a visible virtual experiment, real lab results, a better model

Added after Phase 7, at the owner's request. The main user of PreLab is a lab
or doctor with a variant **nobody has tested**. Phases 0–7 only accepted the
3,893 variants of the 2018 SGE study.

**A. Accept new variants (never tested in a lab).**
- Offline: `scripts/build_open.py` lists **every single-letter change (SNV)**
  in the BRCA1 coding sequence and in the intron edges (±30 bases, the same
  window as the SGE data), maps each one with the tested `transcript.py`, and
  joins AlphaMissense / ClinVar / gnomAD. Variants already in the SGE data are
  left out. Output: `server/data/variants_open.json` (`split: "open"`, no lab result).
- Not covered (said clearly in the app): insertions/deletions, UTRs, deep introns.
- **Region honesty:** the model learned only from the 13 exons the lab tested.
  Outside them the prediction is an **extrapolation**: it gets a caveat, the
  UI shows "outside the tested exons", and no benchmark accuracy is claimed there.
- **Sealed predictions must not change:** results for the 3,893 SGE variants
  stay byte-identical (a test checks this against `sealed_predictions.json`).

**B. Watch the virtual experiment, step by step.**
- `GET /api/run/:id`: the same deterministic prediction, explained as steps:
  input → region check → the real lab results of similar **training**
  variants (same AlphaMissense bin, or same variant type for the rules) →
  the model's probability curve → the predicted score range → result.
- Only training data is shown as "similar variants"; hidden test results never appear.
- UI: steps appear one by one (all at once with reduced motion), with the
  neighbours' lab scores drawn on the score scale and the model curve chart.

**C. Enter a real lab result.**
- For a variant with no lab result in PreLab: lock first, then enter the lab's
  score (SGE scale; the class comes from the MaveDB cut-offs) or the class only.
- Compared in the browser with the shared `compare()`; write-once; stored in
  `localStorage` only; labelled "entered by you, not checked by PreLab".
  Variant ID and numbers only: no free-text notes (no personal data).

**D. Improve the model with new lab results.**
- Browser: export the entered results as JSON (no personal data).
- Offline: `scripts/retrain.py --results <file>` fits a **new version**
  (`calib-v2`, …) with the same method on train + the new results, and writes
  a before/after report (cross-validation and the sealed test exons).
- Fairness guards: results in the 4 sealed test exons are refused for training
  (they would leak into the benchmark); results for variants that already have
  a 2018 lab result are refused.
- The live model is **not** replaced automatically: a person reads the report
  and decides. `calib-v1` and its seal stay as they are.

**Done when:** a new variant can be predicted, its virtual experiment watched,
locked, compared with an entered lab result, exported, and used by
`retrain.py` to produce a reported `calib-v2` (in tests, with a test fixture).

---

## Phase 8 — Deploy to Vercel (free Hobby)

- `vercel.json` with Services: `web/` static, `server/` Express under `/api`.
- `.vercelignore`: raw data, `scripts/`, caches (a lesson from my Reviewer project).
- No secrets on Vercel. Optional `NCBI_API_KEY` only.
- Check: function bundle size, cold start, every page works with no key
  (deterministic parts) and with a BYOK key (agents).
- Footer: "Non-commercial research prototype. Hosted on Vercel Hobby."

**Done when:** the public URL works on desktop and phone.

---

## Phase 9 — Polish for the presentation

- `README.md`: the idea in 5 lines, architecture, "Confirming it's free",
  "What this is not", data sources + licenses, how to rebuild offline data.
- `docs/DEMO_SCRIPT.md`: a 5-minute talk: problem (VUS) → plan → virtual
  result locked → reveal → compare → accuracy record → future (more genes,
  RNA simulator, Egyptian/Arab frequency data with partners).
- Screenshots in `docs/`.

---

## Future (not in this prototype)
- RNA splicing simulator (e.g. AlphaGenome, non-commercial terms, check before use).
- More genes with public MAVE data.
- Arab/Egyptian frequency data through university partnerships and data-use agreements.
- "Lab capabilities" profile so the Designer only suggests feasible assays.
- Link to Clinical Variant Report Reviewer: "Send this VUS to PreLab".

---

## Build Log
(Claude Code: add an entry after every phase: date, what was done,
decisions, real bugs hit and how they were fixed.)

### Phase 0 — 2026-12-10 — Repo, licenses, guardrails ✅ (awaiting OK)

**Done**
- `git init`. Folders `scripts/`, `server/`, `web/`, `docs/`, `data/`. A
  `.gitignore` keeps everything in `data/` out of git (raw downloads), plus
  node/python/env/vercel ignores. `.env*` is ignored: the app is BYOK and
  should never hold a key.
- `docs/LICENSES.md`: checked against each **primary** source (not mirrors):
  - Findlay SGE → **MaveDB `urn:mavedb:00000097-0-2`** (3,893 variants),
    license **CC0**. Read from the MaveDB API `license` field.
  - AlphaMissense → Zenodo 10813168 v3, **CC BY 4.0**.
  - ClinVar → NCBI policy: no restrictions placed by NCBI.
  - gnomAD → **CC0** for primary data. Read from the Terms of Use source in
    the gnomad-browser GitHub repo. SpliceAI annotations are CC BY-NC, so
    we take none.
  - GME Variome → download page is 404, no terms found → **treated as not
    allowed, not used**.
  - Liftover chain: UCSC is under an EULA (non-profit OK, include README),
    so we prefer the Ensembl chain (terms TODO(verify)). The chain file is
    never committed.
- `docs/SOURCES.md`: Tavtigian 2020 points (1/2/4/8) and tiers (≥10 / 6–9 /
  0–5 / −1 to −6 / ≤−7) **VERIFIED** in the PMC full text. AlphaMissense
  PP3/BP4 cut-offs (Bergquist 2025), SGE class cut-offs, PS3/BS3 strength,
  and BA1/BS1/PM2 (ENIGMA VCEP) are all **TODO(verify)**. Code must not use
  them until they are verified.
- Disclaimer text in EN + AR: `web/src/content/disclaimer.ts` (source of
  truth for the UI), mirrored in `docs/DISCLAIMER.md`.

**Decisions**
- Use MaveDB as the only SGE source. The UW SGE site (HTTP 500 at check
  time) claims UW copyright, so we avoid it.
- Raw files are never committed, even CC0 ones. Only small derived JSON for
  BRCA1 goes into `server/data/`.
- PubMed (Phase 6): titles, PMIDs and links only, no abstract text stored.

**Real issues hit**
- The MaveDB URN in common use (`-0-1`) returns 404 from the API. The
  current score set is `urn:mavedb:00000097-0-2`, found from the experiment
  record. Phase 1 should pin this URN and also check for a newer one.
- Several pages are JavaScript-rendered (gnomAD terms, MaveDB UI), so a
  plain fetch returned empty text. We read the gnomAD terms from the
  browser's GitHub source and MaveDB from its JSON API instead.
- `git status` refuses to run: "dubious ownership" on the E: drive (the
  file system does not record ownership). Not fixed automatically, because
  the fix changes global git config. See the note to the user.
- Python's `-I` (isolated) flag ignores `PYTHONIOENCODING`. The Windows
  cp1252 console crashed on "−". Scripts should call
  `sys.stdout.reconfigure(encoding="utf-8")`.

**Open for Phase 1**
- Check whether the MaveDB record gives GRCh38 coordinates (it might remove
  the need for liftover). Check whether it includes the published
  FUNC/INT/LOF class column.
- Verify the Ensembl chain-file terms before downloading.

**Follow-up (2026-12-10):** the user fixed git `safe.directory` themselves.
Phase 0 was approved.

### Phase 1 — 2026-12-10 — Offline data build ✅ (awaiting OK)

**Done** (`scripts/`, Python stdlib only, run `python scripts/build_data.py`;
full report in `docs/DATA_BUILD_REPORT.md`)
- **SGE:** MaveDB `urn:mavedb:00000097-0-2`, all 3,893 variants. The license is
  re-checked (must be CC0) on every build.
- **Mapping to GRCh38:** 3,893 of 3,893 mapped, 0 failures.
  - All 2,859 variants that MaveDB maps itself agree exactly with our position
    and protein change.
  - The other 1,034 (intronic) were mapped only by us, and each one's
    reference base was checked against GRCh38.
- **SGE classes:** the thresholds are read from the MaveDB record
  (investigator calibration, PMID 30209399), not typed in. Our counts match
  MaveDB's exactly: FUNC 2,821, INT 249, LOF 823.
- **AlphaMissense:** 12,463 BRCA1 rows. This is every possible BRCA1 missense
  SNV, checked against our transcript model, with no gaps or extras. It
  covers 2,077 of 2,077 SGE missense variants, and all protein changes agree.
- **ClinVar:** 15,382 BRCA1 records from `clinvar_20261208.vcf.gz`. Every SGE
  variant has a record, but only 1,909 have a germline classification. The
  rest are records with no classification at all.
- **gnomAD v4:** 6,492 SNVs, with `af`, `af_mid` and `faf95_max`. They overlap
  766 SGE variants.
- **GME:** not used, because no license was found.
- **Split by exon blocks:** train = 9 exons (2,696 variants), test = exons
  3, 15, 18, 21 (1,197 variants, 112 of them VUS in ClinVar). Test labels are
  only in `server/data/test_labels.json`.
- **Outputs:** `variants_public.json` (1.9 MB), `test_labels.json` (59 KB),
  `manifest.json` (SHA-256 of each output). Small enough to commit.
- **Tests:** 14 unit tests. The mapper is checked against MaveDB and gnomAD
  anchors. Blinding is checked: no test label in the public file, whole
  exons per side, manifest hashes match.

**Decisions**
- **No liftover.** MaveDB now gives `NM_007294.3` c. notation, so we wrote a
  small deterministic mapper (`scripts/transcript.py`) on the Ensembl MANE
  transcript (ENST00000357654 = NM_007294.4; same CDS). It is cross-checked
  against MaveDB. No UCSC chain file is used (that avoids its EULA).
- **Exon numbering:** MANE/Ensembl 1–23 everywhere, with `legacy_exon` kept
  too (BRCA1 has no legacy exon 4, so MANE exon 10 = legacy exon 11).
- **Split rule** (fixed before any label was used; it reads exon order only):
  test = every 3rd SGE exon starting at index 1. Test therefore has one RING
  exon (3) and three BRCT exons. Side effect: all 5′UTR and start-lost SGE
  variants are in train (exon 2), so test has none.
  - Honest note: I had already seen class-by-type counts over all 3,893
    variants while checking the mapper. The split rule does not use them.
- **ClinVar source changed to the weekly GRCh38 VCF** instead of
  `variant_summary.txt.gz`. Both are the same NCBI data; the summary file is
  kept as `fetch_clinvar.py --summary`. The VCF has no
  NumberSubmitters/LastEvaluated, so we store `n_submissions` (count of SCVs).
- **Review-status → stars is not applied** (TODO(verify)). Only the raw text
  is stored.
- **Circularity warning for later phases:** ClinVar classifications of BRCA1
  variants, especially the ENIGMA expert panel's, may already use this same
  SGE data as PS3/BS3 evidence. So:
  - The simulator must **never** use ClinVar as an input.
  - Benchmark truth = SGE labels only.
  - Phase 5 must not count the same SGE evidence twice.
- **Phase 5 lead found:** the MaveDB record has a published PS3/BS3
  calibration for this assay. The primary one is Fayer 2021, PMID 34793697:
  non-functional = PS3 Strong (OddsPath 52.4), functional = BS3 Strong
  (OddsPath 0.02). It is logged in SOURCES.md as TODO(verify).
- No local copy of ClinVar or AlphaMissense exists in the sibling projects. The
  Copilot and the Reviewer use live NCBI lookups (`clinvar-lookup.ts`,
  `ncbi.ts`), which is useful for Phase 6.

**Real bugs / issues hit**
- **Streaming the 643 MB AlphaMissense file broke part-way** (`EOFError`,
  connection dropped). The resumable download then ran at about 0.1 MB/s
  (around 1 hour). Fix: the file is **BGZF**, so `scripts/bgzf.py` reads only
  the BRCA1 region with HTTP Range requests:
  - binary search on byte offsets;
  - CRC32 checked for every block;
  - the result must cover every expected missense SNV.
  About 1 minute instead of an hour. `--full` keeps the MD5-verified full
  download as a cross-check.
- **ClinVar `variant_summary` ran at about 0.06 MB/s** (around 2 hours) and is
  sorted by ID, so a range read does not help. Fix: the GRCh38 VCF is BGZF and
  position-sorted, so the same range reader does it in about 3.5 minutes.
- **The AlphaMissense completeness check first failed:** 9 variants missing.
  These are exactly the 9 start-codon (Met1) SNVs, which AlphaMissense does
  not score. The check now expects missense only and documents this.
- **The MaveDB `/mapped-variants` endpoint has been removed.** We use
  `/variants/data?include_post_mapped_hgvs=true` instead (smaller, and
  complete). MaveDB's own mapping skips intronic variants: 1,034 unmapped.
- **gnomAD GraphQL v4:** the field `faf95` no longer exists on joint data; it
  is now `fafmax { faf95_max }`.
- **14 gnomAD `hgvsc` "mismatches"** are not errors. gnomAD names another
  BRCA1 isoform (constant 3,386-bp offset = the exon-11-skipping isoform).
  They are logged as notes, not issues.
- **The NCBI review-status page shows a CAPTCHA to scripts.** We did not
  try to get around it; it is left as TODO(verify).
- **Line endings:** `core.autocrlf=true` on this machine would turn files into
  CRLF on checkout. That changes the SHA-256 of `server/data/*.json` (and later
  the Phase 3 seal). Fix: `.gitattributes` with `* text=auto eol=lf`.
- **Python `-I`** cannot import sibling modules, so build scripts run as
  `python scripts/x.py`. Downloads never land in `scripts/`.

**Open for Phase 2**
- Calibrate AlphaMissense → SGE class on the **train** missense (1,515) only.
- The LOF rule's evidence (nonsense / canonical splice → LOF) should be
  measured on train and reported. Test results stay sealed until Phase 3.

### Phase 2 — 2026-12-11 — Virtual Experimenter (deterministic core) ✅ (awaiting OK)

**Done**
- `scripts/calibrate.py` (train split only) → `server/data/calibration.json`, `modelVersion` `calib-v1`.
  - **Missense model:** 3-class multinomial logistic regression,
    P(FUNC/INT/LOF | AlphaMissense score). Fitted by Newton-Raphson on 1,515
    train missense variants. Standard library only, deterministic.
  - **Score interval:** 10th–90th percentile of SGE scores among train
    missense variants in the same AlphaMissense-score decile (an "80% interval").
  - **Rules measured on train:**
    - nonsense → LOF right for 96 of 98 (confidence 0.980, interval −2.74 to −1.77);
    - canonical splice → LOF right for 91 of 101 (confidence 0.901).
  - **Honest check (leave-one-exon-out over the 9 train exons; test still sealed):**
    - accuracy **76.6%** (always-FUNC baseline = 67.3%);
    - recall FUNC 88.1%, LOF 73.4%, **INT 0%** (the model never predicts INT);
    - log loss 0.644;
    - the 80% interval contains the real score 77.7% of the time.
  - Writes "golden" input → output examples so the TypeScript code can prove
    it matches the Python.
- `server/` package (TypeScript, ES modules, `tsx`, same stack as the Copilot).
  Tests use Node's built-in runner, so no test library has to be downloaded
  on the slow link.
  - `src/sim/cellFunctionAssay.ts`:
    - missense → calibrated model;
    - nonsense and canonical splice → LOF rule with the train-measured
      confidence;
    - frameshift → LOF rule with `confidence: null` (no SGE data, so not
      measured);
    - everything else → ABSTAIN with "no validated simulator for this variant
      type in this prototype".
  - `src/sim/rnaSplicingAssay.ts` always abstains.
  - Every result has the plan's schema, plus `method`, `classProbabilities`
    and `caveats`. Always labelled `PREDICTED — not lab evidence`.
  - Evidence IDs: `vartype:<id>`, `am:<id>`, `calib:calib-v1`,
    `rule:<type>@calib-v1`. These are ready for the agents' evidence list.
- Tests: 22 TypeScript tests (`npm test` in `server/`), all passing, plus a
  clean `tsc` typecheck. They cover:
  - every branch;
  - the golden examples (match to 1e-12);
  - train-only fitting;
  - that `sge` and `clinvar` cannot affect a prediction;
  - determinism;
  - a run over all 3,893 public variants.

**Decisions**
- **The simulator's input type (`SimInput`) has no `sge` or `clinvar` field**,
  and `toSimInput()` copies fields one by one. So a prediction can never use
  the lab answer, or ClinVar (circularity risk, see Phase 1).
- **Predicted class = the most probable class.** With these data the model
  never picks INT. We report this openly instead of adding a hand-made INT
  threshold. A tuned threshold would be a new number with no published source.
- **Start-lost and stop-lost abstain.** The plan's rule list is nonsense,
  frameshift and canonical splice. All 9 SGE start-lost variants are LOF on
  train, but adding a rule for them was not in the plan. It could be added
  later if wanted.
- **Caveats** (shown as text, they never change the numbers):
  - a missense variant next to an exon-intron junction (AlphaMissense does
    not model splicing);
  - a nonsense variant in the last exon (possible NMD escape).
- **No published thresholds were needed in Phase 2.** Every number is fitted
  on train or measured on train, and is stored with its data hash in
  `calibration.json`.

**Real issues hit**
- `tsc` strict mode could not infer the type behind a `??=` cache. Fixed by
  giving it an explicit type.

**Open for Phase 3**
- Run the simulator on all 1,197 test variants, write
  `sealed_predictions.json` and `SEAL.md`, and **commit before** reading
  `test_labels.json`.

### Phase 3 — 2026-12-11 — Sealed benchmark + public accuracy record ✅ (awaiting OK)

**Order (all in git):**
1. `634c8c2` Phase 2 code and inputs.
2. `d062a8e` the seal and evaluation code. The metric list was fixed in
   `SEAL.md` before the reveal.
3. `1a18d9f` **SEAL**: `server/data/sealed_predictions.json` (1,197
   predictions, SHA-256 `8546801332ddeb9a3394a269ffc6a3f5d427640db42b5093c668ab10fd8fbbb2`)
   and `SEAL.md`.
4. Then `npm run evaluate` → `server/data/accuracy.json`, committed after the seal.

**Results** (full write-up: `docs/BENCHMARK_REPORT.md`)
- **Overall:** 644 of 1,197 predicted (abstain 46.2%). Accuracy **87.7%**.
  - LOF sensitivity 94.7%, precision 72.7%.
  - FUNC sensitivity 92.1%.
  - **INT never predicted** (35 INT variants).
- **Missense model:** 86.8%.
  - Always-FUNC baseline: 81.1%.
  - AlphaMissense's own classes: 78.0% on the variants it makes a call on.
  - 80% interval coverage 83.1%. Confidence holds up (90–100% confidence →
    97.2% correct).
- **Rules:** nonsense 40/40; canonical splice 37/42.
- **Missed:** 32 abstained variants are really LOF, 27 of them splice-region.
  This supports recommending an RNA assay near splice sites.
- **ClinVar VUS:** 112 in test, 95 predicted, accuracy 71.6% (15% of them
  are INT).

**Decisions**
- The seal script refuses to run with uncommitted simulator code or inputs.
  It never opens `test_labels.json`.
- The evaluation refuses to run unless the sealed file is committed,
  unchanged, and matches `SEAL.md` (it checks the file on disk and the
  committed copy).
- Canonical JSON (sorted keys, no spaces) + SHA-256 lives in
  `server/src/lib/canonical.ts`, with tests. Phase 4's browser lock must
  produce the same bytes.
- The report states the limits plainly:
  - the gain over always-FUNC is modest, because test exons are 81% FUNC vs
    67% in train;
  - INT is never predicted;
  - nearly half the variants are abstained on.

**Real issues hit**
- TypeScript flagged a duplicated `n` key in the VUS block (it would have been
  silently overwritten). Removed.
- Note: `variants_public.json` was rebuilt once in Phase 1 (`--join-only`), so
  its hash in `SEAL.md` (`bc21a829…`) is the current file. That is the same
  file `calibration.json` was fitted on (`fittedOn.fileSha256`).

### Phase 4 — 2026-12-11 — Lock & Compare engine ✅

**Done** (`server/src/shared/`, copied byte for byte to `web/src/shared/`)
- `lock.ts`: lock record `{v:1, lockedAt, prediction}` → canonical JSON →
  SHA-256 with Web Crypto, which works in both the browser and Node.
  - The hash covers the time, so the lock time cannot be changed later.
  - `LockStore` keeps locks and reveals in `localStorage`
    (`prelab.locks.v1`, `prelab.reveals.v1`).
  - Both are write-once: locking again returns the first lock, and a lock can
    be revealed only once.
  - A lock that was edited in storage is refused at reveal time. Unreadable
    storage is set aside under a `.corrupt.<time>` key, not deleted.
  - Only results labelled `PREDICTED — not lab evidence` can be locked.
- `compare.ts`: outcomes on the ordered scale FUNC < INT < LOF:
  - `match` = same class;
  - `partial` = one step apart;
  - `mismatch` = FUNC vs LOF;
  - `n/a` = the virtual experiment abstained.
  It also reports `scoreInInterval` when the lab score is known.
  - Partial and mismatch always list all three triage possibilities, in a
    fixed order (model / assay / something new), filled with facts:
    confidence, the method's benchmark accuracy, caveats, score vs. range.
  - No hidden thresholds rank them, so it shows possibilities, not
    conclusions.
- `record.ts`: the accuracy record shows the committed benchmark (from
  `accuracy.json`) and the visitor's local reveals **side by side, never
  added together**. `n/a` is not counted in accuracy.
- `canonical.ts` moved from `lib/` to `shared/`. Node's sync hash is in
  `lib/nodeHash.ts` (seal/evaluate). Result types moved to `shared/types.ts`;
  `sim/types.ts` re-exports them.
- `npm run sync-shared` copies `shared/` to `web/src/shared/`.
- Tests: 46 in total, all passing, plus a clean `tsc` typecheck. They cover:
  - **hash stability**: key order does not matter, and the Web Crypto hash
    equals the Node hash used by the seal;
  - tamper detection and write-once storage;
  - every compare outcome and invalid input;
  - the record against the real `accuracy.json`;
  - drift: `web/src/shared` must equal `server/src/shared`, and shared files
    may import only each other.
- Re-checked the Phase 3 seal after the refactor. `npm run evaluate` still
  verifies the seal, and its output differs only in `evaluatedAt` (that
  re-run was not committed).

**Decisions**
- **Shared code is copied, not imported across packages.** This keeps the
  two separate `package.json` files (no workspaces), and keeps the Vercel
  services independent. A test enforces that the copies match.
- **"Partial" = one step apart on FUNC–INT–LOF.** It is defined by class
  order only, with no score cut-offs.
- **The Comparator (Phase 6) will call the same `compare()`.** There is one
  implementation for the browser and the server.

**Real issues hit**
- None beyond the refactor. The seal path still uses the same bytes and the
  same hash.

### Phase 5 — 2026-12-11 — Evidence + "Is this experiment worth it?" ✅

**Done** (`server/src/shared/`, synced to `web/src/shared/`)
- **Published sources read in full text** (NCBI PMC; Europe PMC and the
  author's site did not respond). All numbers in `docs/SOURCES.md`
  §2/§4/§5 are now **VERIFIED**:
  - Bergquist 2025, Table 1: AlphaMissense PP3/BP4 intervals.
  - Brnich 2019, Table 3: the OddsPath → strength mapping.
  - Fayer 2021: BRCA1 SGE OddsPath 52.4 / 0.02 → PS3 / BS3 Strong. INT
    gets no code.
  - ENIGMA VCEP 2024 (Parsons et al.), Table 1: BA1 FAF ≥ 0.001; BS1 Strong
    ≥ 0.0001, Supporting ≥ 0.00002; PM2 Supporting only when absent.
  - The citation details (volume, pages, DOI, PMID) were checked against
    NCBI esummary.
- `acmg.ts`: Tavtigian 2020 points (1/2/4/8) and tiers.
- `evidence.ts`: evidence from existing data.
  - Frequency (BA1 / BS1 / BS1_Supporting / PM2).
  - AlphaMissense PP3/BP4 (missense only).
  - ClinVar shown as the authority, with an `expertReviewed` flag from
    ClinVar's own review-status text. It **never adds points**, because
    ENIGMA's ClinVar calls may already use the SGE data: no double counting.
  - A "not evaluated" list for each variant: PVS1 for null variants,
    splicing/SpliceAI, clinical data, PS1/PM5, BP1_Strong.
  - Caveats in plain words.
- `worthIt.ts`: the what-if gives current points and tier, plus the tier
  if the real assay is non-functional (+PS3), intermediate (no code) or
  functional (+BS3).
  - `worth_it` = at least one possible result changes the tier.
  - Strengths are a setting. Default PS3 Strong / BS3 Strong (Fayer
    2021); BS3 very strong is refused (Brnich has none).
  - **The virtual result never adds PS3/BS3.** It only gives
    `predictedChanceOfTierChange` (from its class probabilities), as a
    planning estimate.
  - `withRealResult()` is the only way to add PS3/BS3. It accepts only a
    `RealResult`, refuses a PREDICTED result, and refuses to count the same
    assay twice.
- **Tests:** 61 TS tests pass, plus 14 Python tests; `tsc` is clean. The
  new tests cover:
  - every tier edge;
  - BA1/BS1/PM2 on real gnomAD records;
  - every AlphaMissense bound and rounding gap;
  - tier changes (VUS → LP, LB → B);
  - "won't move" cases (BA1, weak strengths);
  - that lab results (`sge`) are never read;
  - the refusal of PREDICTED results;
  - running on all 3,893 variants.
- **On all 3,893 variants** with the default strengths:
  - tiers: 3,467 VUS, 414 Likely benign, 12 Benign (BA1);
  - `worth_it` is true for 3,881 and false for the 12 BA1 variants.
  - This is expected with Strong PS3/BS3 (±4), and fits Fayer 2021, where
    this assay resolved many BRCA1 VUS. With weaker strengths, many
    variants become "won't move".

**Decisions**
- **±3-point Bergquist intervals are used as ±2 (Moderate).** Tavtigian
  2020 has no 3-point level.
- **Rounding gaps go weaker.** A score between two rounded published
  bounds (24 variants) gets the weaker strength, never the stronger.
- **AlphaMissense instead of BayesDel**, as PLAN.md says. The ENIGMA VCEP
  itself uses BayesDel inside clinically important domains, and we show
  that as a caveat. BP1_Strong is not applied: we have no verified domain
  coordinates, so it is listed as "not evaluated".
- **Frequency is simplified:** gnomAD v4 joint `faf95_max`. A gnomAD
  filter flag or a missing FAF means no frequency code. PM2 means "not in
  gnomAD v4" (coverage is not checked).
- **ClinVar stars are not shown** (still TODO(verify)). The review-status
  text is shown as is.

**Real issues hit**
- The publisher blocks the PMC XML for the ENIGMA and Fayer papers. We read
  the normal PMC web page instead.
- One of my own test expectations was wrong (−6 + 4 = −2 is still Likely
  benign). The code was right, and the test was fixed.

### Phase 6 — 2026-12-11 — Agents (LangGraph.js + Gemini BYOK) ✅

**Done** (`server/src/agent/`, `server/src/app.ts`)
- **Graph** (`graph.ts`): a fixed LangGraph `StateGraph`:
  `intake → researcher → predictor → designer → virtualExperimenter → critic
  → writer`.
  - Intake can stop the run politely.
  - No agent loop, as approved on 2026-12-10.
  - The Comparator is not a node. It runs on reveal (human step).
- **Nodes** (`nodes.ts`). Code decides; the LLM only handles language.
  - **Intake:**
    - code resolves the variant (`resolve.ts`: genomic, `c.`, `p.`
      three- and one-letter names);
    - the LLM is called **only** for free text, and code still resolves
      what it returns;
    - it declines: empty, too long (> 300 characters), personal data
      (email, phone, date, patient words, VCF text), injection
      (English and Arabic), other genes, not in data, and ambiguous
      protein names (it lists the candidates).
  - **Researcher:** ClinVar, gnomAD and AlphaMissense from the pre-built
    JSON, plus an optional live PubMed search. PubMed uses E-utilities
    with a 6 s timeout and a global limit of 3 requests per second,
    redacts its titles, and the run continues if it fails.
  - **Predictor:** Phase 5 ACMG points.
  - **Designer:** code rules pick the experiment, from
    `server/data/experiments.json` (concepts only, no protocols). The LLM
    explains the choice in 1–2 sentences, and the checks apply.
  - **Virtual Experimenter:** the Phase 2 simulators, the sealed benchmark
    accuracy for the method, the what-if, and a PREDICTED planning chance.
  - **Critic:** about 8 code warnings, for example: abstained; no
    simulator for the first choice; training variant; expert ClinVar
    already exists; ClinVar disagrees with the prediction; not worth it;
    PVS1 not evaluated; the model never predicts INT. The LLM may only
    **add** up to 3 warnings, each one checked.
  - **Writer:** the LLM writes 4–8 sentences. If the check fails, it gets
    **one retry**, then a template in EN or AR (the template also passes
    the same checks).
- **Shared evidence list** (`evidenceList.ts`): every fact gets a short ref
  (E1, E2, …) and a long ID, which matches `SimResult.evidenceIds`.
- **Checks on every LLM text** (`checks.ts`). Each sentence:
  - cites at least one ref that exists;
  - uses only numbers that are in the evidence it cites (Arabic digits are
    normalized; names like `BRCA1` or `c.5096G>A` are skipped);
  - calls the virtual result PREDICTED whenever it cites a prediction;
  - contains no protocol words and no treatment advice.
- **BYOK** (`llm.ts`): model `gemini-flash-lite-latest` (same as the
  Copilot project).
  - The key comes only from the `X-Gemini-Api-Key` header.
  - It is sent to Google in the `x-goog-api-key` header, **not in the URL**
    (the Copilot used `?key=`).
  - It is never stored, logged or echoed (tested).
  - If Google refuses the key, later LLM steps are skipped.
  - With no key, everything still works using templates.
  - 3 LLM calls per question when a variant name is given; 4 with free text
    (up to 5 if the writer retries).
- **API** (`app.ts`, Express 5; `src/server.ts` runs it locally on port 4310):
  - routes: `/api/health`, `/api/variants`, `/api/variants/random-hidden`,
    `/api/variants/:id`, `/api/experiments`, `/api/accuracy`,
    `/api/simulate`, `/api/evidence`, `/api/plan`, `/api/plan/stream`
    (SSE trace), `/api/reveal`;
  - lab results never appear in any variant output;
  - per-client rate limits, and audit events in every response.
- **Reveal** returns a hidden lab result only for a locked prediction with
  a valid hash that **equals the server's own prediction** for that
  variant. A forged and re-hashed lock is refused with 409.
  - The response includes the comparison and the tier before and after
    the real PS3/BS3.
  - Only `data/hiddenLabels.ts` reads `test_labels.json`, and a test
    checks that no agent file reads it.
- **Tests:** 92 TS tests pass and `tsc` is clean. They use a fake LLM,
  with no network:
  - no key, and free text;
  - an invented number, retry, then the template;
  - a missing PREDICTED word, protocol words, an uncited critic warning,
    and a refused key;
  - every decline reason;
  - the resolver forms;
  - the API: no lab results in the outputs, a malformed key, key never
    echoed, rate limit, SSE, reveal, and a forged lock.

**Decisions**
- **No `@langchain/google-genai`.** A plain REST call with a JSON schema is
  smaller for Vercel and lets the key go in a header.
- **Free-text questions need a key.** Without one, Intake asks for a
  variant name.
- **PubMed is off by default** (request flag `pubmed: true`), so the
  normal run is deterministic and fast.
- **The what-if is computed only for the cell function assay.** The PS3/BS3
  strengths are verified for SGE only, not for RNA assays.

**Live check with a real Gemini key** (`npm run live-check`, run by the
user in their own shell on 2026-12-11)
- **The graph ran end to end.**
  - English, variant ID: 4 Gemini calls.
  - Arabic, free text: 3 calls.
  - About 1–5 s per LLM step.
- **Arabic:** the writer's report passed every check on the first try
  (8 sentences, all numbers in the cited evidence, PREDICTED labelled).
- **English:** the writer was refused twice, because a sentence cited a
  PREDICTED fact without the word PREDICTED. The template was used, as
  designed. One critic warning was dropped for the same reason.
- **Real issues found and fixed:**
  1. **The key format check was too strict.** Newer Google keys can contain
     a dot, so the check now allows `.` and trims spaces.
  2. **The retry message was too vague.** It now names the PREDICTED ref.
     The prompt also says that evidence lines starting with "PREDICTED"
     need the word.
  3. **The LLM wrote refs inside the text ("[E1, E12]").**
     `normalizeCited()` now moves them into `cites`.
  - Tests: 95 pass.
- **Second live run** (same day):
  - Inline refs: gone.
  - Arabic: the writer passed on the retry (`llm_retry`).
  - English: still refused twice. Cause: the PREDICTED fact (E13) also
    held the model's caveats, so a caution sentence about the model's
    limits had to cite it and then needed the word PREDICTED.
  - Fixes:
    4. Caveats are now their own evidence entry (`simcaveat:…`,
       kind `benchmark`).
    5. **Number check gap closed.** A number glued to a unit
       ("62.5percent") or to an Arabic prefix ("و89.4%") was skipped;
       it is now checked.
  - Tests: 96 pass.


### Phase 7 — 2026-12-11 — Web UI (React + Vite + Tailwind v4, EN/AR, RTL) ✅

**What was built** (`web/`, its own `package.json`, no workspaces):
- Stack like the sibling projects: React 19, react-router 7, Tailwind v4
  (`@tailwindcss/vite`), Vite 8, TypeScript. Vite proxies `/api` to the
  local server (port 4310).
- **Look:** the light "Editorial Scientific Rigor" style of the Genomic
  Evidence Copilot (paper canvas, ink, 1px hairlines, 0px corners, no
  shadows; Source Serif 4 / IBM Plex Sans / JetBrains Mono, plus IBM Plex
  Sans Arabic) and the ACMG tier colours of the Clinical Variant Report
  Reviewer. PreLab adds one rule of its own: **anything PREDICTED has a
  dashed ochre frame; real lab results have a solid frame.** No gradients,
  no emoji, no glow.
- **Pages (all 8):** Home, Ask, a case file per variant with three tabs
  (Plan → Virtual result → Reveal & compare), Accuracy, Data & licenses,
  Settings. The prototype banner and "PREDICTED is never lab evidence"
  are on every page.
- **Plan:** live SSE trace of the 7 steps; report sentences with E-ref
  chips that jump to the evidence list in the margin; recommended
  experiment (concept text only); "worth it?" table (today / if
  non-functional / intermediate / functional) and the PREDICTED planning
  estimate; current ACMG points; warnings; how the plan was made (trace +
  audit). If the report is in the other language, one click re-runs it.
- **Virtual result:** class, confidence, lab-score range, class
  probabilities, reason, caveats, and a score-scale chart (class bands from
  the MaveDB cut-offs, PREDICTED range dashed). Lock uses the shared
  `LockStore` in `localStorage` (Web Crypto SHA-256), shows the full hash
  and re-verifies it. **An abstention can be locked too**; its reveal shows
  "Not comparable" (honest "no prediction" stays in the record).
- **Reveal & compare:** `/api/reveal` with the lock → match / partial /
  mismatch / not comparable, the lab score on the same chart, triage
  reasons, and the tier before → after with the real PS3/BS3. The browser
  also writes its own write-once reveal record with the shared `compare()`.
  Training variants are marked "not a fair test".
- **Accuracy:** sealed benchmark (accuracy, predicted, abstained, confusion
  matrix, by type, baselines, missense calibration, ClinVar-VUS subset),
  seal hash + commit + times. The visitor's own reveals are shown next to
  it and never merged. (No public repo yet, so the commit is shown as text;
  set `REPO_URL` in `web/src/lib/config.ts` in Phase 8/9 to make it a link.)
- **Settings:** Gemini key (localStorage only, show/hide, save, clear),
  language, PS3/BS3 what-if strengths, PubMed toggle, download or delete
  this browser's locks and reveals (two-click confirm, no browser dialogs).
- **EN/AR:** every UI string in both languages; `dir="rtl"` for Arabic.
  Genomic names, hashes, evidence facts and number axes stay LTR.

**Server changes for the UI:**
- `GET /api/meta`: model version, SGE class cut-offs, public score range,
  seal, split. The cut-offs come from a new small file
  `server/data/sge_classes.json`, **exported by `scripts/map_sge.py` from
  the MaveDB record** (never typed by hand).
- Template grammar: "an intronic variant", "1 point". The no-prediction
  caution no longer says "nothing to lock" (abstentions can be locked).

**Chart colours** (class FUNC/INT/LOF) were checked with the dataviz
palette validator on the white surface: all checks pass. The Copilot's
green `#1f6f5c` failed the chroma check, so the chart uses `#0f7a5c`.

**Checks:**
- Server: 97 tests pass (new: `/api/meta`); `tsc` clean. Python tests pass.
- Web: `tsc` clean; `vite build` OK (428 kB JS, 132 kB gzip).
- **End to end in Chrome, both servers running locally, no key:**
  1. Home → "Try a hidden variant" → plan ran (7 steps, template report).
  2. `c.134A>T` (hidden): plan → PREDICTED non-functional 62.5% →
     locked → revealed: **Match** (lab −2.44, inside the range), VUS +3 →
     Likely pathogenic +7, and it appeared in "Your reveals".
  3. `c.5193+19A>T` (hidden, intronic): abstained → locked the abstention
     → revealed: **Not comparable**.
  4. Arabic: RTL layout, Arabic report after one click.
  5. Ask: a question with a date of birth was refused (personal data).
  - No console errors.
- **Bugs found and fixed while testing:** the plan did not start under
  React strict mode (dev only); tabs were not highlighted (the variant ID
  was URL-encoded in links but not in the route); long evidence IDs
  overflowed; the accuracy sub-line showed predicted/total instead of
  correct/predicted; numbers flipped in Arabic in two places.
- **Not checked:** phone width (the browser window could not be resized
  in this session). Gemini key in the browser (the key path is the same
  API that `npm run live-check` already tested).

**Run locally:** `cd server && npm run dev` (port 4310), then
`cd web && npm run dev` and open http://localhost:5173.

### Phase 7b — 2026-12-11 — New variants, watch the virtual run, real lab results, retraining ✅

**Why:** the owner's main user is a lab with a variant **nobody has tested**.
Phases 0–7 only accepted the 3,893 variants of the 2018 SGE study.

**A. Never-tested variants**
- `scripts/build_open.py` lists every SNV in the CDS and up to ±30 bases into
  each intron (same window as the SGE data), maps each with `transcript.py`,
  joins AlphaMissense / ClinVar / gnomAD, and drops the SGE variants.
  Result: **16,899 variants**, `server/data/variants_open.json` (3.2 MB,
  compact rows; the server expands them). 1,718 are ClinVar "Uncertain
  significance". SGE missense + open missense = 12,463 = every AlphaMissense
  BRCA1 missense SNV (checked in `test_open.py`).
- Outside the 13 tested exons, every prediction gets an **extrapolation**
  caveat, a header badge, a critic warning, and **no benchmark accuracy is
  quoted**. Inside them, no extra caveat.
- **The seal still holds:** a new test recomputes all 1,197 sealed
  predictions and checks they are byte-identical to `sealed_predictions.json`.
- Indels (`c.68_69delAG`) get a clear "SNVs only" answer instead of "not found".
- New routes: `/api/variants/random-open` (a random ClinVar VUS),
  `/api/variants/open-examples` (picked by fixed rules, not by hand).

**B. Watch the virtual experiment** (`server/src/sim/explain.ts`, `GET /api/run/:id`)
- Steps: variant → exon map → real lab results of similar **training**
  variants (dot plot) → model curve → predicted range → result.
- Tests prove the "similar variants" are exactly the calibration bin (same
  count) and their 10–90% range equals the predicted range; for rules, the
  counts equal the rule's training counts. Hidden test results never appear.
- UI: steps appear one by one (all at once with reduced motion), replay button.

**C. Enter a real lab result** (tab 03 for never-tested variants)
- Lock first; then a score on the SGE scale (class from the MaveDB cut-offs)
  or a class only. Compared in the browser with the shared `compare()`,
  write-once, localStorage only, labelled "entered by you, not checked".
  No free-text field.

**D. Improve the model**
- Accuracy page: list of entered results + "Download for retraining (JSON)".
- `scripts/retrain.py --results <file>` fits a new version (`calib-v2`, …) with
  the same method on train + new results, and writes
  `server/data/models/<v>.json` + `docs/retrain/<v>.md` (before/after on the
  sealed test exons and cross-validation). It refuses: test-exon results,
  variants with a 2018 result, class-only results, score/class conflicts,
  duplicates with different results, unknown IDs; drops unknown fields.
  It never touches `calibration.json`.
- Tests: the fitting code reproduces calib-v1 exactly from the same data, and
  the evaluator reproduces the Phase 3 benchmark (644 predicted, 87.73%).
  A made-up test fixture (in the test only) checks every refusal.
- No `calib-v2` exists yet: there are no real new lab results.

**Checks:** server 114 tests pass; Python 26 pass; web `tsc` + `vite build`
OK. In Chrome: c.4211T>C (exon 12, ClinVar VUS) → 6 steps shown → locked →
test score 0.12 entered → **Mismatch**, "entered by you". Arabic checked.

**Not checked:** phone width; Gemini key path on the new evidence (same code path).

### Phase 8 — 2026-12-11 — Deploy to Vercel (Hobby) ✅

**Live:** https://prelab-vus.vercel.app — Vercel project `prelab-vus`
(Hobby), connected to the GitHub repo `MOSTAFA17RASHEEDY/prelab-vus`, so
every push to `master` deploys production.

- **GitHub repo is private for now.** Making it public was blocked by the
  safety check, so the owner decides that. `REPO_URL` (web/src/lib/config.ts)
  stays empty until the repo is public; the seal commit hash is shown anyway.
- `vercel.json` (Services, Beta): `web` (Vite SPA, deep links → index.html)
  and `api` (Express, `src/app.ts`, `server/data/**` bundled), `/api/*` → api.
- `.vercelignore`: raw `/data`, `/scripts`, `/docs`, secrets, caches.
- **No environment variables** on Vercel: no Gemini key, no NCBI key.

**Checks (live URL):**
- All pages return 200 (deep links too); `/api/health`, `/api/meta`,
  `/api/run/:id`, `/api/accuracy`, open examples all 200 in 0.3–0.8 s.
- The full plan for c.4211T>C runs with no key (template report, 16
  evidence items, extrapolation warning first).
- `/.env`, `/scripts/…`, `/server/data/…` only return the app page (nothing
  leaked).
- **Phone width (390 px)**: no page scrolls sideways; wide tables scroll
  inside their own box. **Bug fixed:** in the score chart the two cut-off
  labels and the INT band label overlapped; now they are pushed apart and a
  too-narrow band keeps only its tint.
- Footer already says "Non-commercial research prototype. Hosted on Vercel Hobby."

**Not checked:** a Gemini key on the live site (same code path as local);
a real phone (checked with a 390 px frame in desktop Chrome).

### Phase 9 — 2026-12-11 — Polish for the presentation ✅

- `README.md`: the idea in 5 lines, the sealed numbers (with the weak points),
  architecture, "Confirming it's free", "What this is not", data + licenses,
  run locally, rebuild the offline data, improve the model with lab results.
  Every number was checked against `server/data/accuracy.json`.
- `docs/DEMO_SCRIPT.md`: a 5-minute talk with what to show and say: VUS →
  plan (c.4211T>C, never tested) → watch the virtual run → lock → enter a
  result, or reveal a hidden one (c.134A>T: Match) → accuracy record →
  future (more genes, RNA/splicing simulator, Egyptian/Arab frequency data
  with partners). Plus "if something goes wrong".
- `docs/screenshots/`: 8 screenshots of the **live** site (home, plan,
  virtual run ×2, reveal Match, accuracy, Arabic, phone width). The demo
  lock and reveal were removed from the browser afterwards.
- `scripts/README.md`: rows for `build_open.py` and `retrain.py`; one wrong
  file name fixed in a `build_open.py` comment.

- The owner made the GitHub repo **public**. `REPO_URL` is now set, so the
  seal commit on the Home and Accuracy pages links to GitHub (checked: the
  commit page returns 200).
