"""Step 3: map every SGE variant to GRCh38 and annotate its consequence.

The plan expected hg19 coordinates that need liftover. MaveDB now gives
NM_007294.3 c. notation, and maps exonic and 5'UTR variants to GRCh38 itself,
but not intronic ones. So we map all of them with our own transcript model
(transcript.py), then:
  1. check every reference base against GRCh38,
  2. require exact agreement with MaveDB's mapping wherever MaveDB has one,
  3. require our protein change to agree with MaveDB's HGVS p.
Any disagreement is logged and the variant is dropped. Nothing is silently fixed.

SGE classes come from the investigator-provided thresholds stored in the MaveDB
record (calibration titled "Investigator-provided functional classes", sourced
to PubMed 30209399). The cut-offs are read from the record, not typed in here.
See docs/SOURCES.md §3.
"""
from __future__ import annotations

import csv
import re
from collections import Counter

from common import INTERIM, OUT, RAW, log, read_json, utf8_stdout, variant_key, write_json
from transcript import MappingError, Transcript

G_RE = re.compile(r"^NC_000017\.11:g\.(\d+)([ACGT])>([ACGT])$")
CLASS_CODES = {"Functional": "FUNC", "Intermediate": "INT", "Non-functional": "LOF"}


def load_sge_thresholds(score_set: dict) -> list[dict]:
    cal = [c for c in score_set["scoreCalibrations"] if c["title"] == "Investigator-provided functional classes"]
    if len(cal) != 1:
        raise SystemExit("STOP: investigator-provided calibration not found in the MaveDB record")
    srcs = {s.get("identifier") for s in cal[0].get("thresholdSources") or []}
    if "30209399" not in srcs:
        raise SystemExit("STOP: investigator thresholds are no longer sourced to Findlay 2018 (PMID 30209399)")
    out = []
    for f in cal[0]["functionalClassifications"]:
        lo, hi = f["range"]
        out.append({
            "code": CLASS_CODES[f["label"]], "lo": lo, "hi": hi,
            "lo_incl": f["inclusiveLowerBound"], "hi_incl": f["inclusiveUpperBound"],
            "mavedb_count": f.get("variantCount"),
        })
    return out


def export_sge_classes(score_set: dict, thresholds: list[dict]) -> None:
    """Small committed copy of the class cut-offs for the web score chart (Phase 7).
    Values come from the MaveDB record, never typed by hand."""
    write_json(OUT / "sge_classes.json", {
        "source": {
            "urn": score_set.get("urn"),
            "calibration": "Investigator-provided functional classes",
            "thresholdSources": "PubMed 30209399 (Findlay et al. 2018)",
        },
        "scale": "SGE function score (log2 scale); 0 = median synonymous; more negative = loss of function",
        "classes": [{k: t[k] for k in ("code", "lo", "hi", "lo_incl", "hi_incl")} for t in thresholds],
    })


def classify(score: float, thresholds: list[dict]) -> str:
    hits = []
    for t in thresholds:
        lo_ok = t["lo"] is None or (score >= t["lo"] if t["lo_incl"] else score > t["lo"])
        hi_ok = t["hi"] is None or (score <= t["hi"] if t["hi_incl"] else score < t["hi"])
        if lo_ok and hi_ok:
            hits.append(t["code"])
    if len(hits) != 1:
        raise MappingError(f"score {score} falls in {len(hits)} classes")
    return hits[0]


def same_protein_change(ours: str | None, mavedb: str) -> bool:
    if mavedb in ("", "NA"):
        return ours is None
    theirs = mavedb.split(":", 1)[1]
    if ours == theirs:
        return True
    # notation differences that mean the same change
    if ours == "p.Met1?" and theirs.startswith("p.Met1"):
        return True
    if ours and ours.startswith("p.Ter") and theirs.startswith("p.Ter"):
        return ours[:9] == theirs[:9]
    return False


def main() -> dict:
    utf8_stdout()
    tx = Transcript(RAW / "ensembl")
    log(f"Transcript OK: CDS {tx.cds_len} nt -> {len(tx.protein) - 1} aa, {len(tx.exons)} exons")

    score_set = read_json(RAW / "mavedb" / "score_set.json")
    thresholds = load_sge_thresholds(score_set)
    export_sge_classes(score_set, thresholds)
    with (RAW / "mavedb" / "variants_data.csv").open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    records, failures = [], []
    checks = Counter()
    for r in rows:
        hgvs = r["hgvs_nt"]
        try:
            if not hgvs.startswith("NM_007294.3:"):
                raise MappingError(f"unexpected transcript in {hgvs}")
            m = tx.map_c(hgvs.split(":", 1)[1])
            mg = r.get("mavedb.post_mapped_hgvs_g", "NA")
            if mg not in ("", "NA"):
                gm = G_RE.match(mg)
                if not gm or (int(gm[1]), gm[2], gm[3]) != (m.pos, m.ref, m.alt):
                    raise MappingError(f"disagrees with MaveDB mapping {mg} (ours {m.pos}{m.ref}>{m.alt})")
                checks["agree_with_mavedb_g"] += 1
                if not same_protein_change(m.hgvs_p, r.get("mavedb.post_mapped_hgvs_p", "NA")):
                    raise MappingError(f"protein change {m.hgvs_p} disagrees with MaveDB {r.get('mavedb.post_mapped_hgvs_p')}")
                checks["agree_with_mavedb_p"] += 1
            else:
                checks["mapped_only_by_us"] += 1
            score = float(r["scores.score"])
            records.append({
                "id": variant_key(m.pos, m.ref, m.alt),
                "pos": m.pos, "ref": m.ref, "alt": m.alt,
                "hgvs_c": m.hgvs_c, "hgvs_p": m.hgvs_p,
                "so_term": m.so_term, "type": m.vtype,
                "exon": m.exon, "legacy_exon": m.legacy_exon,
                "splice_region": m.splice_region, "aa_pos": m.aa_pos,
                "sge_score": round(score, 4),
                "sge_class": classify(score, thresholds),
                "mavedb_accession": r["accession"],
            })
        except (MappingError, ValueError) as e:
            failures.append({"hgvs": hgvs, "accession": r["accession"], "error": str(e)})

    dup = [k for k, v in Counter(x["id"] for x in records).items() if v > 1]
    if dup:
        raise SystemExit(f"STOP: duplicate GRCh38 keys: {dup[:5]}")

    # Our class counts must match the counts MaveDB reports for the same thresholds.
    ours = Counter(x["sge_class"] for x in records)
    class_check = {t["code"]: {"ours": ours.get(t["code"], 0), "mavedb": t["mavedb_count"]} for t in thresholds}

    INTERIM.mkdir(parents=True, exist_ok=True)
    write_json(INTERIM / "sge_grch38.json", records)
    write_json(INTERIM / "sge_mapping_failures.json", failures)
    summary = {
        "input": len(rows), "mapped": len(records), "failed": len(failures),
        "checks": dict(checks), "class_counts_vs_mavedb": class_check,
        "types": dict(Counter(x["type"] for x in records).most_common()),
        "thresholds": thresholds,
    }
    write_json(INTERIM / "sge_summary.json", summary)
    log(f"  mapped {len(records)}/{len(rows)}; failures {len(failures)}; checks {dict(checks)}")
    log(f"  classes ours vs MaveDB: {class_check}")
    return summary


if __name__ == "__main__":
    main()
