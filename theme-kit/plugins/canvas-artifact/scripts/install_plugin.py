#!/usr/bin/env python3
"""Recoverable local installer for the Hermes Canvas Artifact plugin."""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--hermes-home", type=Path, default=Path.home() / ".hermes")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--enable", action="store_true")
    return parser.parse_args()


def ignored(_directory, names):
    ignored_names = {"dist", "tests", "__pycache__", ".git", ".DS_Store"}
    return [name for name in names if name in ignored_names or name.endswith(".pyc")]


def enable_plugin(hermes_home: Path) -> None:
    hermes_cli = shutil.which("hermes")
    if not hermes_cli:
        raise SystemExit(
            "Plugin files were installed, but the Hermes CLI was not found in PATH. "
            "Run: hermes plugins enable canvas-artifact --no-allow-tool-override"
        )
    environment = os.environ.copy()
    environment["HERMES_HOME"] = str(hermes_home)
    subprocess.run(
        [hermes_cli, "plugins", "enable", "canvas-artifact", "--no-allow-tool-override"],
        check=True,
        env=environment,
    )


def main():
    args = parse_args()
    hermes_home = args.hermes_home.expanduser().resolve()
    plugins_dir = hermes_home / "plugins"
    backups_dir = hermes_home / "plugin-backups"
    target = plugins_dir / "canvas-artifact"
    backup = None

    plugins_dir.mkdir(parents=True, exist_ok=True)
    backups_dir.mkdir(parents=True, exist_ok=True)
    if target.exists():
        if not args.force:
            raise SystemExit(f"Existing plugin found at {target}; rerun with --force.")
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        backup = backups_dir / ("canvas-artifact.backup-" + stamp)
        target.rename(backup)

    try:
        shutil.copytree(ROOT, target, ignore=ignored)
    except Exception:
        if backup is not None and not target.exists():
            backup.rename(target)
        raise

    print(f"Installed: {target}")
    if backup is not None:
        print(f"Previous version backed up to: {backup}")
    if args.enable:
        enable_plugin(hermes_home)
        print("Enabled: canvas-artifact")
    else:
        print("Next: enable canvas-artifact in Hermes config.yaml and restart Hermes.")


if __name__ == "__main__":
    main()
