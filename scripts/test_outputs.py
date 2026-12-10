"""Checks on the committed Phase 1 outputs (blinding + schema).
Run: python -m unittest discover -s scripts
"""
from __future__ import annotations

import json
import unittest

from common import OUT, sha256_file

PUB, LAB, MAN = OUT / "variants_public.json", OUT / "test_labels.json", OUT / "manifest.json"


@unittest.skipUnless(PUB.exists() and LAB.exists(), "run scripts/build_data.py first")
class OutputTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pub = json.loads(PUB.read_text(encoding="utf-8"))
        cls.lab = json.loads(LAB.read_text(encoding="utf-8"))
        cls.man = json.loads(MAN.read_text(encoding="utf-8"))

    def test_test_labels_not_in_public_file(self):
        test = [v for v in self.pub["variants"] if v["split"] == "test"]
        self.assertTrue(test)
        self.assertTrue(all(v["sge"] is None for v in test), "a test variant exposes its SGE label")
        raw = PUB.read_text(encoding="utf-8")
        self.assertNotIn("mavedb_accession", raw)
        self.assertNotIn("sge_score", raw)

    def test_label_set_matches_test_split(self):
        test_ids = {v["id"] for v in self.pub["variants"] if v["split"] == "test"}
        self.assertEqual(test_ids, set(self.lab["labels"]))

    def test_train_has_labels(self):
        train = [v for v in self.pub["variants"] if v["split"] == "train"]
        self.assertTrue(all(v["sge"] and v["sge"]["class"] in ("FUNC", "INT", "LOF") for v in train))

    def test_split_is_by_whole_exons(self):
        by_exon: dict[int, set[str]] = {}
        for v in self.pub["variants"]:
            by_exon.setdefault(v["exon"], set()).add(v["split"])
        self.assertTrue(all(len(s) == 1 for s in by_exon.values()), "an exon is split across train/test")
        self.assertEqual(sorted(e for e, s in by_exon.items() if s == {"test"}), self.man["split"]["test_exons"])

    def test_ids_unique_and_well_formed(self):
        ids = [v["id"] for v in self.pub["variants"]]
        self.assertEqual(len(ids), len(set(ids)))
        for i in ids:
            chrom, pos, ref, alt = i.split(":")
            self.assertEqual(chrom, "17")
            self.assertTrue(pos.isdigit() and ref in "ACGT" and alt in "ACGT" and ref != alt)

    def test_manifest_hashes_match_files(self):
        for name, o in self.man["outputs"].items():
            self.assertEqual(sha256_file(OUT / name), o["sha256"], name)

    def test_files_small_enough_to_commit(self):
        for p in (PUB, LAB, MAN):
            self.assertLess(p.stat().st_size, 5 * 1024 * 1024, p.name)


if __name__ == "__main__":
    unittest.main()
