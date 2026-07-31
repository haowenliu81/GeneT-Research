#!/usr/bin/env python3
"""Build a clean, deterministic archive of the complete internal theme kit."""

from __future__ import annotations

import hashlib
import zipfile
from pathlib import Path


KIT_ROOT = Path(__file__).resolve().parent
OUTPUT = KIT_ROOT.parent / "Hermes-Biomedical-Research-Theme-Kit.zip"
FIXED_TIME = (2026, 1, 1, 0, 0, 0)
PACKAGED_PLUGINS = {
    KIT_ROOT / "plugins" / "canvas-artifact" / "dist" / "canvas-artifact-0.3.1.zip":
        Path("theme-kit/plugins/canvas-artifact-0.3.1.zip"),
    KIT_ROOT / "plugins" / "gnt-pipeline" / "dist" / "gnt-pipeline-0.2.1.zip":
        Path("theme-kit/plugins/gnt-pipeline-0.2.1.zip"),
}


def included_files():
    for path in sorted(KIT_ROOT.rglob("*")):
        if not path.is_file():
            continue
        relative = path.relative_to(KIT_ROOT)
        if any(part in {"__pycache__", "dist"} for part in relative.parts):
            continue
        if path.name == ".DS_Store":
            continue
        if relative.parent == Path("plugins") and path.suffix == ".zip":
            continue
        if path.suffix == ".pyc":
            continue
        yield path, Path("theme-kit") / relative

    for source, archive_path in PACKAGED_PLUGINS.items():
        if not source.is_file():
            raise FileNotFoundError(f"Missing packaged plugin: {source}")
        yield source, archive_path


def main() -> None:
    entries = 0
    with zipfile.ZipFile(
        OUTPUT,
        "w",
        compression=zipfile.ZIP_DEFLATED,
        compresslevel=9,
    ) as archive:
        for source, archive_path in included_files():
            info = zipfile.ZipInfo(str(archive_path), date_time=FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (source.stat().st_mode & 0o777) << 16
            archive.writestr(info, source.read_bytes())
            entries += 1

    digest = hashlib.sha256(OUTPUT.read_bytes()).hexdigest()
    print(f"Wrote {OUTPUT} ({entries} files)")
    print(f"sha256={digest}")


if __name__ == "__main__":
    main()
