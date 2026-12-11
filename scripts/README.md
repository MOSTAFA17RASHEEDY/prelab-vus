# Offline data build (Phase 1)

Python 3.10+ standard library only, so there is nothing to install. Run from the repo root:

```
python scripts/build_data.py
```

| Step | Script | Output |
|---|---|---|
| 1 | `fetch_sge.py` | MaveDB `urn:mavedb:00000097-0-2` scores + MaveDB's GRCh38 mapping → `data/raw/mavedb/` (stops if license ≠ CC0 or the score set is replaced) |
| 2 | `fetch_reference.py` | Ensembl MANE transcript ENST00000357654 + GRCh38 sequence → `data/raw/ensembl/` |
| 3 | `map_sge.py` (+ `transcript.py`) | c. → GRCh38, consequence, SGE class (thresholds read from the MaveDB record) → `data/interim/sge_grch38.json` |
| 4 | `fetch_alphamissense.py` | Zenodo 10813168 hg38 file (643 MB, resumable, MD5-checked) → BRCA1 rows |
| 5 | `fetch_clinvar.py` | NCBI `variant_summary.txt.gz` (460 MB, resumable, MD5-checked) → BRCA1 GRCh38 rows |
| 6 | `fetch_gnomad.py` | one gnomAD v4 GraphQL gene query → AF, AF(mid), FAF95 |
| 7 | `join_split.py` | `server/data/variants_public.json`, `test_labels.json`, `manifest.json` |
| Phase 2 | `calibrate.py` | `server/data/calibration.json`: the AlphaMissense → SGE class model + rule confidences, fitted on **train only** (run after the build) |
| Phase 7b | `build_open.py` | `server/data/variants_open.json`: every never-tested SNV in the CDS ± 30 intron bases (16,899), with AlphaMissense / ClinVar / gnomAD and **no lab result**. Reuses the raw files from steps 2–6. Tests: `test_open.py` |
| Phase 7b | `retrain.py --results <file>` | A new model version from lab results exported on the Accuracy page → `server/data/models/<v>.json` + `docs/retrain/<v>.md`. Never changes `calibration.json`. Tests: `test_retrain.py` |

`data/` is gitignored. Only `server/data/*.json` is committed. Licenses: `docs/LICENSES.md`.
The last report is in `docs/DATA_BUILD_REPORT.md`.
