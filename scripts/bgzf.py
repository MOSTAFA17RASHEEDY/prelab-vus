"""Read one genomic region from a remote, position-sorted BGZF (.tsv.gz / .vcf.gz)
file with HTTP Range requests, without downloading the whole file.

Why: AlphaMissense_hg38.tsv.gz is 643 MB, and on a slow link the full
download takes about an hour. The file is BGZF (block-gzip), so each ~64 KB block
decompresses on its own. We binary-search byte offsets to the region and read
only those blocks. Every block's CRC32 and length are checked, so corruption
cannot pass silently.
"""
from __future__ import annotations

import re
import struct
import urllib.request
import zlib
from typing import Callable, Iterator

from common import _request, log

BGZF_MAGIC = b"\x1f\x8b\x08\x04"
MAX_BLOCK = 65536
_NAT = {str(i): i for i in range(1, 23)} | {"X": 23, "Y": 24, "M": 25, "MT": 25}
NATURAL = _NAT | {f"chr{k}": v for k, v in _NAT.items()}  # "17" and "chr17" styles


def range_get(url: str, start: int, length: int, timeout: int = 120) -> bytes:
    req = _request(url, headers={"Range": f"bytes={start}-{start + length - 1}"})
    for attempt in range(1, 6):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                if r.status != 206 and start != 0:
                    raise RuntimeError(f"server ignored Range (status {r.status})")
                return r.read()
        except (OSError, TimeoutError) as e:
            log(f"  range GET retry {attempt}/5 at {start}: {e}")
    raise RuntimeError(f"range GET failed at {start}")


def remote_size(url: str) -> int:
    req = _request(url, headers={"Range": "bytes=0-0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        cr = r.headers.get("Content-Range")
        if not cr:
            raise RuntimeError("no Content-Range: server does not support ranges")
        return int(cr.rsplit("/", 1)[1])


def _block_at(buf: bytes, i: int) -> tuple[int, bytes] | None:
    """If a valid BGZF block starts at buf[i], return (block_size, data)."""
    if buf[i:i + 4] != BGZF_MAGIC or len(buf) < i + 18:
        return None
    xlen = struct.unpack_from("<H", buf, i + 10)[0]
    if xlen != 6 or buf[i + 12:i + 14] != b"BC" or struct.unpack_from("<H", buf, i + 14)[0] != 2:
        return None
    size = struct.unpack_from("<H", buf, i + 16)[0] + 1
    if len(buf) < i + size:
        return None
    try:
        data = zlib.decompressobj(-15).decompress(buf[i + 18:i + size - 8])
    except zlib.error:
        return None
    crc, isize = struct.unpack_from("<II", buf, i + size - 8)
    if zlib.crc32(data) != crc or len(data) != isize:
        return None
    return size, data


def _first_block(buf: bytes) -> tuple[int, int, bytes]:
    """Find the first real block in buf (a validated block that the next block follows)."""
    i = 0
    while True:
        i = buf.find(BGZF_MAGIC, i)
        if i < 0:
            raise RuntimeError("no BGZF block found in range")
        b = _block_at(buf, i)
        if b and (len(buf) < i + b[0] + 4 or buf[i + b[0]:i + b[0] + 4] == BGZF_MAGIC):
            return i, b[0], b[1]
        i += 1


def _iter_blocks(url: str, offset: int, chunk: int = 1 << 20) -> Iterator[bytes]:
    """Yield decompressed blocks from a known block start, fetching chunk by chunk."""
    buf = b""
    pos = offset
    while True:
        if len(buf) < MAX_BLOCK + 32:
            more = range_get(url, pos, chunk)
            pos += len(more)
            buf += more
            if not more:
                return
        b = _block_at(buf, 0)
        if b is None:
            if len(buf) < MAX_BLOCK + 32 and not more:
                return
            raise RuntimeError(f"invalid BGZF block at file offset {pos - len(buf)}")
        size, data = b
        if size == 28 and not data:  # BGZF EOF marker
            return
        yield data
        buf = buf[size:]


def region_lines(
    url: str, chrom: str, start: int, end: int, *, parse: Callable[[str], tuple[str, int] | None],
) -> list[str]:
    """Return all lines whose (chrom, pos) lie in [start, end].

    `parse(line)` -> (chrom, pos), or None for header/comment lines.
    Assumes the file is sorted by chromosome (natural or lexicographic order,
    detected from samples) and then by position.
    """
    size = remote_size(url)

    def key_order(c: str, mode: str) -> tuple:
        return (NATURAL.get(c, 99),) if mode == "natural" else (c,)

    def first_rec(off: int) -> tuple[int, str, int]:
        buf = range_get(url, off, 2 * MAX_BLOCK + 64)
        i, size_b, data = _first_block(buf)
        text = data
        nxt = _block_at(buf, i + size_b)
        if nxt:
            text += nxt[1]
        lines = text.decode("utf-8", "replace").split("\n")
        for ln in lines[1:-1]:  # skip a partial first line and a partial last line
            rec = parse(ln)
            if rec:
                return off + i, rec[0], rec[1]
        raise RuntimeError(f"no record near offset {off}")

    # 1) sample to learn the chromosome order
    samples = [first_rec(int(size * k / 24)) for k in range(24)]
    chroms_in_order = []
    for _, c, _ in samples:
        if not chroms_in_order or chroms_in_order[-1] != c:
            chroms_in_order.append(c)
    mode = None
    for m in ("natural", "lexicographic"):
        ks = [key_order(c, m) for c in chroms_in_order]
        if ks == sorted(ks) and len(set(chroms_in_order)) == len(chroms_in_order):
            mode = m
            break
    if mode is None:
        raise RuntimeError(f"cannot work out the chromosome order from samples: {chroms_in_order}")
    log(f"  file is sorted by chromosome in {mode} order ({len(samples)} samples)")

    def key(c: str, p: int) -> tuple:
        return key_order(c, mode) + (p,)

    target = key(chrom, start)
    # 2) binary search for a block start just before the region
    lo, hi = 0, size
    lo_block = 0
    while hi - lo > 4 * MAX_BLOCK:
        mid = (lo + hi) // 2
        boff, c, p = first_rec(mid)
        if key(c, p) < target:
            lo, lo_block = mid, boff
        else:
            hi = mid
    log(f"  region starts after byte {lo_block:,} of {size:,}")

    # 3) read sequentially from there
    out: list[str] = []
    carry = ""
    first = lo_block != 0
    stop = key(chrom, end)
    for data in _iter_blocks(url, lo_block):
        text = carry + data.decode("utf-8", "replace")
        lines = text.split("\n")
        carry = lines.pop()
        if first:
            lines = lines[1:]  # the first line may be partial
            first = False
        for ln in lines:
            rec = parse(ln)
            if not rec:
                continue
            k = key(*rec)
            if k > stop:
                return out
            if rec[0] == chrom and start <= rec[1] <= end:
                out.append(ln)
    if carry and (rec := parse(carry)) and rec[0] == chrom and start <= rec[1] <= end:
        out.append(carry)
    return out


_TSV_RE = re.compile(r"^(chr[0-9XYMT]+)\t(\d+)\t")


def parse_tsv_chr_pos(line: str) -> tuple[str, int] | None:
    m = _TSV_RE.match(line)
    return (m[1], int(m[2])) if m else None


_VCF_RE = re.compile(r"^([0-9]+|X|Y|MT|M)\t(\d+)\t")


def parse_vcf_chr_pos(line: str) -> tuple[str, int] | None:
    m = _VCF_RE.match(line)
    return (m[1], int(m[2])) if m else None
