"""Deterministic Canvas Artifact tool.

The Agent supplies presentation source, but it never chooses an output path or
performs the write. This module constrains every artifact to the active
workspace, validates a temporary source file with Hermes' real Canvas compiler,
and only then atomically publishes the source and version metadata.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import shutil
import stat as stat_module
import subprocess
import tempfile
import uuid
from pathlib import Path
from typing import Any, Dict, Optional

log = logging.getLogger(__name__)

SCHEMA_VERSION = "canvas-artifact-result-v1"
PLUGIN_VERSION = "0.3.1"
MAX_SOURCE_BYTES = 750_000
NAME_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
HASH_RE = re.compile(r"^[a-f0-9]{64}$")
VALID_OPERATIONS = {"create", "update", "validate"}
VALIDATOR_SCRIPT = Path(__file__).resolve().parent / "scripts" / "validate-canvas.ts"


class CanvasArtifactError(RuntimeError):
    """Expected, user-correctable Canvas lifecycle failure."""

    def __init__(self, code: str, message: str, issues: Optional[list] = None):
        super().__init__(message)
        self.code = code
        self.public_message = message
        self.issues = issues or []


def _json_result(payload: Dict[str, Any]) -> str:
    return json.dumps(payload, ensure_ascii=False)


def _error_result(
    code: str,
    message: str,
    *,
    correlation_id: str,
    operation: str,
    name: str,
    issues: Optional[list] = None,
) -> str:
    return _json_result(
        {
            "schema_version": SCHEMA_VERSION,
            "status": "error",
            "operation": operation,
            "name": name,
            "validation": {"valid": False, "issues": issues or []},
            "error": {"code": code, "message": message},
            "correlation_id": correlation_id,
        }
    )


def _source_hash(source: str) -> str:
    return hashlib.sha256(source.encode("utf-8")).hexdigest()


def _is_inside(root: Path, candidate: Path) -> bool:
    try:
        candidate.relative_to(root)
        return True
    except ValueError:
        return False


def _workspace_root(task_id: str) -> Path:
    try:
        from tools.file_tools import _resolve_base_dir

        candidate = _resolve_base_dir(task_id, container_paths=False)
    except Exception as exc:
        raise CanvasArtifactError(
            "workspace_unavailable",
            "Canvas could not resolve the active Hermes workspace.",
        ) from exc

    root = Path(str(candidate)).expanduser().resolve()
    if not root.is_dir():
        raise CanvasArtifactError(
            "workspace_unavailable",
            "The active Hermes workspace is not a readable local directory.",
        )
    return root


def _canvas_directory(workspace_root: Path) -> Path:
    requested = workspace_root / ".hermes" / "canvases"
    try:
        requested.mkdir(parents=True, exist_ok=True)
        resolved = requested.resolve(strict=True)
    except OSError as exc:
        raise CanvasArtifactError(
            "workspace_unwritable",
            "Hermes could not create the workspace Canvas directory.",
        ) from exc

    if not resolved.is_dir() or not _is_inside(workspace_root, resolved):
        raise CanvasArtifactError(
            "workspace_escape",
            "The workspace Canvas directory resolves outside the active workspace.",
        )
    return resolved


def _artifact_paths(canvas_directory: Path, name: str) -> tuple[Path, Path]:
    target = canvas_directory / f"{name}.canvas.tsx"
    metadata = canvas_directory / f"{name}.canvas.meta.json"
    if not _is_inside(canvas_directory, target) or not _is_inside(canvas_directory, metadata):
        raise CanvasArtifactError("invalid_name", "Canvas artifact name escapes its output directory.")
    return target, metadata


def _guard_existing_file(path: Path, *, kind: str) -> bool:
    try:
        stat = path.lstat()
    except FileNotFoundError:
        return False
    except OSError as exc:
        raise CanvasArtifactError("artifact_unreadable", f"Canvas {kind} could not be inspected.") from exc

    if stat_module.S_ISLNK(stat.st_mode) or not stat_module.S_ISREG(stat.st_mode):
        raise CanvasArtifactError(
            "unsafe_artifact_path",
            f"Canvas {kind} must be a regular file and cannot be a symbolic link.",
        )
    return True


def _read_metadata(metadata_path: Path) -> Dict[str, Any]:
    if not _guard_existing_file(metadata_path, kind="metadata"):
        return {}
    try:
        parsed = json.loads(metadata_path.read_text(encoding="utf-8"))
        return parsed if isinstance(parsed, dict) else {}
    except (OSError, ValueError):
        return {}


def _repository_root() -> Path:
    candidates = [
        os.getenv("HERMES_SOURCE_ROOT", "").strip(),
        str(Path(os.getenv("HERMES_HOME", str(Path.home() / ".hermes"))) / "hermes-agent"),
    ]

    for raw in candidates:
        if not raw:
            continue
        root = Path(raw).expanduser().resolve()
        if (
            (root / "apps" / "desktop" / "electron" / "canvas-compiler.ts").is_file()
            and (root / "node_modules" / "tsx").is_dir()
        ):
            return root

    raise CanvasArtifactError(
        "validator_unavailable",
        (
            "Canvas validation requires the Hermes source runtime and locked "
            "Desktop compiler dependencies. Set HERMES_SOURCE_ROOT on this host."
        ),
    )


def _validation_payload(stdout: str, stderr: str) -> Dict[str, Any]:
    for raw in (stdout, stderr):
        text = raw.strip()
        if not text:
            continue
        for candidate in (text, text[text.find("{") :] if "{" in text else ""):
            if not candidate:
                continue
            try:
                parsed = json.loads(candidate)
            except ValueError:
                continue
            if isinstance(parsed, dict) and "valid" in parsed:
                return parsed
    return {}


def _run_validator(source_path: Path) -> Dict[str, Any]:
    node = shutil.which("node")
    if not node:
        raise CanvasArtifactError("validator_unavailable", "Node.js is required to validate a Canvas artifact.")
    if not VALIDATOR_SCRIPT.is_file():
        raise CanvasArtifactError("validator_unavailable", "The Canvas validator bundled with the Plugin is missing.")

    repository_root = _repository_root()
    environment = os.environ.copy()
    environment["HERMES_CANVAS_REPOSITORY_ROOT"] = str(repository_root)

    try:
        completed = subprocess.run(
            [node, "--import", "tsx", str(VALIDATOR_SCRIPT), str(source_path)],
            cwd=str(repository_root),
            env=environment,
            capture_output=True,
            text=True,
            timeout=45,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise CanvasArtifactError(
            "validation_timeout",
            "Canvas compiler validation exceeded 45 seconds.",
        ) from exc
    except OSError as exc:
        raise CanvasArtifactError(
            "validator_unavailable",
            "Hermes could not start the Canvas compiler validator.",
        ) from exc

    payload = _validation_payload(completed.stdout, completed.stderr)
    if completed.returncode == 0 and payload.get("valid") is True:
        return payload

    issues = payload.get("issues") if isinstance(payload.get("issues"), list) else []
    message = (
        str(payload.get("message") or "").strip()
        or completed.stderr.strip()
        or completed.stdout.strip()
        or "Canvas compiler rejected the source."
    )
    raise CanvasArtifactError("validation_failed", message[:4000], issues=issues)


def _write_temporary_source(canvas_directory: Path, source: str) -> Path:
    handle = tempfile.NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        dir=canvas_directory,
        prefix=".canvas-artifact-",
        suffix=".canvas.tsx",
        delete=False,
    )
    try:
        handle.write(source)
        handle.flush()
        os.fsync(handle.fileno())
        return Path(handle.name)
    finally:
        handle.close()


def _atomic_json_write(path: Path, payload: Dict[str, Any]) -> None:
    temporary = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        with temporary.open("x", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=False, indent=2, sort_keys=True)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        try:
            temporary.unlink()
        except FileNotFoundError:
            pass


def _validate_args(args: Dict[str, Any]) -> tuple[str, str, str, str, str]:
    operation = str(args.get("operation") or "").strip().lower()
    name = str(args.get("name") or "").strip().lower()
    title = str(args.get("title") or name.replace("-", " ").title()).strip()
    source = args.get("source")
    expected_hash = str(args.get("expected_source_hash") or "").strip().lower()

    if operation not in VALID_OPERATIONS:
        raise CanvasArtifactError("invalid_operation", "Canvas operation must be create, update, or validate.")
    if len(name) > 80 or not NAME_RE.fullmatch(name):
        raise CanvasArtifactError(
            "invalid_name",
            "Canvas name must be 1-80 lowercase kebab-case characters without a path or extension.",
        )
    if not title or len(title) > 160:
        raise CanvasArtifactError("invalid_title", "Canvas title must contain 1-160 characters.")
    if not isinstance(source, str) or not source.strip():
        raise CanvasArtifactError("invalid_source", "Canvas source must be a non-empty string.")
    if len(source.encode("utf-8")) > MAX_SOURCE_BYTES:
        raise CanvasArtifactError("source_too_large", "Canvas source exceeds the 750 KB limit.")
    if expected_hash and not HASH_RE.fullmatch(expected_hash):
        raise CanvasArtifactError("invalid_source_hash", "expected_source_hash must be a lowercase SHA-256 value.")
    return operation, name, title, source, expected_hash


def canvas_artifact(args: Dict[str, Any], **kwargs: Any) -> str:
    """Validate and optionally publish one versioned Canvas artifact."""
    tool_call_id = str(kwargs.get("tool_call_id") or "").strip()
    correlation_id = tool_call_id or "canvas-" + uuid.uuid4().hex
    operation = str(args.get("operation") or "").strip().lower()
    name = str(args.get("name") or "").strip().lower()
    temporary_path: Optional[Path] = None

    try:
        operation, name, title, source, expected_hash = _validate_args(args)
        task_id = str(kwargs.get("task_id") or kwargs.get("session_id") or "default")
        workspace_root = _workspace_root(task_id)
        canvas_directory = _canvas_directory(workspace_root)
        target_path, metadata_path = _artifact_paths(canvas_directory, name)
        target_exists = _guard_existing_file(target_path, kind="source")
        current_source = target_path.read_text(encoding="utf-8") if target_exists else ""
        current_hash = _source_hash(current_source) if target_exists else ""

        if operation == "create" and target_exists and current_source != source:
            raise CanvasArtifactError(
                "artifact_exists",
                (
                    f"Canvas '{name}' already exists with different content. "
                    "Use operation=update and its current source hash."
                ),
            )
        if operation == "update" and not target_exists:
            raise CanvasArtifactError(
                "artifact_missing",
                f"Canvas '{name}' does not exist. Use operation=create first.",
            )
        if operation == "update" and expected_hash and expected_hash != current_hash:
            raise CanvasArtifactError(
                "artifact_changed",
                "Canvas changed since it was read; load the latest artifact before updating it.",
            )

        temporary_path = _write_temporary_source(canvas_directory, source)
        validation = _run_validator(temporary_path)
        next_hash = _source_hash(source)

        if operation == "validate":
            return _json_result(
                {
                    "schema_version": SCHEMA_VERSION,
                    "status": "validated",
                    "operation": operation,
                    "name": name,
                    "title": title,
                    "source_hash": next_hash,
                    "validation": {
                        "valid": True,
                        "issues": [],
                        "compiler_canvas_id": validation.get("canvasId"),
                        "quality": validation.get("quality", {}),
                    },
                    "correlation_id": correlation_id,
                }
            )

        previous_metadata = _read_metadata(metadata_path)
        previous_version = previous_metadata.get("version")
        version = (
            int(previous_version) + 1
            if isinstance(previous_version, int) and previous_version > 0 and current_hash != next_hash
            else int(previous_version)
            if isinstance(previous_version, int) and previous_version > 0
            else 1
        )
        artifact_id = hashlib.sha256(str(target_path).encode("utf-8")).hexdigest()[:24]

        if current_hash != next_hash:
            os.replace(temporary_path, target_path)
            temporary_path = None

        metadata = {
            "schema_version": "canvas-artifact-meta-v1",
            "plugin_version": PLUGIN_VERSION,
            "artifact_id": artifact_id,
            "name": name,
            "title": title,
            "path": str(target_path),
            "relative_path": str(target_path.relative_to(workspace_root)),
            "source_hash": next_hash,
            "version": version,
        }
        _atomic_json_write(metadata_path, metadata)

        return _json_result(
            {
                "schema_version": SCHEMA_VERSION,
                "status": "completed",
                "operation": operation,
                "name": name,
                "title": title,
                "path": str(target_path),
                "source_hash": next_hash,
                "version": version,
                "artifact": {
                    **metadata,
                    "preview_kind": "canvas",
                    "mime_type": "text/typescript",
                },
                "validation": {
                    "valid": True,
                    "issues": [],
                    "compiler_canvas_id": validation.get("canvasId"),
                    "quality": validation.get("quality", {}),
                },
                "correlation_id": correlation_id,
            }
        )
    except CanvasArtifactError as exc:
        return _error_result(
            exc.code,
            exc.public_message,
            correlation_id=correlation_id,
            operation=operation,
            name=name,
            issues=exc.issues,
        )
    except Exception:
        log.exception("Unexpected Canvas Artifact failure correlation_id=%s", correlation_id)
        return _error_result(
            "internal_error",
            "Canvas artifact processing failed unexpectedly. Use the correlation ID to inspect server logs.",
            correlation_id=correlation_id,
            operation=operation,
            name=name,
        )
    finally:
        if temporary_path is not None:
            try:
                temporary_path.unlink()
            except FileNotFoundError:
                pass
