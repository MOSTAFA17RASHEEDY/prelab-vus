"""Step 7: join SGE + AlphaMissense + ClinVar + gnomAD on GRCh38 chr:pos:ref:alt,
split train/test by exon blocks, and write the small committed JSON files.

Outputs (server/data/):
  variants_public.json  every SGE variant with public annotations. SGE labels
                        are included for TRAIN variants only; test variants
                        have "sge": null.
  test_labels.json      the sealed "hidden lab results" (SGE score + class for
                        test variants). Only Phase 3 evaluation and /api/reveal
                        may read it.
  manifest.json         sources, versions, retrieval times, split rule, and
                        SHA-256 of each output.

Split rule (fixed before any label was used; it reads exon order only, never labels):
  Take the 13 exons the SGE assay covers, in transcript order. Hold out every
  third exon starting from the second (indices 1, 4, 7, 10). Each exon is one
  block: its exonic variants plus the intronic variants anchored to it. Whole
  blocks go to one side, so neighbouring positions never sit on both sides.
"""
from __future__ import annotations

import csv
import json
from collections import Counter, defaultdict

from common import INTERIM, OUT, RAW, log, now_iso, read_json, sha256_file, utf8_stdout, write_json

TEST_EVERY = 3
TEST_OFFSET = 1
ONE = {"Ala": "A", "Arg": "R", "Asn": "N", "Asp": "D", "Cys": "C", "Gln": "Q", "Glu": "E", "Gly": "G",
       "His": "H", "Ile": "I", "Leu": "L", "Lys": "K", "Met": "M", "Phe": "F", "Pro": "P", "Ser": "S",
       "Thr": "T", "Trp": "W", "Tyr": "Y", "Val": "V"}


def p_to_one_letter(hgvs_p: str) -> str:
    # "p.Ile1855Met" -> "I1855M"
    s = hgvs_p[2:]
    return ONE[s[:3]] + s[3:-3] + ONE[s[-3:]]


