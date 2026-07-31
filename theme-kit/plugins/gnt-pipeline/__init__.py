"""Hermes directory-plugin entry point."""

from .schemas import GNT_PIPELINE_TOOL_SCHEMA
from .tools import gnt_pipeline_diagnose, pipeline_is_configured


def register(ctx):
    """Register the deterministic GNT Pipeline tool with Hermes."""
    ctx.register_tool(
        name="gnt_pipeline_diagnose",
        toolset="gnt_pipeline",
        schema=GNT_PIPELINE_TOOL_SCHEMA,
        handler=gnt_pipeline_diagnose,
        check_fn=pipeline_is_configured,
        requires_env=["GNT_PIPELINE_URL"],
        is_async=False,
        description=(
            "Run the private rare-disease pipeline with a validated case description "
            "and VCF files already attached to the active Hermes workspace."
        ),
        emoji="DNA",
    )


__all__ = ["register"]

