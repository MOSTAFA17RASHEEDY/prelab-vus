# Data licenses

Checked on **2026-12-10** against the primary source of each dataset (not
mirrors). The rule from PLAN.md §0.5: if redistribution is not clearly allowed,
the raw file is **not committed**. It is downloaded at build time into `data/`
(gitignored), and only small derived numbers go into `server/data/`.

**Policy for this repo:** raw files are never committed, whatever their license.
They are large, and keeping them out of git means every dataset follows the same
rule. The "Commit derived JSON?" column says whether *derived values* (per-variant
scores and frequencies for BRCA1 only) may go into `server/data/` and be served by
the app.

| # | Dataset | Exact source used | License | Redistribution allowed? | Commit derived JSON? | Attribution we show |
|---|---|---|---|---|---|---|
| 1 | **BRCA1 SGE function scores** (Findlay et al. 2018) | MaveDB score set `urn:mavedb:00000097-0-2` "BRCA1 SGE Normalized Scores", 3,893 variants. API: `https://api.mavedb.org/api/v1/score-sets/urn:mavedb:00000097-0-2` | **CC0 1.0** (the record's `license` field: "CC0 (Public domain)") | Yes | Yes | Findlay GM, et al. *Accurate classification of BRCA1 variants with saturation genome editing.* Nature 562, 217–222 (2018). doi:10.1038/s41586-018-0461-z. Data via MaveDB urn:mavedb:00000097-0-2. |
| 2 | **AlphaMissense** predictions | Zenodo record 10813168 (v3), file `AlphaMissense_hg38.tsv.gz` (643 MB, streamed; only BRCA1 rows kept) | **CC BY 4.0** (Zenodo license field; "All materials are licensed under the Creative Commons Attribution 4.0 International License") | Yes, with attribution | Yes (BRCA1 rows only) | Cheng J, et al. *Accurate proteome-wide missense variant effect prediction with AlphaMissense.* Science 381, eadg7492 (2023). Predictions © DeepMind Technologies Limited 2023, CC BY 4.0, doi:10.5281/zenodo.10813168. Not validated for clinical use. |
| 3 | **ClinVar** | NCBI FTP `https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited/variant_summary.txt.gz` (BRCA1, GRCh38 rows kept) | NCBI molecular data usage policy: "NCBI itself places no restrictions on the use or distribution of the data contained therein." Submitters may hold their own rights; NCBI does not grant blanket permission for those. | Yes (NCBI places no restrictions) | Yes (significance, review status, condition IDs only) | Landrum MJ, et al. ClinVar. Nucleic Acids Res. Data from NCBI ClinVar, release date recorded in `server/data/manifest.json`. Show NCBI's disclaimer as its policy asks. |
| 4 | **gnomAD** (v4.1, GRCh38) | gnomAD GraphQL API `https://gnomad.broadinstitute.org/api`, one gene query for BRCA1 | **CC0 1.0** for primary exome/genome data (gnomAD Terms of Use). Attribution requested, not required. **Exception:** some annotations have other licenses, e.g. SpliceAI is CC BY-NC 4.0. **We do not take SpliceAI or any other annotation from gnomAD.** | Yes | Yes (AF, AF_mid, AC/AN only) | "This tool includes data from the gnomAD v4.1 release." Chen S, et al. Nature 625, 92–100 (2024), doi:10.1038/s41586-023-06045-0. Link to gnomad.broadinstitute.org. Do not use "gnomAD" in the tool's name or the gnomAD logo. Users must not try to re-identify participants. |
| 5 | **GME Variome** (optional) | Former download page `http://igm.ucsd.edu/gme/download.shtml`: **returns 404 (checked 2026-12-10)** | **Unknown.** No terms page could be found. | **Unknown → treat as NO** | **No.** Not used until written terms are found. | Scott EM, et al. Nat Genet 48, 1071–1076 (2016). Only if it is ever used. |
| 6 | **Ensembl REST** (BRCA1 MANE transcript ENST00000357654 + GRCh38 reference sequence; used to map SGE variants) | `rest.ensembl.org` `/lookup/id` and `/sequence/region` | Ensembl disclaimer (https://ensembl.org/info/about/legal/disclaimer.html): "Ensembl imposes no restrictions on access to, or use of, the data provided". Some third-party data may carry its own terms. GRCh38 sequence and MANE annotation have no such terms. | Yes | Not committed. We commit only derived coordinates and consequences. | Martin FJ, et al. Ensembl 2023. Nucleic Acids Res 51:D933 (2023). |
| 7 | ~~hg19→hg38 liftover chain~~ **not needed** | — | — | — | — | MaveDB gives NM_007294.3 c. notation and GRCh38 mapping (see the Phase 1 build log). UCSC chain files (EULA) are not downloaded. |

## Notes and decisions

- **Findlay coordinates (resolved in Phase 1).** MaveDB stores the SGE variants
  as NM_007294.3 c. notation. It maps exonic and 5'UTR variants to GRCh38 itself,
  but not intronic ones. We map all variants with our own transcript model and
  require exact agreement with MaveDB wherever MaveDB has a mapping. No liftover,
  so no UCSC chain file.
- **The University of Washington SGE site** (`sge.gs.washington.edu/BRCA1/`)
  returned HTTP 500 on 2026-12-10. Search snippets say it claims "copyright of
  the University of Washington". **We do not download from that site.** We use
  only the CC0 MaveDB copy.
- **AlphaMissense license history.** Some mirrors (e.g. a Hugging Face mirror)
  still say CC BY-NC-SA. The **authoritative Zenodo record says CC BY 4.0**,
  and we follow Zenodo. Use only the Zenodo file, never a mirror.
- **NCBI E-utilities (live PubMed, Phase 6).** PubMed abstracts may be under
  publisher copyright. We show only titles, PMIDs and links; we never store or
  redistribute abstract text. We follow NCBI's rules for scripted calls (≤3
  requests/s without a key, and show NCBI's disclaimer/copyright notice).
- **Gemini (BYOK).** This is not a dataset. The visitor's own key and Google's
  terms apply to their requests. The server never stores keys.

## Re-check before each data rebuild

Licenses change (AlphaMissense changed once). `scripts/fetch_sge.py` and
`scripts/fetch_alphamissense.py` re-read the MaveDB and Zenodo license fields on
every build, and **stop** if either changed. Re-check ClinVar and gnomAD by hand
before a rebuild, and update the date at the top.
