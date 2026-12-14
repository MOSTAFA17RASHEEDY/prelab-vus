"""Phase 7b, part A: every possible single-letter change (SNV) that a lab has NOT
tested yet, so Foresay can help with a variant nobody knows anything about.

    python scripts/build_open.py   ->  server/data/variants_open.json

What is listed (all deterministic, from the saved Ensembl reference):
  * every SNV in the BRCA1 coding sequence (CDS) of the MANE transcript, and
  * every SNV in the intron edges, up to INTRON_WINDOW bases from each
    exon-intron junction (the same +/-30 window the SGE data covers).
Each one is mapped with transcript.py (the same tested mapper used for the SGE
data), then joined to AlphaMissense, ClinVar and gnomAD exactly like
join_split.py does. Variants already in the SGE data (variants_public.json)
are left out: those have a 2018 lab result.

Not listed: insertions/deletions, UTRs outside the intron edges, deep introns.

No lab result exists for any variant in this file ("split": "open", "sge": null).
This script reads no SGE scores and no test labels.
"""
from __future__ import annotations

import csv
from collections import Counter, defaultdict

from common import INTERIM, OUT, RAW, log, now_iso, read_json, sha256_file, utf8_stdout, variant_key, write_json
from join_split import p_to_one_letter
from transcript import COMP, Transcript

INTRON_WINDOW = 30  # max |offset| of intronic SGE variants in variants_public.json (checked in test_open.py)
BASES = "ACGT"


def c_anchor(tx: Transcript, t: int) -> str:
    """HGVS c. number of an exonic transcript position (no offset)."""
    if t < tx.cds_start_tx:
        return f"-{tx.cds_start_tx - t}"
    if t > tx.cds_end_tx:
        return f"*{t - tx.cds_end_tx}"
    return str(t - tx.cds_start_tx + 1)


def positions(tx: Transcript) -> list[tuple[str, int]]:
    """(c. position text without the base change, genomic position) for every site in scope."""
    out: list[tuple[str, int]] = []
    for t in range(tx.cds_start_tx, tx.cds_end_tx + 1):
        out.append((c_anchor(tx, t), tx.tx_to_g(t)))
    # intron edges: intron i lies between exon i and exon i+1 (transcript order)
    for i in range(len(tx.exons) - 1):
        s1, e1 = tx.exons[i]
        s2, e2 = tx.exons[i + 1]
        last_t = tx.exon_tx_start[i] + (e1 - s1)         # last base of exon i
        first_t = tx.exon_tx_start[i + 1]                # first base of exon i+1
        donor_g, acceptor_g = tx.tx_to_g(last_t), tx.tx_to_g(first_t)
        length = abs(acceptor_g - donor_g) - 1           # intron length in bases
        for j in range(1, length + 1):                   # j = 1 is the base after the donor
            d, a = j, length - j + 1
            if min(d, a) > INTRON_WINDOW:
                continue
            g = donor_g + j * tx.strand
            # HGVS: an intronic base is named from the nearest exon; ties use the donor (+).
            name = f"{c_anchor(tx, last_t)}+{d}" if d <= a else f"{c_anchor(tx, first_t)}-{a}"
            out.append((name, g))
    return out


def clinvar_view(c: dict | None) -> dict | None:
    # Same shape as join_split.py (kept as a copy so the committed SGE build is not re-run).
    if not c:
        return None
    return {
        "variation_id": c["variation_id"],
        "significance": c["significance"],
        "review_status": c["review_status"],
        "n_submissions": c["n_submissions"],
        "conditions": sorted({x for x in c["conditions"].split("|") if x and x != "not provided"})[:5],
    }


def gnomad_view(g: dict | None) -> dict | None:
    if not g:
        return None
    f = lambda x: float(f"{x:.4g}") if x is not None else None  # noqa: E731
    return {
        "ac": g["ac"], "an": g["an"], "af": f(g["af"]),
        "ac_mid": g["ac_mid"], "an_mid": g["an_mid"], "af_mid": f(g["af_mid"]),
        "faf95_max": f(g["faf95_max"]), "filters": g["filters"],
    }


# Compact row format (the full record is ~7 MB as objects). The server expands
# each row back into the same record shape as variants_public.json
# (openRowToRecord in server/src/data/load.ts); test_open.py checks the round trip.
COLUMNS = ["id", "c", "p", "consequence", "type", "exon", "splice_region", "aa_pos", "am", "clinvar", "gnomad"]
CLINVAR_KEYS = ["variation_id", "significance", "review_status", "n_submissions", "conditions"]
GNOMAD_KEYS = ["ac", "an", "af", "ac_mid", "an_mid", "af_mid", "faf95_max", "filters"]


def to_row(r: dict) -> list:
    return [
        r["id"], r["hgvs_c"].split(":", 1)[1], r["hgvs_p"].split(":", 1)[1] if r["hgvs_p"] else None,
        r["consequence"], r["type"], r["exon"], 1 if r["splice_region"] else 0, r["aa_pos"],
        [r["am"]["score"], r["am"]["class"]] if r["am"] else None,
        [r["clinvar"][k] for k in CLINVAR_KEYS] if r["clinvar"] else None,
        [r["gnomad"][k] for k in GNOMAD_KEYS] if r["gnomad"] else None,
    ]


def from_row(row: list) -> dict:
    """Inverse of to_row (used by the tests; the server has its own copy)."""
    d = dict(zip(COLUMNS, row))
    return {
        "id": d["id"], "hgvs_c": "NM_007294.4:" + d["c"], "hgvs_p": ("NP_009225.1:" + d["p"]) if d["p"] else None,
        "consequence": d["consequence"], "type": d["type"], "exon": d["exon"],
        "legacy_exon": d["exon"] if d["exon"] <= 3 else d["exon"] + 1,
        "splice_region": bool(d["splice_region"]), "aa_pos": d["aa_pos"], "split": "open",
        "am": {"score": d["am"][0], "class": d["am"][1]} if d["am"] else None,
        "clinvar": dict(zip(CLINVAR_KEYS, d["clinvar"])) if d["clinvar"] else None,
        "gnomad": dict(zip(GNOMAD_KEYS, d["gnomad"])) if d["gnomad"] else None,
        "sge": None,
    }


