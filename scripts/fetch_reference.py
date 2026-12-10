"""Step 2: BRCA1 transcript structure and GRCh38 reference sequence from Ensembl REST.

The MANE Select transcript (ENST00000357654) gives exon coordinates and the
CDS start and end. The forward-strand reference sequence lets us check the
reference base of every variant. Ensembl data is released without
restrictions (docs/LICENSES.md).
"""
from __future__ import annotations

from common import ENSEMBL_TRANSCRIPT, RAW, http_get_json, log, now_iso, utf8_stdout, write_json

REST = "https://rest.ensembl.org"
PAD = 500  # bp of flank around the transcript, enough for the intronic SGE variants


def main() -> dict:
    utf8_stdout()
    out_dir = RAW / "ensembl"
    out_dir.mkdir(parents=True, exist_ok=True)

    log(f"Ensembl: transcript {ENSEMBL_TRANSCRIPT}")
    tx = http_get_json(f"{REST}/lookup/id/{ENSEMBL_TRANSCRIPT}?expand=1;utr=1")
    if tx.get("assembly_name") != "GRCh38":
        raise SystemExit(f"STOP: Ensembl returned assembly {tx.get('assembly_name')}")
    start, end = tx["start"] - PAD, tx["end"] + PAD
    region = f"{tx['seq_region_name']}:{start}..{end}:1"

    log(f"Ensembl: forward-strand sequence {region} ({end - start + 1} bp)")
    seq = http_get_json(f"{REST}/sequence/region/human/{region}?coord_system_version=GRCh38")
    if len(seq["seq"]) != end - start + 1:
        raise SystemExit("STOP: sequence length does not match the region")

    info = {
        "transcript": f"{tx['id']}.{tx['version']}",
        "gene": tx.get("display_name"),
        "strand": tx["strand"],
        "exons": sorted(
            ({"id": e["id"], "start": e["start"], "end": e["end"]} for e in tx["Exon"]),
            key=lambda e: -e["start"] if tx["strand"] == -1 else e["start"],
        ),
        "cds_genomic": {"start": tx["Translation"]["start"], "end": tx["Translation"]["end"]},
        "protein": {"id": tx["Translation"]["id"], "length": tx["Translation"]["length"]},
        "region": {"chrom": tx["seq_region_name"], "start": start, "end": end},
        "retrieved": now_iso(),
    }
    write_json(out_dir / "transcript.json", info)
    (out_dir / "region.seq").write_text(seq["seq"].upper(), encoding="ascii")
    log(f"  {len(info['exons'])} exons, protein length {info['protein']['length']} aa")
    return info


if __name__ == "__main__":
    main()
