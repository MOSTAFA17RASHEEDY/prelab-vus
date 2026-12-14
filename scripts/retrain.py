"""Phase 7b, part D: make a NEW model version from new lab results.

    python scripts/retrain.py --results my-lab-results.json [--results more.json] [--version calib-v2]

Input: one or more files exported from Foresay's Accuracy page ("Download my
lab results"). Each result is a variant ID plus a lab score or class: no
personal data. Unknown fields are dropped and reported.

What it does:
  1. Checks every result (see REFUSALS below). Refused results are listed in
     the report with the reason; they are never used.
  2. Fits the SAME model as calib-v1 (scripts/calibrate.py: AlphaMissense ->
     SGE class, multinomial logistic, decile score bins, the LOF rules) on the
     2018 TRAIN data plus the accepted new results.
  3. Evaluates the old and the new model on the sealed TEST exons (fair: no
     result from a test exon can be used for training) and on leave-one-exon-
     out cross-validation.
  4. Writes server/data/models/<version>.json (same shape as calibration.json)
     and docs/retrain/<version>.md (the before/after report).

It does NOT replace server/data/calibration.json. A person reads the report
and decides. calib-v1, its seal and its benchmark stay as they are.

Reading test_labels.json here is allowed: it happens after the Phase 3 seal,
for evaluation only, and no test-exon result can enter training.

REFUSALS (a result is not used for training when):
  * the variant is unknown to Foresay, or already has a 2018 lab result;
  * it sits in one of the 4 sealed test exons (it would leak into the benchmark);
  * the class is not FUNC/INT/LOF, or the score is not a number;
  * it has no score on the SGE scale ("class only": another assay may not
    mean the same thing, and the score range needs scores);
  * the score and the class disagree under the MaveDB cut-offs;
  * the same variant has different results.
"""
from __future__ import annotations

import argparse
import json
import math
import re
from collections import Counter
from pathlib import Path

from build_open import from_row
from calibrate import CLASSES, GOLDEN_SCORES, INTERVAL_Q, RULE_TYPES, bin_interval, fit_multinomial, make_bins, q, softmax_probs
from common import OUT, ROOT, log, now_iso, read_json, sha256_file, utf8_stdout, write_json

FORMAT = "prelab-lab-results"
ALLOWED_KEYS = {"variantId", "hgvs_c", "real", "assay", "lockSha256", "lockedAt", "predicted", "outcome", "enteredAt"}
ID_RE = re.compile(r"^17:\d{6,9}:[ACGT]:[ACGT]$")


# ---------------------------------------------------------------- inputs
def class_of(score: float, sge_classes: dict) -> str:
    """SGE class from the MaveDB cut-offs in server/data/sge_classes.json."""
    for c in sge_classes["classes"]:
        lo_ok = c["lo"] is None or (score >= c["lo"] if c["lo_incl"] else score > c["lo"])
        hi_ok = c["hi"] is None or (score <= c["hi"] if c["hi_incl"] else score < c["hi"])
        if lo_ok and hi_ok:
            return c["code"]
    raise ValueError(f"score {score} fits no class")


def check_results(files: list[Path], open_by_id: dict, sge_ids: set, test_exons: list[int], sge_classes: dict) -> tuple[list[dict], list[dict], list[str]]:
    """-> (accepted rows, refused [{variantId, reason}], notes)."""
    raw: list[dict] = []
    notes: list[str] = []
    for f in files:
        doc = json.loads(f.read_text(encoding="utf-8"))
        if doc.get("format") != FORMAT or doc.get("version") != 1:
            raise SystemExit(f"{f.name}: not a Foresay lab-results file (format {FORMAT!r}, version 1)")
        for r in doc.get("results", []):
            extra = set(r) - ALLOWED_KEYS
            if extra:
                notes.append(f"{f.name}: dropped unknown field(s) {sorted(extra)} from {r.get('variantId')}")
            raw.append({k: r[k] for k in ALLOWED_KEYS if k in r})

    refused: list[dict] = []
    rows_by_id: dict[str, list[dict]] = {}
    for r in raw:
        vid = r.get("variantId")
        real = r.get("real") or {}
        why = None
        if not isinstance(vid, str) or not ID_RE.match(vid):
            why = "not a Foresay variant ID"
        elif vid in sge_ids:
            why = "already has a 2018 lab result (SGE data)"
        elif vid not in open_by_id:
            why = "unknown variant (outside Foresay's scope)"
        elif open_by_id[vid]["exon"] in test_exons:
            why = f"in sealed test exon {open_by_id[vid]['exon']}: would leak into the benchmark"
        elif real.get("class") not in CLASSES:
            why = "class is not FUNC, INT or LOF"
        elif real.get("score") is None:
            why = "class only (no SGE-scale score): not used for training"
        elif isinstance(real["score"], bool) or not isinstance(real["score"], (int, float)) or not math.isfinite(real["score"]):
            why = "score is not a number"
        elif class_of(real["score"], sge_classes) != real["class"]:
            why = f"score {real['score']} is {class_of(real['score'], sge_classes)} under the MaveDB cut-offs, not {real['class']}"
        if why:
            refused.append({"variantId": vid, "reason": why})
            continue
        rows_by_id.setdefault(vid, []).append({"id": vid, "score": float(real["score"]), "class": real["class"]})

    accepted = []
    for vid, rows in rows_by_id.items():
        if len({(x["score"], x["class"]) for x in rows}) > 1:
            refused.append({"variantId": vid, "reason": "the same variant has different results"})
            continue
        v = open_by_id[vid]
        accepted.append({**rows[0], "exon": v["exon"], "type": v["type"], "am": v["am"]["score"] if v["am"] else None})
    return accepted, refused, notes


