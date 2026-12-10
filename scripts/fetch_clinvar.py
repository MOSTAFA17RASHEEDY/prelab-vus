"""Step 5: ClinVar BRCA1 (GRCh38) records.

License: NCBI places no restrictions (docs/LICENSES.md row 3).

Default (fast): NCBI's weekly GRCh38 VCF (`vcf_GRCh38/clinvar.vcf.gz`) is
position-sorted BGZF, so we read only the BRCA1 region with HTTP Range requests
(scripts/bgzf.py) and keep records whose GENEINFO includes BRCA1.

`--summary`: the plan's original source, the monthly `variant_summary.txt.gz`
(460 MB). It must be downloaded in full (it is sorted by ID, not position).
In Phase 1 that ran at ~0.06 MB/s (about 2 hours), so it is opt-in.

Both are the same ClinVar data. The VCF has no NumberSubmitters/LastEvaluated
columns. Instead we count the contributing submissions (SCV accessions in
CLNSIGSCV).

We keep the raw review-status text. The review-status -> star mapping is NOT
applied here: it is TODO(verify) in docs/SOURCES.md §7.
"""
from __future__ import annotations

import sys
import time
import urllib.request

from bgzf import parse_vcf_chr_pos, region_lines
from common import (CHROM, GENE, INTERIM, RAW, _request, download, gzip_lines, http_get, log, now_iso,
                    read_json, utf8_stdout, variant_key, write_json)

VCF_URL = "https://ftp.ncbi.nlm.nih.gov/pub/clinvar/vcf_GRCh38/clinvar.vcf.gz"
SUMMARY_URL = "https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited/variant_summary.txt.gz"
SUMMARY_COLS = [
    "AlleleID", "Type", "Name", "GeneSymbol", "ClinicalSignificance", "LastEvaluated",
    "PhenotypeList", "Assembly", "Chromosome", "ReviewStatus", "NumberSubmitters",
    "VariationID", "PositionVCF", "ReferenceAlleleVCF", "AlternateAlleleVCF",
]


def _clean(v: str) -> str:
    """VCF INFO uses '_' for spaces; restore the variant_summary wording."""
    return v.replace("_", " ")


def _from_vcf() -> tuple[list[dict], dict]:
    tx = read_json(RAW / "ensembl" / "transcript.json")
    lo, hi = tx["region"]["start"], tx["region"]["end"]
    with urllib.request.urlopen(_request(VCF_URL, headers={"Range": "bytes=0-0"}), timeout=60) as r:
        last_mod = r.headers.get("Last-Modified")
    md5_line = http_get(VCF_URL + ".md5").decode().strip()
    log(f"ClinVar: GRCh38 VCF region {CHROM}:{lo}-{hi} by BGZF range read ({md5_line.split('/')[-1]})")
    lines = region_lines(VCF_URL, CHROM, lo, hi, parse=parse_vcf_chr_pos)
    rows = []
    for ln in lines:
        chrom, pos, vid, ref, alt, _q, _f, info = ln.split("\t")[:8]
        kv = dict(x.split("=", 1) if "=" in x else (x, "") for x in info.split(";"))
        genes = [g.split(":")[0] for g in kv.get("GENEINFO", "").split("|")]
        if GENE not in genes or alt in (".", "") or "," in alt:
            continue
        rows.append({
            "id": variant_key(int(pos), ref, alt),
            "variation_id": vid,
            "allele_id": kv.get("ALLELEID"),
            "type": _clean(kv.get("CLNVC", "")),
            # Empty CLNSIG = no germline classification (e.g. somatic/oncogenicity-only records).
            "significance": _clean(kv.get("CLNSIG", "")) or None,
            "review_status": _clean(kv.get("CLNREVSTAT", "")).replace(", ", ",").replace(",", ", ") or None,
            "n_submissions": len([s for s in kv.get("CLNSIGSCV", "").split("|") if s]) or None,
            "conditions": _clean(kv.get("CLNDN", "")),
        })
    info = {"source": "vcf_GRCh38/clinvar.vcf.gz (BGZF range read)", "url": VCF_URL,
            "release_file": md5_line.split("/")[-1], "last_modified": last_mod,
            "region_lines": len(lines)}
    return rows, info


def _from_summary() -> tuple[list[dict], dict]:
    md5 = http_get(SUMMARY_URL + ".md5").decode().split()[0]
    dest = RAW / "clinvar" / "variant_summary.txt.gz"
    log(f"ClinVar: variant_summary.txt.gz full download (md5 {md5})")
    hdrs = download(SUMMARY_URL, dest, md5=md5)
    header, idx, rows = None, {}, []
    for line in gzip_lines(dest):
        if header is None:
            header = line.lstrip("#").split("\t")
            missing = [c for c in SUMMARY_COLS if c not in header]
            if missing:
                raise SystemExit(f"STOP: ClinVar columns changed, missing {missing}")
            idx = {c: header.index(c) for c in SUMMARY_COLS}
            continue
        f = line.split("\t")
        if f[idx["Assembly"]] != "GRCh38" or f[idx["Chromosome"]] != CHROM:
            continue
        if GENE not in f[idx["GeneSymbol"]].split(";"):
            continue
        rec = {c: f[idx[c]] for c in SUMMARY_COLS}
        pos, ref, alt = rec["PositionVCF"], rec["ReferenceAlleleVCF"], rec["AlternateAlleleVCF"]
        if pos in ("", "-1", "na") or ref in ("", "na") or alt in ("", "na"):
            continue
        rows.append({
            "id": variant_key(int(pos), ref, alt), "variation_id": rec["VariationID"],
            "allele_id": rec["AlleleID"], "type": rec["Type"],
            "significance": rec["ClinicalSignificance"], "review_status": rec["ReviewStatus"],
            "n_submissions": int(rec["NumberSubmitters"]) if rec["NumberSubmitters"].isdigit() else None,
            "conditions": rec["PhenotypeList"],
        })
    return rows, {"source": "tab_delimited/variant_summary.txt.gz", "url": SUMMARY_URL, "md5": md5,
                  "last_modified": hdrs.get("Last-Modified")}


def main(summary: bool = False) -> dict:
    utf8_stdout()
    t0 = time.time()
    rows, info = _from_summary() if summary else _from_vcf()
    if not rows:
        raise SystemExit("STOP: no BRCA1 ClinVar rows")
    INTERIM.mkdir(parents=True, exist_ok=True)
    write_json(INTERIM / "clinvar_brca1.json", rows)
    info |= {"retrieved": now_iso(), "brca1_grch38_rows": len(rows)}
    write_json(INTERIM / "clinvar_info.json", info)
    log(f"  kept {len(rows)} BRCA1 GRCh38 records in {time.time() - t0:.0f}s")
    return info


if __name__ == "__main__":
    main(summary="--summary" in sys.argv)
