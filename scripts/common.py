"""Shared helpers for the offline data build (stdlib only, no installs).

Run every script from the repo root, e.g. `python scripts/build_data.py`.
Downloads go to data/ (gitignored). Only small derived JSON goes to server/data/.
"""
from __future__ import annotations

import gzip
import hashlib
import json
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"          # downloaded files (never committed)
INTERIM = ROOT / "data" / "interim"  # per-source filtered tables (never committed)
OUT = ROOT / "server" / "data"       # small derived JSON (committed)

# Generic client name: no personal details are sent to any service.
USER_AGENT = "Foresay-databuild/0.1 (non-commercial research prototype)"

GENE = "BRCA1"
CHROM = "17"
ASSEMBLY = "GRCh38"
# MANE Select transcript for BRCA1 (Ensembl ENST00000357654 = RefSeq NM_007294.4).
# MaveDB maps the SGE data on NM_007294.3. The CDS is the same; this is
# checked in map_sge.py against MaveDB's own genomic mapping.
ENSEMBL_TRANSCRIPT = "ENST00000357654"
MAVEDB_SCORE_SET = "urn:mavedb:00000097-0-2"


def utf8_stdout() -> None:
    """Windows consoles default to cp1252 and crash on characters like the minus sign."""
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
        except AttributeError:
            pass


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def log(msg: str) -> None:
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}", flush=True)


def _request(url: str, data: bytes | None = None, headers: dict[str, str] | None = None) -> urllib.request.Request:
    h = {"User-Agent": USER_AGENT}
    if headers:
        h.update(headers)
    return urllib.request.Request(url, data=data, headers=h)


def http_get(url: str, *, headers: dict[str, str] | None = None, timeout: int = 300, retries: int = 3) -> bytes:
    last: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            with urllib.request.urlopen(_request(url, headers=headers), timeout=timeout) as r:
                return r.read()
        except (urllib.error.URLError, TimeoutError) as e:
            last = e
            log(f"  GET failed ({attempt}/{retries}): {url} -> {e}")
            time.sleep(2 * attempt)
    raise RuntimeError(f"GET failed after {retries} tries: {url}") from last


def http_get_json(url: str, **kw: Any) -> Any:
    return json.loads(http_get(url, headers={"Accept": "application/json", "Content-Type": "application/json"}, **kw))


def http_post_json(url: str, payload: Any, *, timeout: int = 300, retries: int = 3) -> Any:
    body = json.dumps(payload).encode()
    last: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            req = _request(url, data=body, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read())
        except (urllib.error.URLError, TimeoutError) as e:
            last = e
            log(f"  POST failed ({attempt}/{retries}): {url} -> {e}")
            time.sleep(5 * attempt)  # be gentle with rate limits
    raise RuntimeError(f"POST failed after {retries} tries: {url}") from last


def download(url: str, dest: Path, *, md5: str | None = None, retries: int = 20, timeout: int = 120) -> dict[str, str]:
    """Download a large file to dest with HTTP Range resume (long downloads drop).

    If md5 is given, the finished file must match it. If dest already exists
    and matches (or no md5 is given and a .done marker exists), it is reused.
    Returns the final response headers (stored next to the file as .headers.json).
    """
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_suffix(dest.suffix + ".part")
    meta_path = dest.with_suffix(dest.suffix + ".headers.json")
    if dest.exists() and (md5 is None or md5_file(dest) == md5) and meta_path.exists():
        log(f"  cached: {dest.relative_to(ROOT)}")
        return read_json(meta_path)
    headers: dict[str, str] = {}
    total: int | None = None
    for attempt in range(1, retries + 1):
        have = part.stat().st_size if part.exists() else 0
        if total is not None and have >= total:
            break
        req = _request(url, headers={"Range": f"bytes={have}-"} if have else None)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                headers = {k: v for k, v in r.headers.items()}
                if have and r.status != 206:
                    log("  server ignored Range; restarting from zero")
                    have = 0
                    part.unlink(missing_ok=True)
                cr = headers.get("Content-Range")  # "bytes start-end/total"
                if cr and "/" in cr:
                    total = int(cr.rsplit("/", 1)[1])
                elif headers.get("Content-Length"):
                    total = have + int(headers["Content-Length"])
                last_report = time.time()
                with part.open("ab") as f:
                    while chunk := r.read(1 << 20):
                        f.write(chunk)
                        if time.time() - last_report > 30:
                            done = part.stat().st_size
                            log(f"  {done / 1e6:,.0f} / {(total or 0) / 1e6:,.0f} MB")
                            last_report = time.time()
            if total is None or part.stat().st_size >= total:
                break
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
            log(f"  download interrupted ({attempt}/{retries}) at {part.stat().st_size if part.exists() else 0:,} bytes: {e}")
            time.sleep(min(30, 3 * attempt))
    else:
        raise RuntimeError(f"download did not finish after {retries} attempts: {url}")
    if total is not None and part.stat().st_size != total:
        raise RuntimeError(f"size mismatch for {url}: {part.stat().st_size} != {total}")
    if md5 is not None:
        got = md5_file(part)
        if got != md5:
            part.unlink()
            raise RuntimeError(f"MD5 mismatch for {url}: {got} != {md5} (partial file removed)")
    part.replace(dest)
    write_json(meta_path, headers)
    return headers


def md5_file(path: Path) -> str:
    h = hashlib.md5()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def gzip_lines(path: Path) -> Iterator[str]:
    with gzip.open(path, "rt", encoding="utf-8", newline="") as f:
        for raw in f:
            yield raw.rstrip("\r\n")


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, obj: Any, *, compact: bool = False) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    if compact:
        text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=False)
    else:
        text = json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=False)
    path.write_text(text + "\n", encoding="utf-8", newline="\n")
    return path


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def variant_key(pos: int, ref: str, alt: str) -> str:
    """The join key used everywhere: GRCh38 chr:pos:ref:alt, forward strand."""
    return f"{CHROM}:{pos}:{ref}:{alt}"
