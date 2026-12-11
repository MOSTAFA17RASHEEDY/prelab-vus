"""Checks on server/data/variants_open.json (Phase 7b, part A).
Run: python -m unittest discover -s scripts
"""
from __future__ import annotations

import json
import re
import unittest

from build_open import COLUMNS, INTRON_WINDOW, from_row, to_row
from common import OUT

OPEN, PUB = OUT / "variants_open.json", OUT / "variants_public.json"


@unittest.skipUnless(OPEN.exists() and PUB.exists(), "run scripts/build_open.py first")
class OpenVariantTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = OPEN.read_text(encoding="utf-8")
        cls.doc = json.loads(cls.raw)
        cls.rows = [from_row(r) for r in cls.doc["rows"]]
        cls.pub = json.loads(PUB.read_text(encoding="utf-8"))["variants"]

    def test_columns_and_round_trip(self):
        self.assertEqual(self.doc["columns"], COLUMNS)
        for raw, rec in zip(self.doc["rows"], self.rows):
            self.assertEqual(to_row(rec), raw)

    def test_no_overlap_with_lab_tested_variants(self):
        tested = {v["id"] for v in self.pub}
        self.assertFalse(tested & {r["id"] for r in self.rows})

    def test_no_lab_results_at_all(self):
        self.assertTrue(all(r["sge"] is None and r["split"] == "open" for r in self.rows))
        self.assertNotIn("sge_score", self.raw)
        self.assertNotIn("FUNC", self.raw)
        self.assertNotIn("LOF", self.raw)

    def test_ids_unique_and_well_formed(self):
        ids = [r["id"] for r in self.rows]
        self.assertEqual(len(ids), len(set(ids)))
        for i in ids:
            chrom, pos, ref, alt = i.split(":")
            self.assertEqual(chrom, "17")
            self.assertTrue(pos.isdigit() and ref in "ACGT" and alt in "ACGT" and ref != alt)

    def test_every_missense_has_alphamissense(self):
        mis = [r for r in self.rows if r["type"] == "missense"]
        self.assertTrue(mis)
        self.assertTrue(all(r["am"] is not None for r in mis))
        self.assertTrue(all(r["am"] is None for r in self.rows if r["type"] != "missense"))
        # AlphaMissense lists 12,463 BRCA1 missense SNVs; SGE + open must cover all of them.
        sge_mis = sum(1 for v in self.pub if v["type"] == "missense")
        self.assertEqual(sge_mis + len(mis), 12463)

    def test_intron_window_matches_sge_data(self):
        off = lambda c: int(m.group(1)) if (m := re.search(r"\d([+-]\d+)[ACGT]>", c)) else 0  # noqa: E731
        self.assertEqual(max(abs(off(v["hgvs_c"])) for v in self.pub), INTRON_WINDOW)
        self.assertEqual(max(abs(off(r["hgvs_c"])) for r in self.rows), INTRON_WINDOW)

    def test_types_are_known(self):
        known = {"missense", "synonymous", "nonsense", "start_lost", "stop_lost", "canonical_splice", "splice_region", "intronic"}
        self.assertTrue({r["type"] for r in self.rows} <= known)

    def test_small_enough_to_commit(self):
        self.assertLess(OPEN.stat().st_size, 5 * 1024 * 1024)


if __name__ == "__main__":
    unittest.main()
