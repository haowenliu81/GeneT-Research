#!/usr/bin/env python3
"""Recoverable local installer for the Hermes GNT Pipeline plugin."""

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
    parser.add_argument(
        "--hermes-home",
        type=Path,
        default=Path.home() / ".hermes",
        help="Hermes home directory (default: ~/.hermes)",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Back up an existing installation and install this version",
    )
    parser.add_argument(
        "--pipeline-url",
        help="Persist GNT_PIPELINE_URL in <hermes-home>/.env",
    )
    parser.add_argument(
        "--enable",
        action="store_true",
        help="Enable the plugin with the installed Hermes CLI",
    )
    return parser.parse_args()


def ignored(_directory, names):
    ignored_names = {"dist", "tests", "__pycache__", ".git", ".DS_Store"}
    return [name for name in names if name in ignored_names or name.endswith(".pyc")]


def update_env_file(hermes_home: Path, pipeline_url: str) -> Path:
    """Update one managed variable without discarding unrelated settings."""
    env_file = hermes_home / ".env"
    key = "GNT_PIPELINE_URL"
    clean_url = pipeline_url.strip().rstrip("/")
    if not clean_url:
        raise SystemExit("--pipeline-url must not be empty")
    if any(character in clean_url for character in ("\n", "\r")):
        raise SystemExit("--pipeline-url must be a single line")

    original = env_file.read_text(encoding="utf-8") if env_file.exists() else ""
    lines = original.splitlines()
    replacement = "%s=%s" % (key, clean_url)
    updated = []
    replaced = False

    for line in lines:
        if line.lstrip().startswith(key + "="):
            if not replaced:
                updated.append(replacement)
                replaced = True
            continue
        updated.append(line)

    if not replaced:
        if updated and updated[-1] != "":
            updated.append("")
        updated.append(replacement)

    rendered = "\n".join(updated).rstrip() + "\n"
    if rendered != original:
        if env_file.exists():
            stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            shutil.copy2(env_file, env_file.with_name(".env.gnt-backup-" + stamp))
        env_file.write_text(rendered, encoding="utf-8")
        env_file.chmod(0o600)

    return env_file


def enable_plugin(hermes_home: Path) -> None:
    hermes_cli = shutil.which("hermes")
    if not hermes_cli:
        raise SystemExit(
            "Plugin files were installed, but the Hermes CLI was not found in PATH. "
            "Run: hermes plugins enable gnt-pipeline --no-allow-tool-override"
        )

    environment = os.environ.copy()
    environment["HERMES_HOME"] = str(hermes_home)
    subprocess.run(
        [
            hermes_cli,
            "plugins",
            "enable",
            "gnt-pipeline",
            "--no-allow-tool-override",
        ],
        check=True,
        env=environment,
    )


def main():
    args = parse_args()
    hermes_home = args.hermes_home.expanduser().resolve()
    plugins_dir = hermes_home / "plugins"
    backups_dir = hermes_home / "plugin-backups"
    target = plugins_dir / "gnt-pipeline"
    backup = None

    plugins_dir.mkdir(parents=True, exist_ok=True)
    backups_dir.mkdir(parents=True, exist_ok=True)
    if target.exists():
        if not args.force:
            raise SystemExit(
                "Existing plugin found at %s; rerun with --force to create a backup first." % target
            )
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        backup = backups_dir / ("gnt-pipeline.backup-" + stamp)
        target.rename(backup)

    try:
        shutil.copytree(ROOT, target, ignore=ignored)
    except Exception:
        if backup is not None and not target.exists():
            backup.rename(target)
        raise

    print("Installed: %s" % target)
    if backup is not None:
        print("Previous version backed up to: %s" % backup)
    if args.pipeline_url:
        print("Configured Pipeline URL in: %s" % update_env_file(hermes_home, args.pipeline_url))
    if args.enable:
        enable_plugin(hermes_home)
        print("Enabled: gnt-pipeline")
    else:
        print("Next: add 'gnt-pipeline' to plugins.enabled in Hermes config.yaml and restart Hermes.")


if __name__ == "__main__":
    main()
