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

Source: Bergquist T, Stenton SL, et al. *Calibration of additional
computational tools expands ClinGen recommendation options for variant
classification with PP3/BP4 criteria.* Genet Med 27(6):101402 (2025).
doi:10.1016/j.gim.2025.101402. PMID 40084623. PMC12208618. Method follows
Pejaver V, et al. AJHG (2022).

Table 1, AlphaMissense row, read in the PMC full text on 2026-12-11:

| Interval (points) | AlphaMissense score | Used in code as | Status |
|---|---|---|---|
| BP4 Strong (−4) | not reached ("–") | — | **VERIFIED** 2026-12-11 |
| BP4 (−3) | ≤ 0.070 | BP4 Moderate (−2), see note | **VERIFIED** 2026-12-11 |
| BP4 Moderate (−2) | [0.071, 0.099] | score ≤ 0.099 → BP4 Moderate | **VERIFIED** 2026-12-11 |
| BP4 Supporting (−1) | [0.100, 0.169] | score ≤ 0.169 → BP4 Supporting | **VERIFIED** 2026-12-11 |
| Indeterminate (0) | [0.170, 0.791] | no code | **VERIFIED** 2026-12-11 |
| PP3 Supporting (+1) | [0.792, 0.905] | score ≥ 0.792 → PP3 Supporting | **VERIFIED** 2026-12-11 |
| PP3 Moderate (+2) | [0.906, 0.971] | score ≥ 0.906 → PP3 Moderate | **VERIFIED** 2026-12-11 |
| PP3 (+3) | [0.972, 0.989] | PP3 Moderate (+2), see note | **VERIFIED** 2026-12-11 |
| PP3 Strong (+4) | ≥ 0.990 | score ≥ 0.990 → PP3 Strong | **VERIFIED** 2026-12-11 |

Notes:
- **±3 intervals → ±2.** The paper reports 3-point intervals "for future
  editions" of the guidelines. Tavtigian 2020 (§1) has no 3-point level, so
  we use the next lower level that is in the current framework (Moderate).
- **Rounding gaps.** The bounds are given to 3 decimals, but AlphaMissense
  scores have up to 4 (e.g. 0.9898 lies between 0.989 and 0.990). A score
  between two published bounds gets the **weaker** strength. 24 of the
  2,077 BRCA1 missense scores fall in such a gap.
- The paper also confirms that the developer's own AlphaMissense cut-off
  (0.564) does not reach PP3 Supporting. So AlphaMissense's own classes are
  shown only as labels, never as ACMG evidence.
- **ENIGMA difference.** The BRCA1/BRCA2 VCEP (§5) uses BayesDel for
  PP3/BP4 (BRCA1 PP3 ≥ 0.28, BP4 ≤ 0.15), and only for missense inside
  clinically important domains. Outside those domains it uses BP1_Strong.
  We have no BayesDel scores and no verified domain map. So the prototype
  uses the general ClinGen AlphaMissense calibration and says so in the UI
  (`evidence.ts` caveat). BP1_Strong is listed as "not evaluated".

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

Sources:
- Brnich SE, et al. *Recommendations for application of the functional
  evidence PS3/BS3 criterion using the ACMG/AMP sequence variant
  interpretation framework.* Genome Med 12:3 (2019 Dec 31).
  doi:10.1186/s13073-019-0690-2. PMID 31892348. PMC6938631.
- Fayer S, et al. *Closing the gap: Systematic integration of multiplexed
  functional data resolves variants of uncertain significance in BRCA1, TP53,
  and PTEN.* AJHG 108(12):2248–2258 (2021). doi:10.1016/j.ajhg.2021.11.001.
  PMID 34793697. PMC8715144.

| Item | Value | Status |
|---|---|---|
| OddsPath → strength (Brnich Table 3) | < 0.053 BS3; < 0.23 BS3_moderate; < 0.48 BS3_supporting; 0.48–2.1 indeterminate; > 2.1 PS3_supporting; > 4.3 PS3_moderate; > 18.7 PS3; > 350 PS3_very_strong. No very strong benign level. | **VERIFIED** 2026-12-11, PMC full text (JATS XML) |
| BRCA1 SGE (Findlay 2018) OddsPath | Abnormal: 52.4. Normal: 0.02. Based on 209 P/LP and 163 B/LB ClinVar controls; 198/209 and 159/163 assigned correctly. | **VERIFIED** 2026-12-11, Fayer 2021 Results |
| Default strength (setting) | **PS3 Strong (+4)** for non-functional; **BS3 Strong (−4)** for functional. "These OddsPath values correspond to strong evidence … Thus, we applied PS3 and BS3 evidence codes to BRCA1 variants with functionally abnormal and normal scores." | **VERIFIED** 2026-12-11 |
| Intermediate (INT) | No PS3/BS3: Fayer applies the codes to abnormal and normal results only | **VERIFIED** 2026-12-11 |
| Settings allowed | PS3: supporting / moderate / strong / very_strong. BS3: supporting / moderate / strong (Brnich has no very strong benign). | From Brnich Table 3 |

The ENIGMA VCEP paper (§5) assigns functional assay weights in its
Specifications (Figure 1C, Table 9 in the ClinGen CSpec registry), not in the
paper text. We did not read the CSpec table. The default therefore follows
Fayer 2021, and the strength is a user setting.

## 5. Population frequency (BA1 / BS1 / PM2) for BRCA1 (Phase 5)

Source: Parsons MT, de la Hoya M, et al. *Evidence-based recommendations for
gene-specific ACMG/AMP variant classification from the ClinGen ENIGMA BRCA1
and BRCA2 Variant Curation Expert Panel.* AJHG 111(9):2044–2058 (2024).
doi:10.1016/j.ajhg.2024.07.013. PMID 39142283. PMC11393667. Table 1 was read
in the PMC web page on 2026-12-11 (the publisher blocks the XML).

| Item | Value | Status |
|---|---|---|
| BA1 | stand-alone; "applied for filtering allele frequency ≥0.001" | **VERIFIED** 2026-12-11 |
| BS1 | "applied at strong for filtering allele frequency ≥0.0001, and supporting for filtering allele frequency ≥0.00002 and < 0.0001" | **VERIFIED** 2026-12-11 |
| PM2 | Supporting weight; "only applied for a variant when it is absent from relevant population dataset" | **VERIFIED** 2026-12-11 |
| Which frequency | ENIGMA: filtering allele frequency, with exome/genome and read-depth rules (Appendix G; the curators used gnomAD v2.1 exomes and v3.1). **Our simplification:** gnomAD v4 joint `fafmax.faf95_max`. No frequency code if gnomAD flags the variant (filters) or gives no FAF. PM2 when the variant is not in gnomAD v4 (coverage is not checked). | Simplification, labelled in the UI |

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
- 2026-12-11 (Phase 5): Bergquist 2025 Table 1 (AlphaMissense), Brnich 2019
  Table 3, Fayer 2021 BRCA1 OddsPath, and ENIGMA VCEP 2024 BA1/BS1/PM2 read in
  the PMC full text and VERIFIED. ClinVar stars (§7) stay TODO(verify) and are
  not used: the app shows the review-status text only.
