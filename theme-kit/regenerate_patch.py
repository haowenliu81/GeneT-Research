#!/usr/bin/env python3
"""Regenerate the source-only theme patch from the audited file allowlist."""

from __future__ import annotations

import subprocess
from pathlib import Path


KIT_ROOT = Path(__file__).resolve().parent
REPOSITORY_ROOT = KIT_ROOT.parent
FILE_LIST = KIT_ROOT / "patch-files.txt"
OUTPUT = KIT_ROOT / "patches" / "biomedical-research.patch"


def main() -> None:
    files = [
        line.strip()
        for line in FILE_LIST.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.lstrip().startswith("#")
    ]
    missing = [relative for relative in files if not (REPOSITORY_ROOT / relative).exists()]
    if missing:
        raise SystemExit("Patch allowlist contains missing files: " + ", ".join(missing))

    result = subprocess.run(
        ["git", "diff", "--binary", "HEAD", "--", *files],
        cwd=REPOSITORY_ROOT,
        check=True,
        stdout=subprocess.PIPE,
    )
    if not result.stdout:
        raise SystemExit("Refusing to write an empty theme patch")

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_bytes(result.stdout)
    print(f"Wrote {OUTPUT} ({len(result.stdout)} bytes, {len(files)} source paths)")


if __name__ == "__main__":
    main()
