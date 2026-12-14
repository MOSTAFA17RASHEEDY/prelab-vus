# Foresay — a virtual pre-lab for BRCA1 variants of uncertain significance

*Know the assay before you run it.* (Foresay was first called PreLab. The sealed record in `SEAL.md` keeps the old name on purpose: it must not change.)

**Live:** https://prelab-vus.vercel.app · research prototype, **not for clinical use**

1. A lab has a BRCA1 variant nobody has tested: a *variant of uncertain significance* (VUS).
2. Foresay picks the functional experiment that would help most and shows how the result would change the classification.
3. It runs a **virtual** version of that experiment, step by step, from real lab results of similar variants. The result is always labelled **PREDICTED**.
4. The prediction is **locked** with SHA-256 before any real result is seen.
5. When the real result arrives, code compares it with the lock. The results can then train a new model version.

| Watch the virtual experiment | Reveal and compare |
|---|---|
| ![Real lab results of similar variants, with the predicted range](docs/screenshots/03-virtual-run-similar-variants.jpg) | ![A locked prediction compared with the hidden lab result: Match](docs/screenshots/05-reveal-match.jpg) |

More screenshots (plan, model curve, accuracy, Arabic, phone): [`docs/screenshots/`](docs/screenshots).
A 5-minute talk: [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md).

## What the numbers say

The model was tested on 1,197 lab-tested variants it never saw, from 4 exons of the
Findlay 2018 saturation genome editing (SGE) study kept apart by exon. Its predictions were
sealed in git (`SEAL.md`, commit `1a18d9f`) before the answers were opened:

| | |
|---|---|
| Predicted | 644 of 1,197 (it says "no prediction" for the rest instead of guessing) |
| Correct when it predicted | **87.7%** |
| Missense only | 86.8% vs 81.1% for "always functional" (a small gain) |
| Known weakness | it never predicts "intermediate" |

Full report: [`docs/BENCHMARK_REPORT.md`](docs/BENCHMARK_REPORT.md). Outside the 13
tested exons the accuracy is **unknown**, and the app says so on every page.

## Architecture

```
 browser (web/)                                 Vercel function (server/)
┌──────────────────────────────┐   /api/*    ┌───────────────────────────────────────────┐
│ React 19 · Vite · Tailwind 4 │ ──────────▶ │ Express 5                                 │
│ EN / AR (RTL)                │             │                                           │
│                              │             │ sim/    virtual experiment (pure code)    │
│ lock + compare run HERE:     │             │ acmg/   evidence points, "worth it?"      │
│  SHA-256 in the browser,     │             │ agent/  LangGraph, fixed 7 steps:         │
│  localStorage only           │             │   intake → researcher → predictor →       │
│                              │             │   designer → virtualExperimenter →        │
│ Gemini key (optional, BYOK)  │  header,    │   critic → writer                         │
│  stays in localStorage ──────┼─ per call ─▶│ data/   small committed JSON (5.9 MB)     │
└──────────────────────────────┘             └───────────────────────────────────────────┘
                                                      ▲ built offline by scripts/ (Python)
```

- **All science is code.** Gemini (optional) only writes sentences. Code checks
  that every sentence cites real evidence IDs and that every number in it is in
  the evidence. If the check fails, the writer gets one retry, then a fixed template is used.
- **Shared code** (`server/src/shared/`: lock, compare, evidence) is copied into
  `web/src/shared/` by `npm run sync-shared`, and a test fails if the two copies differ.
- **The model (`calib-v1`)** is small and fully visible: a 3-class logistic
  regression from the AlphaMissense score to the SGE class, fitted on 1,515
  training missense variants, plus two rules (nonsense, canonical splice) with
  confidences counted from the training data. It lives in `server/data/calibration.json`.

`PLAN.md` holds the full build log: every phase, every check, and every bug found.

## Confirming it's free

- **Hosting:** Vercel Hobby (free). No database, no paid add-ons, no environment variables.
- **AI:** bring your own key. A visitor can paste a free Gemini key in Settings. It is
  stored only in their browser and sent with their own requests only. The server never
  stores a key, and the deployed project has no `GEMINI_API_KEY`.
- **Without a key** everything works. The report is then written from a template.
- **Data:** all public and free (see below). PubMed is called without a key, within NCBI's limits.

## What this is not

- Not a medical device, not a diagnostic test, not for clinical decisions.
- A **PREDICTED** result is never lab evidence. It is never counted as ACMG PS3/BS3.
- Not a lab protocol: the biology is explained at the level of ideas only.
- Only BRCA1, only single-letter changes (SNVs) in the coding sequence and ±30
  intron bases. No deletions or insertions yet.
- The evidence points are a simplified version of ACMG/ClinGen, for teaching only.
- No personal data: variant identifiers only. Lab results you enter stay in your browser.

## Data sources and licenses

| Data | Source | License |
|---|---|---|
| BRCA1 SGE function scores (Findlay et al. 2018) | MaveDB `urn:mavedb:00000097-0-2` | CC0 |
| AlphaMissense | Zenodo 10813168 | CC BY 4.0 |
| ClinVar | NCBI FTP `variant_summary` | NCBI: no restrictions |
| gnomAD v4.1 | gnomAD API | CC0 (no SpliceAI or other annotations taken) |
| BRCA1 transcript (MANE, ENST00000357654) | Ensembl REST | no restrictions |

Raw files are never committed. Only small derived JSON for BRCA1 is in `server/data/`.
Details and citations: [`docs/LICENSES.md`](docs/LICENSES.md),
[`docs/SOURCES.md`](docs/SOURCES.md). This tool includes data from the gnomAD v4.1 release.

## Run it locally

```
cd server && npm install && npm run dev     # API on http://localhost:4310
cd web    && npm install && npm run dev     # app on http://localhost:5173
```

Tests: `cd server && npm test` (114) · `cd scripts && python -m unittest discover -s .` (26).

## Rebuild the offline data

Python 3.10+, standard library only. From the repo root:

```
python scripts/build_data.py     # fetch + map + join → server/data/variants_public.json, test_labels.json
python scripts/calibrate.py      # fit calib-v1 on train exons only → server/data/calibration.json
python scripts/build_open.py     # the 16,899 never-tested variants → server/data/variants_open.json
```

AlphaMissense (643 MB) is read in ranges, so only the BRCA1 blocks are downloaded.
ClinVar (460 MB) is downloaded whole; the download can resume and is MD5-checked.
The scripts stop if the MaveDB or Zenodo license changes. Steps:
[`scripts/README.md`](scripts/README.md). Report: [`docs/DATA_BUILD_REPORT.md`](docs/DATA_BUILD_REPORT.md).

**Do not re-run `calibrate.py` or the seal** after the benchmark: the sealed predictions
must stay exactly as committed. A new model is a new version made by `retrain.py`.

## Improving the model with real lab results

1. Run the virtual experiment for a never-tested variant, then lock it.
2. When the real result arrives, enter it in the **Your lab result** tab.
3. On the Accuracy page, download `prelab-lab-results.json`.
4. Run `python scripts/retrain.py --results prelab-lab-results.json`.
   It writes `server/data/models/calib-v2.json` and a before/after report in `docs/retrain/`.
   It refuses unfair results (sealed test exons, variants that already have a 2018 result,
   score and class that disagree, duplicates). It never replaces the live model: a person decides.
