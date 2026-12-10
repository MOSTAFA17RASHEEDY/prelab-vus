"""Unit tests for the c. -> GRCh38 mapper.  Run: python -m unittest discover -s scripts

Expected values come from independent sources, not from our own code:
  * MaveDB post-mapped HGVS:  NM_007294.3:c.5565A>G  ==  NC_000017.11:g.43045705T>C, p.Ile1855Met
  * gnomAD v4 hgvsc:          c.5514G>A  ==  17-43045756-C-T (synonymous)
  * gnomAD v4 hgvsc:          c.*72G>C   ==  17-43045606-C-G (3'UTR)
Needs data/raw/ensembl/ (run scripts/fetch_reference.py first); skipped otherwise.
"""
from __future__ import annotations

import unittest

from common import RAW

HAVE_REF = (RAW / "ensembl" / "transcript.json").exists()


@unittest.skipUnless(HAVE_REF, "run scripts/fetch_reference.py first")
class TranscriptTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from transcript import Transcript
        cls.tx = Transcript(RAW / "ensembl")

    def test_cds_self_check(self):
        self.assertEqual(self.tx.cds_len, 5592)
        self.assertEqual(len(self.tx.protein), 1864)  # 1863 aa + stop

    def test_missense_matches_mavedb(self):
        m = self.tx.map_c("c.5565A>G")
        self.assertEqual((m.pos, m.ref, m.alt), (43045705, "T", "C"))
        self.assertEqual(m.hgvs_p, "p.Ile1855Met")
        self.assertEqual(m.vtype, "missense")

    def test_synonymous_matches_gnomad(self):
        m = self.tx.map_c("c.5514G>A")
        self.assertEqual((m.pos, m.ref, m.alt), (43045756, "C", "T"))
        self.assertEqual(m.vtype, "synonymous")

    def test_utr3_matches_gnomad(self):
        m = self.tx.map_c("c.*72G>C")
        self.assertEqual((m.pos, m.ref, m.alt), (43045606, "C", "G"))
        self.assertEqual(m.vtype, "utr3")

    def test_intronic_offsets_and_splice_classes(self):
        from transcript import MappingError
        # c.5467 is the last base of its exon (SGE has c.5467+N variants).
        g_last = self.tx.tx_to_g(self.tx.cds_start_tx + 5467 - 1)
        ref1 = self.tx.genome_base(g_last - 1)  # +1 on a minus-strand gene = one base lower
        comp = {"A": "T", "C": "G", "G": "C", "T": "A"}
        alt_tx = next(b for b in "ACGT" if b != comp[ref1])
        m = self.tx.map_c(f"c.5467+1{comp[ref1]}>{alt_tx}")
        self.assertEqual(m.pos, g_last - 1)
        self.assertEqual(m.vtype, "canonical_splice")
        self.assertEqual(m.so_term, "splice_donor_variant")
        with self.assertRaises(MappingError):
            self.tx.map_c(f"c.5467+1{alt_tx}>{comp[ref1]}")  # wrong reference base must fail

    def test_wrong_anchor_rejected(self):
        from transcript import MappingError
        with self.assertRaises(MappingError):
            self.tx.map_c("c.5466+1G>A")  # c.5466 is not an exon end

    def test_nonsense_and_start_lost(self):
        m = self.tx.map_c("c.1A>G")
        self.assertEqual(m.vtype, "start_lost")
        # TGG (Trp) -> TGA/TAG gives a stop: find the first Trp codon and mutate its 3rd base.
        i = self.tx.protein.index("W")
        n = i * 3 + 3
        m = self.tx.map_c(f"c.{n}G>A")
        self.assertEqual(m.vtype, "nonsense")
        self.assertEqual(m.hgvs_p, f"p.Trp{i + 1}Ter")


if __name__ == "__main__":
    unittest.main()