# ---------------------------------------------------------------- fitting (same method as calibrate.py)
def fit_calibration(ms: list[dict], rule_rows: dict[str, list[dict]], version: str, fitted_on: dict) -> dict:
    """ms: missense rows {exon, am, class, score}. rule_rows: type -> rows {class, score}.
    Reproduces calibrate.py exactly when given only the 2018 train data (checked in test_retrain.py)."""
    xs = [m["am"] for m in ms]
    ys = [CLASSES.index(m["class"]) for m in ms]
    theta = fit_multinomial(xs, ys)
    bins = make_bins(xs, [m["score"] for m in ms])

    exons = sorted({m["exon"] for m in ms})
    conf = [[0] * 3 for _ in range(3)]
    ll, covered, n_cv = 0.0, 0, 0
    per_exon = []
    for ex in exons:
        tr = [m for m in ms if m["exon"] != ex]
        te = [m for m in ms if m["exon"] == ex]
        th = fit_multinomial([m["am"] for m in tr], [CLASSES.index(m["class"]) for m in tr])
        bn = make_bins([m["am"] for m in tr], [m["score"] for m in tr])
        ok = 0
        for m in te:
            y = CLASSES.index(m["class"])
            p = softmax_probs(th, m["am"])
            pred = max(range(3), key=lambda k: p[k])
            conf[y][pred] += 1
            ok += pred == y
            ll -= math.log(max(p[y], 1e-15))
            lo, hi = bin_interval(bn, m["am"])
            covered += lo <= m["score"] <= hi
            n_cv += 1
        per_exon.append({"exon": ex, "n": len(te), "accuracy": round(ok / len(te), 4)})
    cv = {
        "method": "leave-one-exon-out over train exons",
        "n": n_cv,
        "accuracy": round(sum(conf[k][k] for k in range(3)) / n_cv, 4),
        "recall": {CLASSES[k]: round(conf[k][k] / sum(conf[k]), 4) if sum(conf[k]) else None for k in range(3)},
        "log_loss": round(ll / n_cv, 4),
        "interval_coverage": round(covered / n_cv, 4),
        "confusion": {"rows_true_cols_pred": CLASSES, "matrix": conf},
        "per_exon": per_exon,
    }

    rules = {}
    for t in RULE_TYPES:
        vs = rule_rows[t]
        c = Counter(v["class"] for v in vs)
        sc = [v["score"] for v in vs]
        rules[t] = {
            "predictedClass": "LOF",
            "trainN": len(vs),
            "trainCounts": {k: c.get(k, 0) for k in CLASSES},
            "confidence": round(c.get("LOF", 0) / len(vs), 4),
            "interval": [round(q(sc, INTERVAL_Q[0]), 4), round(q(sc, INTERVAL_Q[1]), 4)],
        }

    golden = []
    for x in GOLDEN_SCORES:
        p = softmax_probs(theta, x)
        golden.append({"am_score": x, "probs": dict(zip(CLASSES, p)),
                       "predictedClass": CLASSES[max(range(3), key=lambda k: p[k])],
                       "interval": bin_interval(bins, x)})
    return {
        "modelVersion": version,
        "built": now_iso(),
        "fittedOn": {**fitted_on, "trainExons": exons, "missenseN": len(ms)},
        "classes": CLASSES,
        "missense": {
            "model": "multinomial_logistic",
            "feature": "am_score",
            "referenceClass": "FUNC",
            "theta": {"INT": [theta[0], theta[1]], "LOF": [theta[2], theta[3]]},
            "scoreInterval": {"coverageTarget": INTERVAL_Q[1] - INTERVAL_Q[0], "quantiles": list(INTERVAL_Q), "bins": bins},
            "trainClassCounts": dict(Counter(m["class"] for m in ms)),
        },
        "rules": rules,
        "cv": cv,
        "golden": golden,
    }


