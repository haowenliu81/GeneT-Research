"""Function schema for deterministic Hermes Canvas artifacts."""

CANVAS_ARTIFACT_TOOL_SCHEMA = {
    "name": "canvas_artifact",
    "description": (
        "Create, update, or validate one interactive Hermes Canvas. "
        "The tool owns the output directory, filename, compiler validation, "
        "version metadata, and atomic write. Supply complete TSX source that "
        "imports only from @hermes/canvas; do not use terminal or file-write "
        "tools for Canvas persistence."
    ),
    "parameters": {
        "type": "object",
        "additionalProperties": False,
        "properties": {
            "operation": {
                "type": "string",
                "enum": ["create", "update", "validate"],
                "description": (
                    "create refuses to overwrite different content; update requires "
                    "an existing artifact; validate compiles without persisting."
                ),
            },
            "name": {
                "type": "string",
                "minLength": 1,
                "maxLength": 80,
                "pattern": "^[a-z0-9]+(?:-[a-z0-9]+)*$",
                "description": (
                    "Stable kebab-case artifact name without a directory or "
                    ".canvas.tsx suffix."
                ),
            },
            "title": {
                "type": "string",
                "minLength": 1,
                "maxLength": 160,
                "description": "Short human-facing title shown in the Canvas task card.",
            },
            "source": {
                "type": "string",
                "minLength": 1,
                "maxLength": 750000,
                "description": (
                    "Complete standalone TSX source. It must import only from "
                    "@hermes/canvas and default-export one top-level component."
                ),
            },
            "expected_source_hash": {
                "type": "string",
                "pattern": "^[a-f0-9]{64}$",
                "description": (
                    "Optional optimistic-lock hash from the previous tool result. "
                    "Use it when updating an artifact already read in this turn."
                ),
            },
        },
        "required": ["operation", "name", "source"],
    },
}
