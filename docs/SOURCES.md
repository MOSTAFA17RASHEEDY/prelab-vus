# Sources for every published number

Rule (PLAN.md §0.4): any threshold or constant in code must appear here with
its citation, and the same citation goes in a code comment at the place it is
used. Status values:

- **VERIFIED**: read in the primary source (paper full text, or the dataset
  host's own page), with the date checked.
- **TODO(verify)**: not yet confirmed in a primary source. **Code must not use
  it** until it is verified. Code that needs it must stop with a clear error.

---

## 1. ACMG/AMP points-based framework (Phase 5)

Source: Tavtigian SV, Harrison SM, Boucher KM, Biesecker LG. *Fitting a
naturally scaled point system to the ACMG/AMP variant classification
guidelines.* Hum Mutat 41(10):1734–1737 (2020). doi:10.1002/humu.24088.
PMC8011844.

| Item | Value | Status |
|---|---|---|
| Points per evidence strength | Supporting = 1, Moderate = 2, Strong = 4, Very Strong = 8 (pathogenic positive, benign negative) | **VERIFIED** 2026-12-10: Eq. 2 in PMC8011844, O_P = O_PSu^(1·N_PSu + 2·N_PM + 4·N_PSt + 8·N_PVSt − [1·N_BSu + 4·N_BSt]) |
| Pathogenic | ≥ 10 points | **VERIFIED** 2026-12-10, Table 3 |
| Likely Pathogenic | 6 to 9 | **VERIFIED** 2026-12-10, Table 3 |
| Uncertain (VUS) | 0 to 5 | **VERIFIED** 2026-12-10, Table 3 |
| Likely Benign | −1 to −6 | **VERIFIED** 2026-12-10, Table 3 |
| Benign | ≤ −7 | **VERIFIED** 2026-12-10, Table 3 |
| Prior probability of pathogenicity behind the scale | 0.10 | **VERIFIED** 2026-12-10 (Table 3 footnote) |

Note: the original ACMG/AMP rules define no benign "Moderate" or "Very Strong"
criteria. The paper notes that the point system can support them. We use benign
Moderate = −2 **only** where a calibrated source assigns it (e.g. BP4_Moderate
from §2).

## 2. AlphaMissense → PP3/BP4 (ClinGen-calibrated) (Phase 5)

Source: Bergquist T, et al. (ClinGen SVI). *Calibration of additional
computational tools expands ClinGen recommendation options for variant
classification with ACMG/AMP.* Genet Med 27:101402 (2025).
doi:10.1016/j.gim.2025.101402. Method follows Pejaver V, et al. AJHG
109:2163–2177 (2022).

| Item | Value | Status |
|---|---|---|
| Maximum strength reached (abstract) | Pathogenic up to **Strong**; benign up to **Moderate** | VERIFIED from search-indexed abstract text only. Re-check in the full text. |
| PP3_Supporting / Moderate / Strong score cut-offs | — | **TODO(verify)**: read Table 1 of the full text. **Do not guess.** |
| BP4_Supporting / Moderate cut-offs | — | **TODO(verify)** |
| Score range with no PP3/BP4 (indeterminate) | between the BP4_Supporting and PP3_Supporting cut-offs | **TODO(verify)** |

Note: AlphaMissense's *own* classes (likely benign / ambiguous / likely
pathogenic, from Cheng et al. 2023) are **not** ACMG evidence. We show them
only as labels. PP3/BP4 comes only from the calibrated thresholds above.

## 3. BRCA1 SGE (Findlay 2018) function classes (Phases 1–3)

Source: Findlay GM, et al. Nature 562:217–222 (2018).
doi:10.1038/s41586-018-0461-z. Data: MaveDB urn:mavedb:00000097-0-2.
The thresholds are read **at build time from the MaveDB record** (calibration
"Investigator-provided functional classes", `thresholdSources` = PubMed
30209399). They are never typed into code (`scripts/map_sge.py`).

| Item | Value | Status |
|---|---|---|
| Number of SNVs scored | 3,893 | **VERIFIED** 2026-12-10: MaveDB `numVariants` = 3893 |
| Score scale | baseline 0 = median synonymous ("median synonymous value of the 95% of variants around the mean, normalized to 0"). More negative = loss of function. | **VERIFIED** 2026-12-10, MaveDB `baselineScoreDescription` |
| FUNC (functional) | score ≥ −0.748 (lower bound inclusive) | **VERIFIED** 2026-12-10, MaveDB investigator calibration; 2,821 variants |
| INT (intermediate) | −1.328 < score < −0.748 | **VERIFIED** 2026-12-10, as above; 249 variants |
| LOF (non-functional) | score ≤ −1.328 (upper bound inclusive) | **VERIFIED** 2026-12-10, as above; 823 variants |