# ---------------------------------------------------------------- evaluation
def predict_class(cal: dict, v: dict) -> str | None:
    """The class cellFunctionAssay would predict (server/src/sim/cellFunctionAssay.ts)."""
    if v["type"] == "missense":
        if not v["am"]:
            return None
        th = cal["missense"]["theta"]
        p = softmax_probs([th["INT"][0], th["INT"][1], th["LOF"][0], th["LOF"][1]], v["am"]["score"])
        return CLASSES[max(range(3), key=lambda k: p[k])]
    if v["type"] in cal["rules"]:
        return cal["rules"][v["type"]]["predictedClass"]
    if v["type"] == "frameshift":
        return "LOF"
    return None


def evaluate(cal: dict, test: list[dict], labels: dict) -> dict:
    n = predicted = correct = 0
    by_method: Counter = Counter()
    ok_by_method: Counter = Counter()
    for v in test:
        n += 1
        c = predict_class(cal, v)
        if c is None:
            continue
        predicted += 1
        m = "calibrated_model" if v["type"] == "missense" else "rule"
        by_method[m] += 1
        hit = c == labels[v["id"]]["class"]
        correct += hit
        ok_by_method[m] += hit
    return {
        "n": n, "predicted": predicted,
        "accuracy": round(correct / predicted, 4) if predicted else None,
        "by_method": {m: {"predicted": by_method[m], "accuracy": round(ok_by_method[m] / by_method[m], 4)} for m in by_method},
    }


# ---------------------------------------------------------------- main
def next_version(models_dir: Path) -> str:
    taken = {1} | {int(m.group(1)) for p in models_dir.glob("calib-v*.json") if (m := re.match(r"calib-v(\d+)\.json$", p.name))}
    return f"calib-v{max(taken) + 1}"


def run(result_files: list[Path], version: str | None, out_dir: Path, report_dir: Path) -> dict:
    pub = read_json(OUT / "variants_public.json")
    open_doc = read_json(OUT / "variants_open.json")
    open_by_id = {r["id"]: r for r in (from_row(x) for x in open_doc["rows"])}
    sge_classes = read_json(OUT / "sge_classes.json")
    test_exons = pub["meta"]["split"]["test_exons"]
    old = read_json(OUT / "calibration.json")
    version = version or next_version(out_dir)
    if version == old["modelVersion"]:
        raise SystemExit(f"{version} is the live model's version; choose a new one")

    accepted, refused, notes = check_results(result_files, open_by_id, {v["id"] for v in pub["variants"]}, test_exons, sge_classes)
    log(f"  results: {len(accepted)} accepted, {len(refused)} refused")

    train = [v for v in pub["variants"] if v["split"] == "train"]
    ms = [{"exon": v["exon"], "am": v["am"]["score"], "class": v["sge"]["class"], "score": v["sge"]["score"]}
          for v in train if v["type"] == "missense" and v["am"] is not None]
    ms += [{"exon": a["exon"], "am": a["am"], "class": a["class"], "score": a["score"]} for a in accepted if a["type"] == "missense" and a["am"] is not None]
    rule_rows = {t: [{"class": v["sge"]["class"], "score": v["sge"]["score"]} for v in train if v["type"] == t]
                 + [{"class": a["class"], "score": a["score"]} for a in accepted if a["type"] == t] for t in RULE_TYPES}
    unused_types = Counter(a["type"] for a in accepted if a["type"] not in RULE_TYPES and a["type"] != "missense")

    fitted_on = {
        "split": "train + new lab results",
        "file": "server/data/variants_public.json",
        "fileSha256": sha256_file(OUT / "variants_public.json"),
        "newResults": {"files": {p.name: sha256_file(p) for p in result_files}, "accepted": len(accepted), "refused": len(refused)},
        "basedOn": old["modelVersion"],
    }
    new = fit_calibration(ms, rule_rows, version, fitted_on)

    labels = read_json(OUT / "test_labels.json")["labels"]
    test = [v for v in pub["variants"] if v["split"] == "test"]
    before, after = evaluate(old, test, labels), evaluate(new, test, labels)

    # How the new results themselves are predicted (NOT a fair test for the new model: it saw them).
    own = []
    for a in accepted:
        v = open_by_id[a["id"]]
        own.append({"id": a["id"], "hgvs_c": v["hgvs_c"], "lab": a["class"], "old": predict_class(old, v), "new": predict_class(new, v)})

    out_dir.mkdir(parents=True, exist_ok=True)
    model_path = write_json(out_dir / f"{version}.json", new)
    report = {
        "version": version, "basedOn": old["modelVersion"], "accepted": accepted, "refused": refused, "notes": notes,
        "unusedTypes": dict(unused_types), "sealedTest": {"before": before, "after": after},
        "cv": {"before": old["cv"], "after": new["cv"]}, "theta": {"before": old["missense"]["theta"], "after": new["missense"]["theta"]},
        "ownResults": own, "modelFile": str(model_path.relative_to(ROOT)) if model_path.is_relative_to(ROOT) else str(model_path),
    }
    report_dir.mkdir(parents=True, exist_ok=True)
    (report_dir / f"{version}.md").write_text(render_report(report), encoding="utf-8", newline="\n")
    log(f"  wrote {report['modelFile']} and {version}.md; sealed test accuracy {before['accuracy']} -> {after['accuracy']}")
    return report


