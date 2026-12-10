"""Step 6: gnomAD v4 allele frequencies for BRCA1 (GRCh38), one GraphQL gene query.

License: CC0 for primary data (docs/LICENSES.md row 4). We take only allele
counts and numbers (overall and the Middle Eastern group `mid`) plus the
filtering allele frequency (FAF95 max). We take no SpliceAI or other
annotations. One request per build, so the API rate limit is respected.

Frequencies come from the `joint` (exomes + genomes) data. When `joint` is
missing we sum the exome and genome counts ourselves.
"""
from __future__ import annotations

from common import GENE, INTERIM, http_post_json, log, now_iso, utf8_stdout, variant_key, write_json

API = "https://gnomad.broadinstitute.org/api"
DATASET = "gnomad_r4"
QUERY = """
query ($gene: String!) {
  gene(gene_symbol: $gene, reference_genome: GRCh38) {
    gene_id
    variants(dataset: %s) {
      variant_id pos ref alt consequence hgvsc
      exome  { ac an filters populations { id ac an } }
      genome { ac an filters populations { id ac an } }
      joint  { ac an filters populations { id ac an } fafmax { faf95_max faf95_max_gen_anc } }
    }
  }
}
""" % DATASET


def _pop(block: dict | None, pop: str) -> tuple[int, int]:
    if not block:
        return 0, 0
    for p in block.get("populations") or []:
        if p["id"] == pop:
            return p["ac"] or 0, p["an"] or 0
    return 0, 0


def main() -> dict:
    utf8_stdout()
    log(f"gnomAD: GraphQL gene query {GENE} ({DATASET}) ...")
    res = http_post_json(API, {"query": QUERY, "variables": {"gene": GENE}})
    if res.get("errors"):
        raise SystemExit(f"STOP: gnomAD API errors: {res['errors'][:2]}")
    variants = res["data"]["gene"]["variants"]

    rows = []
    for v in variants:
        if len(v["ref"]) != 1 or len(v["alt"]) != 1:
            continue  # SGE has SNVs only; keep the file small
        j = v.get("joint")
        if j and j.get("an"):
            ac, an = j["ac"], j["an"]
            mac, man = _pop(j, "mid")
            filters = j.get("filters") or []
        else:
            ac = sum((b or {}).get("ac") or 0 for b in (v.get("exome"), v.get("genome")))
            an = sum((b or {}).get("an") or 0 for b in (v.get("exome"), v.get("genome")))
            e, g = _pop(v.get("exome"), "mid"), _pop(v.get("genome"), "mid")
            mac, man = e[0] + g[0], e[1] + g[1]
            filters = sorted(set((v.get("exome") or {}).get("filters") or []) | set((v.get("genome") or {}).get("filters") or []))
        faf = (j or {}).get("fafmax") or {}
        rows.append({
            "id": variant_key(v["pos"], v["ref"], v["alt"]),
            "hgvsc": v.get("hgvsc"),
            "consequence": v.get("consequence"),
            "ac": ac, "an": an, "af": (ac / an) if an else None,
            "ac_mid": mac, "an_mid": man, "af_mid": (mac / man) if man else None,
            "faf95_max": faf.get("faf95_max"), "faf95_max_group": faf.get("faf95_max_gen_anc"),
            "filters": filters,
            "in_exomes": v.get("exome") is not None, "in_genomes": v.get("genome") is not None,
        })
    INTERIM.mkdir(parents=True, exist_ok=True)
    write_json(INTERIM / "gnomad_brca1.json", rows)
    info = {"dataset": DATASET, "gene_id": res["data"]["gene"]["gene_id"], "retrieved": now_iso(),
            "variants_returned": len(variants), "snvs_kept": len(rows)}
    write_json(INTERIM / "gnomad_info.json", info)
    log(f"  {len(variants)} variants returned; kept {len(rows)} SNVs")
    return info


if __name__ == "__main__":
    main()
