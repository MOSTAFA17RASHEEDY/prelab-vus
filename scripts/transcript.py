"""Deterministic HGVS c. <-> GRCh38 mapping and SNV consequence for one transcript.

Uses only the Ensembl exon coordinates and the reference sequence saved by
fetch_reference.py. Nothing here is fitted or guessed.

Consequence terms follow Sequence Ontology (SO) names. The splice-site windows
are cited in docs/SOURCES.md §6:
  * canonical splice site = intron positions +1/+2 (donor) and -1/-2 (acceptor)
  * splice region = 1-3 exonic bases or 3-8 intronic bases next to an
    exon-intron junction (SO:0001630 splice_region_variant)
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

from common import read_json

COMP = str.maketrans("ACGT", "TGCA")

CODON_TABLE = {  # standard genetic code (NCBI translation table 1)
    "TTT": "F", "TTC": "F", "TTA": "L", "TTG": "L", "CTT": "L", "CTC": "L", "CTA": "L", "CTG": "L",
    "ATT": "I", "ATC": "I", "ATA": "I", "ATG": "M", "GTT": "V", "GTC": "V", "GTA": "V", "GTG": "V",
    "TCT": "S", "TCC": "S", "TCA": "S", "TCG": "S", "CCT": "P", "CCC": "P", "CCA": "P", "CCG": "P",
    "ACT": "T", "ACC": "T", "ACA": "T", "ACG": "T", "GCT": "A", "GCC": "A", "GCA": "A", "GCG": "A",
    "TAT": "Y", "TAC": "Y", "TAA": "*", "TAG": "*", "CAT": "H", "CAC": "H", "CAA": "Q", "CAG": "Q",
    "AAT": "N", "AAC": "N", "AAA": "K", "AAG": "K", "GAT": "D", "GAC": "D", "GAA": "E", "GAG": "E",
    "TGT": "C", "TGC": "C", "TGA": "*", "TGG": "W", "CGT": "R", "CGC": "R", "CGA": "R", "CGG": "R",
    "AGT": "S", "AGC": "S", "AGA": "R", "AGG": "R", "GGT": "G", "GGC": "G", "GGA": "G", "GGG": "G",
}
THREE = {
    "A": "Ala", "R": "Arg", "N": "Asn", "D": "Asp", "C": "Cys", "Q": "Gln", "E": "Glu", "G": "Gly",
    "H": "His", "I": "Ile", "L": "Leu", "K": "Lys", "M": "Met", "F": "Phe", "P": "Pro", "S": "Ser",
    "T": "Thr", "W": "Trp", "Y": "Tyr", "V": "Val", "*": "Ter",
}

C_RE = re.compile(r"^c\.(?P<utr>[-*])?(?P<n>\d+)(?P<off>[+-]\d+)?(?P<ref>[ACGT])>(?P<alt>[ACGT])$")

CANONICAL_SPLICE_MAX = 2   # intronic +/-1..2
SPLICE_REGION_INTRON = 8   # intronic 3..8 (SO:0001630)
SPLICE_REGION_EXON = 3     # exonic 1..3 bases from a junction (SO:0001630)


class MappingError(ValueError):
    pass


@dataclass(frozen=True)
class Mapped:
    pos: int            # GRCh38, forward strand
    ref: str            # forward strand
    alt: str
    hgvs_c: str
    hgvs_p: str | None
    so_term: str
    vtype: str          # simple bucket used by the simulator
    exon: int           # Ensembl/MANE exon number (1..23) of the exon the c. position is anchored to
    legacy_exon: int    # traditional BRCA1 exon number (there is no legacy exon 4)
    splice_region: bool
    aa_pos: int | None


class Transcript:
    def __init__(self, ensembl_dir: Path):
        info = read_json(ensembl_dir / "transcript.json")
        self.info = info
        self.strand: int = info["strand"]
        self.exons: list[tuple[int, int]] = [(e["start"], e["end"]) for e in info["exons"]]  # transcript order
        self.region_start: int = info["region"]["start"]
        self.seq = (ensembl_dir / "region.seq").read_text(encoding="ascii").strip()

        # transcript-coordinate offsets of each exon (1-based tx positions)
        self.exon_tx_start: list[int] = []
        acc = 0
        for s, e in self.exons:
            self.exon_tx_start.append(acc + 1)
            acc += e - s + 1
        self.tx_len = acc

        cds = info["cds_genomic"]
        first_g, last_g = (cds["end"], cds["start"]) if self.strand == -1 else (cds["start"], cds["end"])
        self.cds_start_tx = self.g_to_tx(first_g)
        self.cds_end_tx = self.g_to_tx(last_g)
        self.cds_len = self.cds_end_tx - self.cds_start_tx + 1
        self.cds_seq = "".join(self.tx_base(t) for t in range(self.cds_start_tx, self.cds_end_tx + 1))
        self.protein = "".join(CODON_TABLE[self.cds_seq[i:i + 3]] for i in range(0, self.cds_len, 3))
        self._self_check()

    # -- checks ---------------------------------------------------------------
    def _self_check(self) -> None:
        exp_len = self.info["protein"]["length"]
        if self.cds_len % 3 != 0:
            raise MappingError(f"CDS length {self.cds_len} is not a multiple of 3")
        if not self.protein.startswith("M"):
            raise MappingError("CDS does not start with Met")
        if not self.protein.endswith("*") or "*" in self.protein[:-1]:
            raise MappingError("CDS stop codon problem (missing, or a stop inside the CDS)")
        if len(self.protein) - 1 != exp_len:
            raise MappingError(f"protein length {len(self.protein) - 1} != Ensembl {exp_len}")

    # -- coordinate helpers ---------------------------------------------------
    def genome_base(self, g: int) -> str:
        i = g - self.region_start
        if not 0 <= i < len(self.seq):
            raise MappingError(f"position {g} is outside the saved region")
        return self.seq[i]

    def tx_base(self, t: int) -> str:
        b = self.genome_base(self.tx_to_g(t))
        return b.translate(COMP) if self.strand == -1 else b

    def tx_to_g(self, t: int) -> int:
        if not 1 <= t <= self.tx_len:
            raise MappingError(f"transcript position {t} outside 1..{self.tx_len}")
        for (s, e), ts in zip(self.exons, self.exon_tx_start):
            if ts <= t <= ts + (e - s):
                k = t - ts
                return e - k if self.strand == -1 else s + k
        raise MappingError(f"transcript position {t} not in any exon")

    def g_to_tx(self, g: int) -> int:
        for (s, e), ts in zip(self.exons, self.exon_tx_start):
            if s <= g <= e:
                return ts + (e - g if self.strand == -1 else g - s)
        raise MappingError(f"genomic {g} is not exonic")

    def exon_of_tx(self, t: int) -> int:
        for i, ((s, e), ts) in enumerate(zip(self.exons, self.exon_tx_start), start=1):
            if ts <= t <= ts + (e - s):
                return i
        raise MappingError(f"tx {t} not in an exon")

    def _dist_to_internal_junction(self, t: int) -> int | None:
        """Distance (1 = the junction base) from an exonic tx position to the nearest
        exon-intron junction, ignoring the transcript's outer ends."""
        i = self.exon_of_tx(t) - 1
        s, e = self.exons[i]
        ts, te = self.exon_tx_start[i], self.exon_tx_start[i] + (e - s)
        d: list[int] = []
        if i > 0:
            d.append(t - ts + 1)          # distance from the acceptor side
        if i < len(self.exons) - 1:
            d.append(te - t + 1)          # distance from the donor side
        return min(d) if d else None

    # -- main entry -----------------------------------------------------------
    def map_c(self, hgvs_c: str) -> Mapped:
        m = C_RE.match(hgvs_c)
        if not m:
            raise MappingError(f"unsupported HGVS c. form: {hgvs_c}")
        n = int(m["n"])
        off = int(m["off"]) if m["off"] else 0
        if m["utr"] == "-":
            t = self.cds_start_tx - n
        elif m["utr"] == "*":
            t = self.cds_end_tx + n
        else:
            t = self.cds_start_tx + n - 1
        anchor_g = self.tx_to_g(t)
        exon = self.exon_of_tx(t)
        if off:
            i = exon - 1
            s, e = self.exons[i]
            first_base_g, last_base_g = (e, s) if self.strand == -1 else (s, e)
            if off > 0 and anchor_g != last_base_g:
                raise MappingError(f"{hgvs_c}: '+' offset not anchored at an exon end")
            if off < 0 and anchor_g != first_base_g:
                raise MappingError(f"{hgvs_c}: '-' offset not anchored at an exon start")
        g = anchor_g + off * self.strand

        ref_tx, alt_tx = m["ref"], m["alt"]
        ref_g = ref_tx.translate(COMP) if self.strand == -1 else ref_tx
        alt_g = alt_tx.translate(COMP) if self.strand == -1 else alt_tx
        genome_ref = self.genome_base(g)
        if genome_ref != ref_g:
            raise MappingError(f"{hgvs_c}: reference mismatch (HGVS says {ref_g}, GRCh38 has {genome_ref} at {g})")

        hgvs_p: str | None = None
        aa_pos: int | None = None
        splice_region = False
        if off:
            a = abs(off)
            if a <= CANONICAL_SPLICE_MAX:
                so = "splice_donor_variant" if off > 0 else "splice_acceptor_variant"
                vtype = "canonical_splice"
            elif a <= SPLICE_REGION_INTRON:
                so, vtype = "splice_region_variant", "splice_region"
            else:
                so, vtype = "intron_variant", "intronic"
            splice_region = a <= SPLICE_REGION_INTRON
        elif m["utr"] == "-":
            so, vtype = "5_prime_UTR_variant", "utr5"
        elif m["utr"] == "*":
            so, vtype = "3_prime_UTR_variant", "utr3"
        else:
            ci = (n - 1) // 3
            codon = self.cds_seq[ci * 3: ci * 3 + 3]
            k = (n - 1) % 3
            if codon[k] != ref_tx:
                raise MappingError(f"{hgvs_c}: CDS base mismatch")
            alt_codon = codon[:k] + alt_tx + codon[k + 1:]
            aa_ref, aa_alt = CODON_TABLE[codon], CODON_TABLE[alt_codon]
            aa_pos = ci + 1
            if aa_ref == aa_alt:
                so, vtype = "synonymous_variant", "synonymous"
                hgvs_p = f"p.{THREE[aa_ref]}{aa_pos}="
            elif aa_pos == 1:
                so, vtype = "start_lost", "start_lost"
                hgvs_p = "p.Met1?"
            elif aa_alt == "*":
                so, vtype = "stop_gained", "nonsense"
                hgvs_p = f"p.{THREE[aa_ref]}{aa_pos}Ter"
            elif aa_ref == "*":
                so, vtype = "stop_lost", "stop_lost"
                hgvs_p = f"p.Ter{aa_pos}{THREE[aa_alt]}ext*?"
            else:
                so, vtype = "missense_variant", "missense"
                hgvs_p = f"p.{THREE[aa_ref]}{aa_pos}{THREE[aa_alt]}"

        if not off:
            d = self._dist_to_internal_junction(t)
            splice_region = d is not None and d <= SPLICE_REGION_EXON

        return Mapped(
            pos=g, ref=ref_g, alt=alt_g, hgvs_c=hgvs_c, hgvs_p=hgvs_p, so_term=so, vtype=vtype,
            exon=exon, legacy_exon=exon if exon <= 3 else exon + 1,
            splice_region=splice_region, aa_pos=aa_pos,
        )
