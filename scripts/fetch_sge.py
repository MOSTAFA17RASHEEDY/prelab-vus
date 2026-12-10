"""Step 1: download the BRCA1 SGE scores (Findlay et al. 2018) from MaveDB.

Source and license: docs/LICENSES.md row 1 (MaveDB urn:mavedb:00000097-0-2, CC0).
The script stops if the license field is no longer CC0, or if a newer score set
replaces this one.
"""
from __future__ import annotations

import csv
import io

from common import MAVEDB_SCORE_SET, RAW, http_get, http_get_json, log, now_iso, utf8_stdout, write_json

API = "https://api.mavedb.org/api/v1"


def main() -> dict:
    utf8_stdout()
    out_dir = RAW / "mavedb"
    out_dir.mkdir(parents=True, exist_ok=True)

    log(f"MaveDB: score set metadata {MAVEDB_SCORE_SET}")
    meta = http_get_json(f"{API}/score-sets/{MAVEDB_SCORE_SET}")
    lic = (meta.get("license") or {}).get("shortName")
    if lic != "CC0":
        raise SystemExit(f"STOP: MaveDB license is now {lic!r}, not CC0. Re-check docs/LICENSES.md.")
    if meta.get("supersedingScoreSet"):
        raise SystemExit(f"STOP: {MAVEDB_SCORE_SET} is replaced by {meta['supersedingScoreSet']}. Review it first.")
    write_json(out_dir / "score_set.json", meta)

    log("MaveDB: scores + MaveDB's own GRCh38 mapping (post-mapped HGVS)")
    csv_bytes = http_get(
        f"{API}/score-sets/{MAVEDB_SCORE_SET}/variants/data"
        "?include_post_mapped_hgvs=true&namespaces=scores&drop_na_columns=true"
    )
    (out_dir / "variants_data.csv").write_bytes(csv_bytes)
    rows = list(csv.DictReader(io.StringIO(csv_bytes.decode("utf-8"))))

    expected = meta.get("numVariants")
    if len(rows) != expected:
        raise SystemExit(f"STOP: got {len(rows)} rows, MaveDB says numVariants={expected}")

    info = {
        "urn": MAVEDB_SCORE_SET,
        "license": lic,
        "numVariants": expected,
        "modificationDate": meta.get("modificationDate"),
        "retrieved": now_iso(),
        "rows": len(rows),
        "mapped_by_mavedb": sum(1 for r in rows if r.get("mavedb.post_mapped_hgvs_g") not in (None, "", "NA")),
    }
    write_json(out_dir / "retrieval.json", info)
    log(f"  {info['rows']} variants, {info['mapped_by_mavedb']} with a MaveDB GRCh38 mapping")
    return info


if __name__ == "__main__":
    main()
