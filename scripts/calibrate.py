"""Phase 2: fit the cell-function-assay calibration on the TRAIN split only.

    python scripts/calibrate.py   ->  server/data/calibration.json

Reads server/data/variants_public.json. That file holds SGE labels for train
variants only, so this script cannot see test labels even by mistake. It also
refuses to run if test_labels.json is opened (it never is).

Missense model ("calib-v1"):
  * 3-class multinomial logistic regression, P(class | AlphaMissense score),
    classes FUNC / INT / LOF, FUNC as the reference class (its logit is 0).
    Fitted by Newton-Raphson (deterministic; no random seed, no library).
  * predicted class = the most probable class; confidence = its probability.
  * predicted score interval = the 10th-90th percentile of the SGE score among
    train missense variants in the same AlphaMissense-score decile bin
    ("80% interval").
  * honest estimate: leave-one-exon-out cross-validation over the 9 train
    exons (accuracy, per-class recall, log loss, interval coverage).

Rule-based branches (nonsense, canonical splice): predicted LOF. Their
confidence is the LOF fraction measured on TRAIN variants of that type. The
interval is the 10th-90th percentile of those variants' SGE scores.

Golden examples (inputs -> outputs) are written so the TypeScript simulator can
prove it reproduces this model exactly (server/src/sim tests).
"""
from __future__ import annotations

import math
from collections import Counter, defaultdict
from statistics import quantiles

from common import OUT, log, now_iso, read_json, sha256_file, utf8_stdout, write_json

MODEL_VERSION = "calib-v1"
CLASSES = ["FUNC", "INT", "LOF"]
N_BINS = 10
INTERVAL_Q = (0.10, 0.90)
RULE_TYPES = ["nonsense", "canonical_splice"]
GOLDEN_SCORES = [0.0, 0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95, 1.0]


# ---------------------------------------------------------------- math helpers
def softmax_probs(theta: list[float], x: float) -> list[float]:
    """theta = [b_INT, w_INT, b_LOF, w_LOF]; FUNC logit fixed at 0."""
    z = [0.0, theta[0] + theta[1] * x, theta[2] + theta[3] * x]
    m = max(z)
    e = [math.exp(v - m) for v in z]
    s = sum(e)
    return [v / s for v in e]


def solve(a: list[list[float]], b: list[float]) -> list[float]:
    """Gaussian elimination with partial pivoting (small dense system)."""
    n = len(b)
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(m[r][c]))
        if abs(m[p][c]) < 1e-12:
            raise ArithmeticError("singular Hessian")
        m[c], m[p] = m[p], m[c]
        for r in range(n):
            if r != c:
                f = m[r][c] / m[c][c]
                for k in range(c, n + 1):
                    m[r][k] -= f * m[c][k]
    return [m[i][n] / m[i][i] for i in range(n)]


def fit_multinomial(xs: list[float], ys: list[int], iters: int = 100, tol: float = 1e-10) -> list[float]:
    """Newton-Raphson for 3-class softmax regression with one feature + intercept."""
    theta = [0.0, 0.0, 0.0, 0.0]
    for _ in range(iters):
        g = [0.0] * 4
        h = [[0.0] * 4 for _ in range(4)]
        for x, y in zip(xs, ys):
            p = softmax_probs(theta, x)
            feats = (1.0, x)
            for k in (1, 2):  # non-reference classes
                r = (1.0 if y == k else 0.0) - p[k]
                for a in range(2):
                    g[(k - 1) * 2 + a] += r * feats[a]
                for k2 in (1, 2):
                    w = p[k] * ((1.0 if k == k2 else 0.0) - p[k2])
                    for a in range(2):
                        for b in range(2):
                            h[(k - 1) * 2 + a][(k2 - 1) * 2 + b] += w * feats[a] * feats[b]
        step = solve(h, g)  # H is the (positive definite) Fisher information
        theta = [t + s for t, s in zip(theta, step)]
        if max(abs(s) for s in step) < tol:
            break
    return theta


def q(values: list[float], p: float) -> float:
    """Quantile with linear interpolation (same as numpy's default)."""
    v = sorted(values)
    if len(v) == 1:
        return v[0]
    pos = p * (len(v) - 1)
    lo = math.floor(pos)
    hi = min(lo + 1, len(v) - 1)
    return v[lo] + (v[hi] - v[lo]) * (pos - lo)


def make_bins(xs: list[float], ys_score: list[float]) -> list[dict]:
    edges = [min(xs)] + quantiles(xs, n=N_BINS, method="inclusive") + [max(xs)]
    bins = []
    for i in range(N_BINS):
        lo, hi = edges[i], edges[i + 1]
        last = i == N_BINS - 1
        sc = [s for x, s in zip(xs, ys_score) if (lo <= x < hi) or (last and x == hi)]
        bins.append({
            "lo": round(lo, 6), "hi": round(hi, 6), "n": len(sc),
            "interval": [round(q(sc, INTERVAL_Q[0]), 4), round(q(sc, INTERVAL_Q[1]), 4)],
        })
    return bins


def bin_interval(bins: list[dict], x: float) -> list[float]:
    """Same lookup as server/src/sim/calibration.ts: first bin with x < hi; clamp at the ends."""
    for b in bins:
        if x < b["hi"]:
            return b["interval"]
    return bins[-1]["interval"]