def main() -> dict:
    utf8_stdout()
    sge = read_json(INTERIM / "sge_grch38.json")
    with (INTERIM / "alphamissense_brca1.tsv").open(encoding="utf-8") as fh:
        am = {r["id"]: r for r in csv.DictReader(fh, delimiter="\t")}
    clinvar_rows = read_json(INTERIM / "clinvar_brca1.json")
    gnomad = {r["id"]: r for r in read_json(INTERIM / "gnomad_brca1.json")}

    clinvar: dict[str, list[dict]] = defaultdict(list)
    for r in clinvar_rows:
        clinvar[r["id"]].append(r)

    # ---- split by exon blocks ------------------------------------------------
    exons = sorted({v["exon"] for v in sge})
    test_exons = [e for i, e in enumerate(exons) if i % TEST_EVERY == TEST_OFFSET]
    log(f"SGE exons (MANE numbering): {exons}; test exons: {test_exons}")

    issues: list[dict] = []
    notes: list[dict] = []
    public, labels = [], {}
    stats = Counter()
    for v in sge:
        split = "test" if v["exon"] in test_exons else "train"
        a = am.get(v["id"])
        if a:
            stats["am_joined"] += 1
            if v["type"] != "missense":
                issues.append({"id": v["id"], "issue": f"AlphaMissense row for a {v['type']} variant"})
            elif a["protein_variant"] != p_to_one_letter(v["hgvs_p"]):
                issues.append({"id": v["id"], "issue": f"AM protein {a['protein_variant']} != ours {v['hgvs_p']}"})
                a = None
            else:
                stats["am_protein_agree"] += 1
        elif v["type"] == "missense":
            stats["missense_without_am"] += 1

        cv = clinvar.get(v["id"], [])
        if len(cv) > 1:
            stats["clinvar_multi_rows"] += 1
        c = cv[0] if cv else None
        if c:
            stats["clinvar_record"] += 1
            if c["significance"]:
                stats["clinvar_classified"] += 1

        g = gnomad.get(v["id"])
        if g:
            stats["gnomad_joined"] += 1
            ours = v["hgvs_c"]
            theirs = g.get("hgvsc") or ""
            if theirs and theirs != ours:
                # Not an error: gnomAD's hgvsc names the transcript of the most severe
                # consequence, which for these is another BRCA1 isoform (e.g. the
                # exon-11-skipping one). The join key (GRCh38 position) is the same.
                notes.append({"id": v["id"], "note": f"gnomAD hgvsc {theirs} is on another isoform; ours (MANE) {ours}"})
                stats["gnomad_hgvsc_other_isoform"] += 1
            elif theirs:
                stats["gnomad_hgvsc_agree"] += 1

        rec = {
            "id": v["id"],
            "hgvs_c": "NM_007294.4:" + v["hgvs_c"],
            "hgvs_p": ("NP_009225.1:" + v["hgvs_p"]) if v["hgvs_p"] else None,
            "consequence": v["so_term"],
            "type": v["type"],
            "exon": v["exon"],
            "legacy_exon": v["legacy_exon"],
            "splice_region": v["splice_region"],
            "aa_pos": v["aa_pos"],
            "split": split,
            "am": {"score": round(float(a["am_score"]), 4), "class": a["am_class"]} if a else None,
            "clinvar": {
                "variation_id": c["variation_id"],
                # None = a ClinVar record with no germline classification
                # (seen for single submissions with no classification at all).
                "significance": c["significance"],
                "review_status": c["review_status"],
                "n_submissions": c["n_submissions"],
                "conditions": sorted({x for x in c["conditions"].split("|") if x and x != "not provided"})[:5],
            } if c else None,
            "gnomad": {
                "ac": g["ac"], "an": g["an"],
                "af": float(f"{g['af']:.4g}") if g["af"] is not None else None,
                "ac_mid": g["ac_mid"], "an_mid": g["an_mid"],
                "af_mid": float(f"{g['af_mid']:.4g}") if g["af_mid"] is not None else None,
                "faf95_max": float(f"{g['faf95_max']:.4g}") if g["faf95_max"] is not None else None,
                "filters": g["filters"],
            } if g else None,
            "sge": None,
        }
        sge_label = {"score": v["sge_score"], "class": v["sge_class"]}
        if split == "train":
            rec["sge"] = sge_label
        else:
            labels[v["id"]] = sge_label
        public.append(rec)
        stats[f"{split}_total"] += 1

    public.sort(key=lambda r: (r["exon"], r["id"]))
    split_meta = {
        "rule": f"exon blocks; SGE exons in transcript order; test = every {TEST_EVERY}rd exon starting at index {TEST_OFFSET}",
        "sge_exons": exons, "test_exons": test_exons,
        "train_exons": [e for e in exons if e not in test_exons],
        "train": stats["train_total"], "test": stats["test_total"],
    }

    OUT.mkdir(parents=True, exist_ok=True)
    common_meta = {"gene": "BRCA1", "assembly": "GRCh38", "transcript": "ENST00000357654 / NM_007294.4 (MANE Select)",
                   "built": now_iso(), "split": split_meta}
    p_pub = write_json(OUT / "variants_public.json", {"meta": common_meta, "variants": public}, compact=True)
    p_lab = write_json(OUT / "test_labels.json", {
        "meta": {**common_meta, "note": "Sealed hidden lab results. Read only by Phase 3 evaluation (after the seal commit) and /api/reveal."},
        "labels": dict(sorted(labels.items())),
    }, compact=True)

    sources = {
        "sge": {**read_json(RAW / "mavedb" / "retrieval.json"), "citation": "Findlay GM et al. Nature 2018;562:217-222"},
        "reference": {k: v for k, v in read_json(RAW / "ensembl" / "transcript.json").items() if k in ("transcript", "retrieved", "cds_genomic")},
        "alphamissense": read_json(INTERIM / "alphamissense_info.json"),
        "clinvar": read_json(INTERIM / "clinvar_info.json"),
        "gnomad": read_json(INTERIM / "gnomad_info.json"),
    }
    write_json(INTERIM / "join_issues.json", issues)
    write_json(INTERIM / "join_notes.json", notes)
    manifest = {
        "built": common_meta["built"], "sources": sources, "split": split_meta,
        "join": dict(stats), "issues": len(issues), "notes": len(notes),
        "outputs": {
            p.name: {"bytes": p.stat().st_size, "sha256": sha256_file(p)} for p in (p_pub, p_lab)
        },
    }
    write_json(OUT / "manifest.json", manifest)
    log(f"  join stats: {dict(stats)}; issues: {len(issues)}")
    for p in (p_pub, p_lab):
        log(f"  wrote {p.relative_to(OUT.parent.parent)} ({p.stat().st_size / 1024:.0f} KB)")
    return manifest


if __name__ == "__main__":
    main()
