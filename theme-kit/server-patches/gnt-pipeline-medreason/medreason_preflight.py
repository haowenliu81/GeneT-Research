#!/usr/bin/env python3
"""Fail-fast dependency probe for the Pipeline server's MedReason stage."""

from __future__ import annotations

import importlib
import json
import sys


REQUIRED_MODULES = {
    "langchain_openai": "langchain-openai",
}


def dependency_report() -> dict:
    missing = []
    versions = {}
    for module_name, distribution_name in REQUIRED_MODULES.items():
        try:
            module = importlib.import_module(module_name)
        except ModuleNotFoundError:
            missing.append(
                {
                    "module": module_name,
                    "distribution": distribution_name,
                }
            )
            continue
        versions[distribution_name] = getattr(module, "__version__", "installed")
    return {
        "ok": not missing,
        "component": "medreason",
        "missing": missing,
        "versions": versions,
    }


if __name__ == "__main__":
    report = dependency_report()
    print(json.dumps(report, ensure_ascii=False, sort_keys=True))
    raise SystemExit(0 if report["ok"] else 2)
