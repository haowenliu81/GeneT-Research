"""Hermes Canvas Artifact directory-plugin entry point."""

from .schemas import CANVAS_ARTIFACT_TOOL_SCHEMA
from .tools import canvas_artifact


def register(ctx):
    """Register deterministic Canvas persistence and validation."""
    ctx.register_tool(
        name="canvas_artifact",
        toolset="canvas_artifact",
        schema=CANVAS_ARTIFACT_TOOL_SCHEMA,
        handler=canvas_artifact,
        is_async=False,
        description=(
            "Create, update, or validate a restricted Hermes Canvas artifact "
            "inside the active session workspace."
        ),
        emoji="CANVAS",
    )


__all__ = ["register"]