def render_report(r: dict) -> str:
    pct = lambda x: "n/a" if x is None else f"{x * 100:.1f}%"  # noqa: E731
    b, a = r["sealedTest"]["before"], r["sealedTest"]["after"]
    cb, ca = r["cv"]["before"], r["cv"]["after"]
    lines = [
        f"# Retrain report: {r['version']} (based on {r['basedOn']})",
        "",
        "Made by `scripts/retrain.py`. **This model is not live.** The app keeps using",
        f"{r['basedOn']} until a person reads this report and decides to switch.",
        "",
        "## New lab results",
        f"- Accepted for training: **{len(r['accepted'])}**",
        f"- Refused: **{len(r['refused'])}**",
    ]
    if r["unusedTypes"]:
        lines.append(f"- Accepted but no model uses this type yet: {r['unusedTypes']}")
    if r["refused"]:
        lines += ["", "| Variant | Why it was refused |", "|---|---|"] + [f"| `{x['variantId']}` | {x['reason']} |" for x in r["refused"]]
    if r["notes"]:
        lines += ["", "Notes:"] + [f"- {n}" for n in r["notes"]]
    lines += [
        "",
        "## Sealed test exons (fair: no test-exon result can be used for training)",
        "",
        f"| | {r['basedOn']} | {r['version']} |",
        "|---|---|---|",
        f"| Predictions made | {b['predicted']} of {b['n']} | {a['predicted']} of {a['n']} |",
        f"| Accuracy | {pct(b['accuracy'])} | {pct(a['accuracy'])} |",
    ]
    for m in sorted(set(b["by_method"]) | set(a["by_method"])):
        lines.append(f"| {m} accuracy | {pct(b['by_method'].get(m, {}).get('accuracy'))} | {pct(a['by_method'].get(m, {}).get('accuracy'))} |")
    lines += [
        "",
        "Note: these test exons were already revealed once (Phase 3), so this is a fair",
        "check of the *training data*, but anyone who changes the *method* after seeing",
        "the test results should make a new sealed benchmark.",
        "",
        "## Cross-validation (leave one exon out)",
        "",
        f"| | {r['basedOn']} | {r['version']} |",
        "|---|---|---|",
        f"| Variants | {cb['n']} | {ca['n']} |",
        f"| Accuracy | {pct(cb['accuracy'])} | {pct(ca['accuracy'])} |",
        f"| Intermediate recall | {pct(cb['recall']['INT'])} | {pct(ca['recall']['INT'])} |",
        f"| 80% range coverage | {pct(cb['interval_coverage'])} | {pct(ca['interval_coverage'])} |",
        "",
        "## Model parameters (AlphaMissense -> class)",
        "",
        f"- before: INT {[round(t, 4) for t in r['theta']['before']['INT']]}, LOF {[round(t, 4) for t in r['theta']['before']['LOF']]}",
        f"- after:  INT {[round(t, 4) for t in r['theta']['after']['INT']]}, LOF {[round(t, 4) for t in r['theta']['after']['LOF']]}",
        "",
        "## The new results themselves (not a fair test for the new model: it learned from them)",
        "",
        "| Variant | Lab | Old model | New model |",
        "|---|---|---|---|",
    ] + [f"| {o['hgvs_c']} | {o['lab']} | {o['old'] or 'abstain'} | {o['new'] or 'abstain'} |" for o in r["ownResults"]]
    lines += ["", f"Model file: `{r['modelFile']}`", ""]
    return "\n".join(lines)


def main() -> None:
    utf8_stdout()
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--results", action="append", required=True, type=Path, help="a lab-results JSON file exported from Foresay (repeatable)")
    ap.add_argument("--version", help="new model version, e.g. calib-v2 (default: the next free number)")
    ap.add_argument("--out-dir", type=Path, default=OUT / "models")
    ap.add_argument("--report-dir", type=Path, default=ROOT / "docs" / "retrain")
    a = ap.parse_args()
    run(a.results, a.version, a.out_dir, a.report_dir)


if __name__ == "__main__":
    main()