# ---------------------------------------------------------------- main
def main() -> dict:
    utf8_stdout()
    pub_path = OUT / "variants_public.json"
    pub = read_json(pub_path)["variants"]
    train = [v for v in pub if v["split"] == "train"]
    if any(v["sge"] is None for v in train):
        raise SystemExit("STOP: a train variant has no SGE label")
    if any(v["sge"] is not None for v in pub if v["split"] == "test"):
        raise SystemExit("STOP: test labels found in the public file; refusing to fit")

    ms = [v for v in train if v["type"] == "missense" and v["am"] is not None]
    xs = [v["am"]["score"] for v in ms]
    ys = [CLASSES.index(v["sge"]["class"]) for v in ms]
    scores = [v["sge"]["score"] for v in ms]
    log(f"Train missense with AlphaMissense: {len(ms)} ({dict(Counter(v['sge']['class'] for v in ms))})")

    theta = fit_multinomial(xs, ys)
    bins = make_bins(xs, scores)

    # ---- leave-one-exon-out cross-validation (train exons only)
    exons = sorted({v["exon"] for v in ms})
    conf = [[0] * 3 for _ in range(3)]
    ll, covered, n_cv = 0.0, 0, 0
    per_exon = []
    for ex in exons:
        tr = [(v["am"]["score"], CLASSES.index(v["sge"]["class"]), v["sge"]["score"]) for v in ms if v["exon"] != ex]
        te = [(v["am"]["score"], CLASSES.index(v["sge"]["class"]), v["sge"]["score"]) for v in ms if v["exon"] == ex]
        th = fit_multinomial([a for a, _, _ in tr], [b for _, b, _ in tr])
        bn = make_bins([a for a, _, _ in tr], [c for _, _, c in tr])
        ok = 0
        for x, y, s in te:
            p = softmax_probs(th, x)
            pred = max(range(3), key=lambda k: p[k])
            conf[y][pred] += 1
            ok += pred == y
            ll -= math.log(max(p[y], 1e-15))
            lo, hi = bin_interval(bn, x)
            covered += lo <= s <= hi
            n_cv += 1
        per_exon.append({"exon": ex, "n": len(te), "accuracy": round(ok / len(te), 4)})
    recall = {CLASSES[k]: round(conf[k][k] / sum(conf[k]), 4) if sum(conf[k]) else None for k in range(3)}
    cv = {
        "method": "leave-one-exon-out over train exons",
        "n": n_cv,
        "accuracy": round(sum(conf[k][k] for k in range(3)) / n_cv, 4),
        "recall": recall,
        "log_loss": round(ll / n_cv, 4),
        "interval_coverage": round(covered / n_cv, 4),
        "confusion": {"rows_true_cols_pred": CLASSES, "matrix": conf},
        "per_exon": per_exon,
    }
    log(f"  CV accuracy {cv['accuracy']}, recall {recall}, 80%-interval coverage {cv['interval_coverage']}")

    # ---- rule branches, measured on train
    rules = {}
    for t in RULE_TYPES:
        vs = [v for v in train if v["type"] == t]
        c = Counter(v["sge"]["class"] for v in vs)
        sc = [v["sge"]["score"] for v in vs]
        rules[t] = {
            "predictedClass": "LOF",
            "trainN": len(vs),
            "trainCounts": {k: c.get(k, 0) for k in CLASSES},
            "confidence": round(c.get("LOF", 0) / len(vs), 4),
            "interval": [round(q(sc, INTERVAL_Q[0]), 4), round(q(sc, INTERVAL_Q[1]), 4)],
        }
        log(f"  rule {t}: LOF {c.get('LOF', 0)}/{len(vs)} on train")

    golden = []
    for x in GOLDEN_SCORES:
        p = softmax_probs(theta, x)
        golden.append({"am_score": x, "probs": dict(zip(CLASSES, p)),
                       "predictedClass": CLASSES[max(range(3), key=lambda k: p[k])],
                       "interval": bin_interval(bins, x)})

    out = {
        "modelVersion": MODEL_VERSION,
        "built": now_iso(),
        "fittedOn": {
            "split": "train", "file": "server/data/variants_public.json",
            "fileSha256": sha256_file(pub_path),
            "trainExons": exons, "missenseN": len(ms),
        },
        "classes": CLASSES,
        "missense": {
            "model": "multinomial_logistic",
            "feature": "am_score",
            "referenceClass": "FUNC",
            "theta": {"INT": [theta[0], theta[1]], "LOF": [theta[2], theta[3]]},
            "scoreInterval": {"coverageTarget": INTERVAL_Q[1] - INTERVAL_Q[0], "quantiles": list(INTERVAL_Q), "bins": bins},
            "trainClassCounts": dict(Counter(v["sge"]["class"] for v in ms)),
        },
        "rules": rules,
        "cv": cv,
        "golden": golden,
    }
    write_json(OUT / "calibration.json", out)
    log(f"  wrote server/data/calibration.json  theta={[round(t, 4) for t in theta]}")
    return out


if __name__ == "__main__":
    main()
