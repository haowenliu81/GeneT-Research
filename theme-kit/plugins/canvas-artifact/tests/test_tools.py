from __future__ import annotations

import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
SPEC = importlib.util.spec_from_file_location("canvas_artifact_plugin_tools", ROOT / "tools.py")
TOOLS = importlib.util.module_from_spec(SPEC)
assert SPEC.loader is not None
SPEC.loader.exec_module(TOOLS)

VALID_SOURCE = """
import { H1, Stack, Text } from '@hermes/canvas'
export default function TestCanvas() {
  return <Stack><H1>Evidence</H1><Text>Validated result</Text></Stack>
}
""".strip()


class CanvasArtifactToolTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.workspace = Path(self.temporary.name).resolve()
        self.workspace_patch = mock.patch.object(TOOLS, "_workspace_root", return_value=self.workspace)
        self.validator_patch = mock.patch.object(
            TOOLS,
            "_run_validator",
            side_effect=lambda source_path: {
                "valid": True,
                "canvasId": "compiled-test",
                "sourceHash": TOOLS._source_hash(source_path.read_text(encoding="utf-8")),
                "quality": {
                    "passed": True,
                    "profile": "canvas-visual-v0.3.1",
                    "usesEvidenceGraph": False,
                    "warnings": [],
                },
            },
        )
        self.workspace_patch.start()
        self.validator_patch.start()

    def tearDown(self):
        mock.patch.stopall()
        self.temporary.cleanup()

    def invoke(self, **overrides):
        args = {
            "operation": "create",
            "name": "evidence-map",
            "title": "Evidence map",
            "source": VALID_SOURCE,
            **overrides,
        }
        return json.loads(TOOLS.canvas_artifact(args, task_id="session-1", tool_call_id="tool-1"))

    def test_create_is_versioned_and_idempotent(self):
        first = self.invoke()
        second = self.invoke()

        self.assertEqual(first["status"], "completed")
        self.assertEqual(first["version"], 1)
        self.assertEqual(second["version"], 1)
        self.assertEqual(first["source_hash"], second["source_hash"])
        self.assertTrue(first["validation"]["quality"]["passed"])
        self.assertEqual(first["validation"]["quality"]["profile"], "canvas-visual-v0.3.1")
        self.assertEqual(Path(first["path"]).read_text(encoding="utf-8"), VALID_SOURCE)

    def test_update_uses_optimistic_hash_and_increments_version(self):
        created = self.invoke()
        changed_source = VALID_SOURCE.replace("Validated result", "Updated result")
        updated = self.invoke(
            operation="update",
            source=changed_source,
            expected_source_hash=created["source_hash"],
        )

        self.assertEqual(updated["status"], "completed")
        self.assertEqual(updated["version"], 2)
        self.assertEqual(Path(updated["path"]).read_text(encoding="utf-8"), changed_source)

        stale = self.invoke(
            operation="update",
            source=VALID_SOURCE,
            expected_source_hash=created["source_hash"],
        )
        self.assertEqual(stale["status"], "error")
        self.assertEqual(stale["error"]["code"], "artifact_changed")
        self.assertEqual(Path(updated["path"]).read_text(encoding="utf-8"), changed_source)

    def test_validation_failure_never_replaces_existing_source(self):
        created = self.invoke()

        with mock.patch.object(
            TOOLS,
            "_run_validator",
            side_effect=TOOLS.CanvasArtifactError(
                "validation_failed",
                "3:12 fetch is not allowed.",
                issues=[{"line": 3, "column": 12, "message": "fetch is not allowed."}],
            ),
        ):
            failed = self.invoke(
                operation="update",
                source=VALID_SOURCE.replace("Validated result", "Bad replacement"),
                expected_source_hash=created["source_hash"],
            )

        self.assertEqual(failed["status"], "error")
        self.assertEqual(failed["validation"]["issues"][0]["line"], 3)
        self.assertEqual(Path(created["path"]).read_text(encoding="utf-8"), VALID_SOURCE)

    def test_rejects_paths_and_noncanonical_names(self):
        for name in ("../escape", "nested/name", "Evidence Map", "bad.canvas.tsx"):
            with self.subTest(name=name):
                result = self.invoke(name=name)
                self.assertEqual(result["status"], "error")
                self.assertEqual(result["error"]["code"], "invalid_name")

    def test_rejects_symlinked_canvas_directory(self):
        outside = self.workspace / "outside"
        workspace = self.workspace / "workspace"
        outside.mkdir()
        (workspace / ".hermes").mkdir(parents=True)
        (workspace / ".hermes" / "canvases").symlink_to(outside, target_is_directory=True)

        with mock.patch.object(TOOLS, "_workspace_root", return_value=workspace.resolve()):
            result = self.invoke()

        self.assertEqual(result["status"], "error")
        self.assertEqual(result["error"]["code"], "workspace_escape")


if __name__ == "__main__":
    unittest.main()
