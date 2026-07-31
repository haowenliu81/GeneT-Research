#!/usr/bin/env python3
"""Build a deterministic standalone Canvas Artifact plugin archive."""

from __future__ import annotations

import hashlib
import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VERSION = "0.3.1"
DIST = ROOT / "dist"
OUTPUT = DIST / ("canvas-artifact-" + VERSION + ".zip")
INCLUDE_DIRS = ("scripts",)
INCLUDE_FILES = ("README.md", "__init__.py", "plugin.yaml", "pyproject.toml", "schemas.py", "tools.py")


def source_files():
    files = [ROOT / name for name in INCLUDE_FILES]
    for directory in INCLUDE_DIRS:
        files.extend((ROOT / directory).rglob("*"))
    return sorted(
        path
        for path in files
        if path.is_file()
        and "__pycache__" not in path.parts
        and not path.name.endswith(".pyc")
        and path.name != "build_package.py"
    )


def main():
    DIST.mkdir(parents=True, exist_ok=True)
    entries = []
    with zipfile.ZipFile(OUTPUT, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in source_files():
            relative = path.relative_to(ROOT)
            archive_name = Path("canvas-artifact") / relative
            info = zipfile.ZipInfo(str(archive_name), date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o755 if path.name == "install_plugin.py" else 0o644) << 16
            data = path.read_bytes()
            archive.writestr(info, data)
            entries.append(
                {"path": str(relative), "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}
            )
        manifest = json.dumps(
            {"name": "canvas-artifact", "version": VERSION, "files": entries},
            ensure_ascii=False,
            indent=2,
            sort_keys=True,
        ).encode("utf-8")
        info = zipfile.ZipInfo("canvas-artifact/PACKAGE-MANIFEST.json", date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        archive.writestr(info, manifest)
    print(OUTPUT)
    print("sha256=" + hashlib.sha256(OUTPUT.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
