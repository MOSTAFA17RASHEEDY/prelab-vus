"""Step 4: AlphaMissense (Cheng et al. 2023) BRCA1 rows from the official Zenodo record.

License: CC BY 4.0 (docs/LICENSES.md row 2), checked here from the Zenodo API.

Default (fast): the hg38 file is BGZF, so we read only the BRCA1 region with
HTTP Range requests (scripts/bgzf.py). Each block's CRC32 is checked. The
result is checked for completeness: every possible BRCA1 missense SNV (from our
own transcript model) must appear exactly once.

`--full`: download the whole 643 MB file (resumable, verified against Zenodo's
MD5) and filter locally. Slower; use it to cross-check the fast path.
"""
from __future__ import annotations

import csv
import sys
import time

from bgzf import parse_tsv_chr_pos, region_lines
from common import (INTERIM, RAW, download, gzip_lines, http_get_json, log, now_iso, read_json,
                    utf8_stdout, variant_key, write_json)
from transcript import Transcript

ZENODO_RECORD = "10813168"
FILE = "AlphaMissense_hg38.tsv.gz"
UNIPROT = "P38398"  # BRCA1
# Column order of the AlphaMissense hg38 file (its "#CHROM" header line; checked in --full mode).
COLUMNS = ["CHROM", "POS", "REF", "ALT", "genome", "uniprot_id", "transcript_id",
           "protein_variant", "am_pathogenicity", "am_class"]


def expected_missense(tx: Transcript) -> set[str]:
    """Every SNV in the BRCA1 CDS that changes one amino acid to another.

    Start-codon (Met1) changes are excluded: AlphaMissense does not score them
    (found in Phase 1: exactly the 9 Met1 SNVs are absent from the file)."""
    out = set()
    for n in range(1, tx.cds_len + 1):
        ref = tx.cds_seq[n - 1]
        for alt in "ACGT":
            if alt == ref:
                continue
            m = tx.map_c(f"c.{n}{ref}>{alt}")
            if m.vtype == "missense":
                out.add(variant_key(m.pos, m.ref, m.alt))
    return out


def main(full: bool = False) -> dict:
    utf8_stdout()
    rec = http_get_json(f"https://zenodo.org/api/records/{ZENODO_RECORD}")
    lic = ((rec.get("metadata") or {}).get("license") or {}).get("id")
    if lic != "cc-by-4.0":
        raise SystemExit(f"STOP: Zenodo license is now {lic!r}, not cc-by-4.0. Re-check docs/LICENSES.md.")
    fmeta = next((f for f in rec["files"] if f["key"] == FILE), None)
    if not fmeta:
        raise SystemExit(f"STOP: {FILE} is no longer in Zenodo record {ZENODO_RECORD}")
    md5 = fmeta["checksum"].removeprefix("md5:")
    url = fmeta["links"]["self"]
    tx = Transcript(RAW / "ensembl")
    lo, hi = sorted(e for ex in tx.exons for e in ex)[0], sorted(e for ex in tx.exons for e in ex)[-1]
    log(f"AlphaMissense: Zenodo {ZENODO_RECORD} (updated {rec.get('updated')}), license {lic}; "
        f"mode={'full download' if full else 'BGZF range read'} chr17:{lo}-{hi}")
    t0 = time.time()

    if full:
        dest = RAW / "alphamissense" / FILE
        download(url, dest, md5=md5)
        lines = []
        for line in gzip_lines(dest):
            if line.startswith("#CHROM") and line[1:].split("\t") != COLUMNS:
                raise SystemExit(f"STOP: AlphaMissense columns changed: {line}")
            if line.startswith("chr17\t"):
                p = int(line.split("\t", 2)[1])
                if lo <= p <= hi:
                    lines.append(line)
    else:
        lines = region_lines(url, "chr17", lo, hi, parse=parse_tsv_chr_pos)

    rows, transcripts = [], set()
    for line in lines:
        f = dict(zip(COLUMNS, line.split("\t")))
        if f["uniprot_id"] != UNIPROT:
            continue
        transcripts.add(f["transcript_id"])
        rows.append({
            "id": variant_key(int(f["POS"]), f["REF"], f["ALT"]),
            "protein_variant": f["protein_variant"],
            "am_score": float(f["am_pathogenicity"]),
            "am_class": f["am_class"],
            "transcript_id": f["transcript_id"],
        })
    if not rows:
        raise SystemExit("STOP: no BRCA1 rows found")

    got = [r["id"] for r in rows]
    exp = expected_missense(tx)
    completeness = {
        "expected_missense_snvs": len(exp), "rows": len(got), "unique": len(set(got)),
        "missing": len(exp - set(got)), "unexpected": len(set(got) - exp),
    }
    log(f"  completeness: {completeness}")
    if completeness["missing"] or completeness["unique"] != len(got):
        raise SystemExit(f"STOP: AlphaMissense extract incomplete or duplicated: {completeness}")

    INTERIM.mkdir(parents=True, exist_ok=True)
    with (INTERIM / "alphamissense_brca1.tsv").open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()), delimiter="\t")
        w.writeheader()
        w.writerows(rows)
    info = {
        "zenodo_record": ZENODO_RECORD, "zenodo_updated": rec.get("updated"),
        "publication_date": (rec.get("metadata") or {}).get("publication_date"),
        "license": lic, "file": FILE, "file_md5": md5, "mode": "full" if full else "bgzf-range",
        "retrieved": now_iso(), "brca1_rows": len(rows), "transcripts": sorted(transcripts),
        "completeness": completeness,
    }
    write_json(INTERIM / "alphamissense_info.json", info)
    log(f"  kept {len(rows)} BRCA1 rows (transcripts {sorted(transcripts)}) in {time.time() - t0:.0f}s")
    return info


if __name__ == "__main__":
    main(full="--full" in sys.argv)
