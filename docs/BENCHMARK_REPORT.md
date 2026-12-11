# Sealed benchmark results (Phase 3)

**Task:** predict the BRCA1 SGE lab result (FUNC / INT / LOF) for 1,197 hidden
test variants (exons 3, 15, 18, 21), using public data only.
**Model:** `calib-v1`.

**Order of events, all in git:**

| Commit | What it holds |
|---|---|
| `d062a8e` | The seal code and the evaluation code. The metrics were fixed here, before the reveal. |
| `1a18d9f` | The sealed predictions. SHA-256 `8546801332ddeb9a3394a269ffc6a3f5d427640db42b5093c668ab10fd8fbbb2` (see `SEAL.md`). |
| Next commit | `server/data/accuracy.json`, these results. |

Numbers come from `server/data/accuracy.json`. Truth = the SGE lab class, never ClinVar.

## Headline

| | Result |
|---|---|
| Variants predicted | 644 of 1,197 (abstain rate **46.2%**) |
| Accuracy on predicted variants | **87.7%** |
| LOF (non-functional) | sensitivity **94.7%**, precision 72.7% |
| FUNC (functional) | sensitivity 92.1%, precision 94.4% |
| INT (intermediate) | **never predicted** (35 true INT variants were called FUNC or LOF) |

Confusion matrix on predicted variants (rows = real result, columns = prediction):

| real ↓ / predicted → | FUNC | INT | LOF |
|---|---|---|---|
| FUNC | 421 | 0 | 36 |
| INT | 17 | 0 | 18 |
| LOF | 8 | 0 | 144 |

## By method

| Method | Variants | Accuracy | Notes |
|---|---|---|---|
| Missense model | 562 | **86.8%** | Always-FUNC baseline: 81.1%. AlphaMissense's own classes: 78.0% on the 499 variants it makes a call on (no call on 63). |
| Nonsense rule | 40 | **100%** | |
| Canonical splice rule | 42 | **88.1%** | 1 FUNC and 4 INT were wrongly called LOF |
| Abstained | 553 | — | intronic 267, synonymous 161, splice region 125 |

## Missense details

- **The 80% score range** contains the real score for 83.1% of variants (target 80%).
- **Confidence is honest or a little careful.** When the model says 90–100%,
  it is right 97.2% of the time. When it says 40–50%, it is right 50%.
- Brier score 0.204; log loss 0.401.

## What we miss

- **32 abstained variants are really LOF.** 27 of them are splice-region
  variants. This supports the Designer rule "near a splice site → recommend an
  RNA splicing assay". This prototype has no simulator for that.

## ClinVar VUS (the cases that matter most)

- 112 test variants are VUS in ClinVar; 95 are predicted.
- Accuracy on them is **71.6%**, lower than overall. 15% of these VUS are
  truly INT, which the model cannot predict.

## Honest limits

- **The gain over the simplest baseline is modest** (+5.7 points on missense).
  In these test exons 81% of missense variants are functional, more than in
  train (67%), so always guessing FUNC already does well.
- **INT is never predicted.**
- **Nearly half the test variants are abstained on.** The simulator only covers
  missense, nonsense and canonical-splice variants.
- One gene, one assay, four test exons. Do not generalize beyond that.
