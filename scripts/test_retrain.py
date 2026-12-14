"""Checks on scripts/retrain.py (Phase 7b, part D).
Run: python -m unittest discover -s scripts

The lab results below are MADE UP for the test only (a fixture). They are
never written to server/data/ and never shown as data.
"""
from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from build_open import from_row
from common import OUT, read_json, sha256_file
from retrain import FORMAT, check_results, evaluate, fit_calibration, run

PUB, OPEN, CAL, ACC = OUT / "variants_public.json", OUT / "variants_open.json", OUT / "calibration.json", OUT / "accuracy.json"


@unittest.skipUnless(PUB.exists() and OPEN.exists() and CAL.exists(), "build the data first")
class RetrainTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pub = read_json(PUB)
        cls.open = [from_row(r) for r in read_json(OPEN)["rows"]]
        cls.cal = read_json(CAL)
        cls.test_exons = cls.pub["meta"]["split"]["test_exons"]

    def test_fit_reproduces_calib_v1_from_the_same_data(self):
        train = [v for v in self.pub["variants"] if v["split"] == "train"]
        ms = [{"exon": v["exon"], "am": v["am"]["score"], "class": v["sge"]["class"], "score": v["sge"]["score"]}
              for v in train if v["type"] == "missense" and v["am"] is not None]
        rules = {t: [{"class": v["sge"]["class"], "score": v["sge"]["score"]} for v in train if v["type"] == t] for t in ("nonsense", "canonical_splice")}
        got = fit_calibration(ms, rules, "calib-v1", {})
        for k in ("INT", "LOF"):
            for a, b in zip(got["missense"]["theta"][k], self.cal["missense"]["theta"][k]):
                self.assertAlmostEqual(a, b, places=12)
        self.assertEqual(got["missense"]["scoreInterval"]["bins"], self.cal["missense"]["scoreInterval"]["bins"])
        self.assertEqual(got["rules"], self.cal["rules"])
        self.assertEqual(got["cv"], self.cal["cv"])

    @unittest.skipUnless(ACC.exists(), "needs the Phase 3 accuracy record")
    def test_evaluator_reproduces_the_sealed_benchmark(self):
        acc = read_json(ACC)
        labels = read_json(OUT / "test_labels.json")["labels"]
        ev = evaluate(self.cal, [v for v in self.pub["variants"] if v["split"] == "test"], labels)
        self.assertEqual((ev["n"], ev["predicted"], ev["accuracy"]), (acc["overall"]["n"], acc["overall"]["predicted"], acc["overall"]["accuracy"]))
        for m in ("calibrated_model", "rule"):
            self.assertEqual(ev["by_method"][m]["accuracy"], acc["by_method"][m]["accuracy"])

    def _file(self, d: Path, results: list[dict]) -> Path:
        p = d / "results.json"
        p.write_text(json.dumps({"format": FORMAT, "version": 1, "results": results}), encoding="utf-8")
        return p

    def test_refusals_and_a_new_version(self):
        outside = [v for v in self.open if v["type"] == "missense" and v["exon"] in (10, 11)][:40]
        in_test_exon = next(v for v in self.open if v["type"] == "missense" and v["exon"] in self.test_exons)
        sge_variant = next(v for v in self.pub["variants"] if v["split"] == "train")
        spare = [v for v in self.open if v["type"] == "missense" and v["exon"] == 12][:3]
        made_up = [{"variantId": v["id"], "real": {"class": "LOF", "score": -2.0}} for v in outside]
        made_up[0]["patientName"] = "should be dropped"
        made_up += [
            {"variantId": in_test_exon["id"], "real": {"class": "LOF", "score": -2.0}},
            {"variantId": sge_variant["id"], "real": {"class": "FUNC", "score": 0.1}},
            {"variantId": spare[0]["id"], "real": {"class": "LOF", "score": None}},
            {"variantId": spare[1]["id"], "real": {"class": "FUNC", "score": -2.0}},
            {"variantId": spare[2]["id"], "real": {"class": "FUNC", "score": 0.1}},
            {"variantId": spare[2]["id"], "real": {"class": "LOF", "score": -2.0}},
            {"variantId": "17:1000000:A:G", "real": {"class": "FUNC", "score": 0.1}},
            {"variantId": "c.68_69delAG", "real": {"class": "LOF", "score": -2.0}},
        ]
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            cal_hash = sha256_file(CAL)
            rep = run([self._file(d, made_up)], "calib-v2", d / "models", d / "reports")
            self.assertEqual(len(rep["accepted"]), 40)
            reasons = " | ".join(x["reason"] for x in rep["refused"])
            for needle in ("sealed test exon", "already has a 2018", "class only", "MaveDB cut-offs", "different results", "unknown variant", "not a Foresay variant ID"):
                self.assertIn(needle, reasons)
            self.assertTrue(any("patientName" in n for n in rep["notes"]))
            model = json.loads((d / "models" / "calib-v2.json").read_text(encoding="utf-8"))
            self.assertEqual(model["modelVersion"], "calib-v2")
            self.assertEqual(model["fittedOn"]["missenseN"], self.cal["fittedOn"]["missenseN"] + 40)
            self.assertNotEqual(model["missense"]["theta"], self.cal["missense"]["theta"])
            self.assertIn(10, model["fittedOn"]["trainExons"])
            self.assertFalse(set(model["fittedOn"]["trainExons"]) & set(self.test_exons))
            report = (d / "reports" / "calib-v2.md").read_text(encoding="utf-8")
            self.assertIn("This model is not live", report)
            self.assertNotIn("should be dropped", report)
            self.assertEqual(sha256_file(CAL), cal_hash, "retrain must not touch the live calibration")

    def test_refuses_a_file_that_is_not_a_prelab_export(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "x.json"
            p.write_text(json.dumps({"results": []}), encoding="utf-8")
            with self.assertRaises(SystemExit):
                check_results([p], {}, set(), self.test_exons, read_json(OUT / "sge_classes.json"))


if __name__ == "__main__":
    unittest.main()