Check: applying these ranges to the 3,893 scores reproduces MaveDB's own
counts exactly (2,821 / 249 / 823). See docs/DATA_BUILD_REPORT.md.

## 4. Functional evidence (PS3/BS3) strength for the what-if calculator (Phase 5)

Sources to read: Brnich SE, et al. *Recommendations for application of the
functional evidence PS3/BS3 criterion using the ACMG/AMP sequence variant
interpretation framework.* Genome Med 12:3 (2020). doi:10.1186/s13073-019-0690-2.
Plus the ClinGen ENIGMA BRCA1/BRCA2 VCEP specification (CSpec), which sets
how strong evidence from the Findlay SGE assay counts for BRCA1.

| Item | Value | Status |
|---|---|---|
| OddsPath → strength mapping | — | **TODO(verify)** (Brnich 2020, Table 2) |
| Default PS3 / BS3 strength for BRCA1 SGE results | Candidate: **PS3 Strong** for SGE non-functional (OddsPath 52.4), **BS3 Strong** for functional (OddsPath 0.02), INT = no evidence. Found 2026-12-10 in the MaveDB record as the *primary* calibration "Fayer calibration", `thresholdSources` = PubMed 34793697 (Fayer S, et al. *Closing the gap: systematic integration of multiplexed functional data resolves variants of uncertain significance in BRCA1, TP53, and PTEN.* AJHG 2021), method = Brnich 2020. The same record also has IGVF calibrations (PS3/BS3 Strong) and research-only ExCALIBR calibrations. | **TODO(verify)**: confirm in the Fayer 2021 full text and against the ENIGMA VCEP CSpec before Phase 5 uses it |

## 5. Population frequency (BA1 / BS1 / PM2) for BRCA1 (Phase 5)

Source to read: ClinGen ENIGMA BRCA1/BRCA2 VCEP specification (CSpec registry).

| Item | Value | Status |
|---|---|---|
| BA1 allele-frequency cut-off | — | **TODO(verify)** |
| BS1 allele-frequency cut-off | — | **TODO(verify)** |
| PM2 (Supporting) rule | — | **TODO(verify)** |
| Which AF to use (e.g. filtering AF / popmax / grpmax, and the minimum allele number) | — | **TODO(verify)** |

## 6. Variant consequence definitions (Phase 1) and rule-based LOF (Phase 2)

Used in `scripts/transcript.py`.

| Item | Value | Status |
|---|---|---|
| Canonical splice site | intron positions +1/+2 (splice_donor_variant) and −1/−2 (splice_acceptor_variant). SO splice_site_variant: "changes the first two or last two bases of an intron" | **VERIFIED** 2026-12-10 (SO term text via ZFIN/Virtual Fly Brain SO mirrors) |
| Splice region | SO:0001630 splice_region_variant: "within 1-3 bases of the exon or 3-8 bases of the intron" | **VERIFIED** 2026-12-10 (same SO mirrors) |
| Genetic code | NCBI translation table 1 (standard) | Standard. Self-check: the CDS translates to 1,863 aa with Met start and one terminal stop |
| Nonsense / frameshift → predicted non-functional in SGE | Findlay 2018 reports nonsense SNVs are almost all non-functional (search-indexed: median nonsense score −2.12) | **TODO(verify)**. We will also measure this on the **train** split, and report it. |

Caveat to show in the UI: nonsense variants in the last exon or near the
3′ end may escape NMD. The rule says so and does not claim certainty.

## 7. ClinVar review status → stars (display only, Phase 5/7)

| Item | Value | Status |
|---|---|---|
| 4 stars = "practice guideline"; 3 stars = "reviewed by expert panel" | ClinVar review guidelines | Search-indexed text only |
| 2 stars = "criteria provided, multiple submitters, no conflicts"; 1 star = "criteria provided, single submitter" / "conflicting classifications"; 0 = others | — | **TODO(verify)**: the NCBI page (clinvar/docs/review_status) shows a CAPTCHA to scripts. Read it by hand. Phase 1 stores only the raw review-status text. |

---

## Change log for this file
- 2026-12-10: Created. Tavtigian 2020 points and tiers VERIFIED. All other
  numbers marked TODO(verify).
- 2026-12-10 (Phase 1): SGE class thresholds VERIFIED from the MaveDB record and
  read at build time. SO splice definitions VERIFIED. Fayer 2021 PS3/BS3
  calibration found (TODO(verify)). ClinVar stars section added (TODO(verify)).
