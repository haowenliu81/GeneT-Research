"""GeneT CLI entrypoint — thin shim around ``hermes`` with an isolated home.

Sets ``HERMES_HOME`` to ``~/.genet`` (or ``%LOCALAPPDATA%\\genet`` on Windows)
only when the variable is unset, then delegates to ``hermes_cli.main:main``.

Personal ``hermes`` installs continue to default to ``~/.hermes``.
"""

from __future__ import annotations

import os
from pathlib import Path


def _default_genet_home() -> str:
    if os.name == "nt":
        local = (os.environ.get("LOCALAPPDATA") or "").strip()
        if local:
            return str(Path(local) / "genet")
        return str(Path.home() / ".genet")
    return str(Path.home() / ".genet")


def main() -> None:
    if not (os.environ.get("HERMES_HOME") or "").strip():
        os.environ["HERMES_HOME"] = _default_genet_home()

    from hermes_cli.main import main as hermes_main

    hermes_main()


if __name__ == "__main__":
    main()
