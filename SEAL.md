# SEAL — PreLab sealed benchmark

The virtual experiment's predictions for every hidden test variant were made
and sealed **before** the real lab results were read.

| | |
|---|---|
| File | `server/data/sealed_predictions.json` |
| SHA-256 | `8546801332ddeb9a3394a269ffc6a3f5d427640db42b5093c668ab10fd8fbbb2` |
| Sealed at (UTC) | 2026-12-11T11:56:52.711Z |
| Model | `calib-v1` |
| Simulator code commit | `d062a8ef9bce7be131d12cf41fc36bca6d1680f0` |
| variants_public.json SHA-256 | `bc21a829c69709b99501fae98eb28d3570d7435948daceb6e396d634c6d121c3` |
| calibration.json SHA-256 | `f2b55bfe9f1673718fc93423fc8214f2624a8c533118e0b07c3f7cea37ab6e42` |
| Test variants | 1197 (exons 3, 15, 18, 21) |
| Predicted classes | ABSTAIN 553, FUNC 446, LOF 198 |

## How to check it

1. `git log --follow -- server/data/sealed_predictions.json`: the seal commit comes **before** the
   commit that adds `server/data/accuracy.json`.
2. `sha256sum server/data/sealed_predictions.json` must print the hash above.
3. The file is canonical JSON (sorted keys, no spaces), so rebuilding it from
   the same inputs and code gives the same bytes, except `createdAt`.

## Evaluation plan (fixed now, before the reveal)

Computed by `server/src/bench/evaluate.ts`, committed together with this seal:

- **Overall:** accuracy on predicted variants, and the abstain rate.
- **Per class (FUNC / INT / LOF):** sensitivity, specificity, precision, and
  the 3×3 confusion matrix.
- **Per variant type and per method** (model / rule).
- **Missense:** how often the 80% score interval contains the real score;
  Brier score; log loss; confidence vs. accuracy in bins.
- **Baselines on the same variants:**
  - always FUNC;
  - AlphaMissense's own classes (likely_benign → FUNC, likely_pathogenic → LOF,
    ambiguous → no call).
- **Missed signal:** abstained variants whose real result is LOF.
- **Test variants that are VUS in ClinVar** (the cases that matter most): how
  many, and the same metrics on them.

Results are reported as they come, even if they are weak.
