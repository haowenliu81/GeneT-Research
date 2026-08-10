"""Tolerant text decoding for agent/file I/O.

Intranet / Chinese Windows uploads are often GBK/GB2312/GB18030 while Hermes
defaults to UTF-8. Strict ``utf-8`` raises ``UnicodeDecodeError`` (e.g. byte
``0xa3``) and aborts a turn; ``errors="replace"`` alone produces mojibake.

Order: BOM-aware UTF-8 → UTF-8 → GB18030 (covers GBK/GB2312) → Big5 →
UTF-8 with replacement. No third-party charset detector.
"""

from __future__ import annotations

from pathlib import Path
from typing import Union

PathLike = Union[str, Path]

# Prefer encodings that fail loudly when wrong. latin-1 is never used as a
# primary guess — it always "succeeds" and would hide real encoding bugs.
_FALLBACK_ENCODINGS = ("gb18030", "gbk", "big5", "cp936")


def decode_text_bytes(data: bytes) -> tuple[str, str]:
    """Decode ``data`` to text.

    Returns ``(text, encoding_name)``. ``encoding_name`` is informational
    (e.g. ``utf-8``, ``gb18030``, ``utf-8-replace``).
    """
    if not data:
        return "", "utf-8"

    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        try:
            return data.decode("utf-16"), "utf-16"
        except UnicodeDecodeError:
            pass

    if data.startswith(b"\xef\xbb\xbf"):
        try:
            return data.decode("utf-8-sig"), "utf-8-sig"
        except UnicodeDecodeError:
            pass

    try:
        return data.decode("utf-8"), "utf-8"
    except UnicodeDecodeError:
        pass

    for encoding in _FALLBACK_ENCODINGS:
        try:
            return data.decode(encoding), encoding
        except (UnicodeDecodeError, LookupError):
            continue

    return data.decode("utf-8", errors="replace"), "utf-8-replace"


def read_text_file(path: PathLike) -> tuple[str, str]:
    """Read a file from disk with :func:`decode_text_bytes`.

    Returns ``(text, encoding_name)``. Raises ``OSError`` on I/O failure.
    """
    raw = Path(path).read_bytes()
    return decode_text_bytes(raw)