def build() -> tuple[dict, list[dict]]:
    utf8_stdout()
    tx = Transcript(RAW / "ensembl")
    pub = read_json(OUT / "variants_public.json")
    tested = {v["id"] for v in pub["variants"]}
    sge_exons = pub["meta"]["split"]["sge_exons"]
    test_exons = pub["meta"]["split"]["test_exons"]

    with (INTERIM / "alphamissense_brca1.tsv").open(encoding="utf-8") as fh:
        am = {r["id"]: r for r in csv.DictReader(fh, delimiter="\t")}
    clinvar: dict[str, list[dict]] = defaultdict(list)
    for r in read_json(INTERIM / "clinvar_brca1.json"):
        clinvar[r["id"]].append(r)
    gnomad = {r["id"]: r for r in read_json(INTERIM / "gnomad_brca1.json")}

    stats: Counter = Counter()
    issues: list[str] = []
    out: list[dict] = []
    for name, g in positions(tx):
        ref_g = tx.genome_base(g)
        for alt_g in BASES:
            if alt_g == ref_g:
                continue
            ref_tx, alt_tx = (ref_g.translate(COMP), alt_g.translate(COMP)) if tx.strand == -1 else (ref_g, alt_g)
            m = tx.map_c(f"c.{name}{ref_tx}>{alt_tx}")
            vid = variant_key(m.pos, m.ref, m.alt)
            if (m.pos, m.ref, m.alt) != (g, ref_g, alt_g):
                issues.append(f"{m.hgvs_c}: mapped back to {vid}, expected {g}")
                continue
            stats["listed"] += 1
            if vid in tested:
                stats["skipped_already_tested"] += 1
                continue
            a = am.get(vid)
            if a and m.vtype == "missense" and a["protein_variant"] != p_to_one_letter(m.hgvs_p):
                issues.append(f"{vid}: AlphaMissense protein {a['protein_variant']} != ours {m.hgvs_p}")
                a = None
            if a and m.vtype != "missense":
                issues.append(f"{vid}: AlphaMissense row for a {m.vtype} variant")
                a = None
            if m.vtype == "missense" and not a:
                stats["missense_without_am"] += 1
            cv = clinvar.get(vid, [])
            rec = {
                "id": vid,
                "hgvs_c": "NM_007294.4:" + m.hgvs_c,
                "hgvs_p": ("NP_009225.1:" + m.hgvs_p) if m.hgvs_p else None,
                "consequence": m.so_term,
                "type": m.vtype,
                "exon": m.exon,
                "legacy_exon": m.legacy_exon,
                "splice_region": m.splice_region,
                "aa_pos": m.aa_pos,
                "split": "open",
                "am": {"score": round(float(a["am_score"]), 4), "class": a["am_class"]} if a else None,
                "clinvar": clinvar_view(cv[0] if cv else None),
                "gnomad": gnomad_view(gnomad.get(vid)),
                "sge": None,
            }
            stats[f"type_{m.vtype}"] += 1
            stats["in_sge_exons" if m.exon in sge_exons else "outside_sge_exons"] += 1
            if rec["clinvar"]:
                stats["clinvar_record"] += 1
            if rec["gnomad"]:
                stats["gnomad_record"] += 1
            out.append(rec)

    if issues:
        for i in issues[:20]:
            log(f"  ISSUE {i}")
        raise SystemExit(f"{len(issues)} mapping/join issue(s); nothing written")
    if stats["skipped_already_tested"] != len(tested):
        # Not an error by itself (SGE also has UTR variants outside this scope), but report it.
        log(f"  note: {len(tested) - stats['skipped_already_tested']} SGE variants are outside this file's scope (e.g. 5' UTR)")

    out.sort(key=lambda r: (r["exon"], r["id"]))
    meta = {
        "gene": "BRCA1", "assembly": "GRCh38", "transcript": pub["meta"]["transcript"], "built": now_iso(),
        "scope": f"every SNV in the CDS and within {INTRON_WINDOW} bases of each exon-intron junction, minus the variants already in the SGE data",
        "split": "open (no lab result exists in Foresay for these variants)",
        "sge_exons": sge_exons, "test_exons": test_exons,
        "inputs": {
            "variants_public.json": sha256_file(OUT / "variants_public.json"),
            "alphamissense_brca1.tsv": sha256_file(INTERIM / "alphamissense_brca1.tsv"),
            "clinvar_brca1.json": sha256_file(INTERIM / "clinvar_brca1.json"),
            "gnomad_brca1.json": sha256_file(INTERIM / "gnomad_brca1.json"),
            "reference": read_json(RAW / "ensembl" / "transcript.json")["transcript"],
        },
        "stats": dict(sorted(stats.items())),
    }
    return meta, out


def main() -> dict:
    meta, out = build()
    if any(from_row(to_row(r)) != r for r in out):
        raise SystemExit("compact row round trip failed; nothing written")
    p = write_json(OUT / "variants_open.json", {"meta": meta, "columns": COLUMNS, "rows": [to_row(r) for r in out]}, compact=True)
    log(f"  {meta['stats']}")
    log(f"  wrote {p.relative_to(OUT.parent.parent)} ({p.stat().st_size / 1024:.0f} KB, {len(out)} variants)")
    return meta


if __name__ == "__main__":
    main()
