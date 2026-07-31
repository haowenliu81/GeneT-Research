"""Hermes function schema kept separate from the runtime implementation."""

GNT_PIPELINE_TOOL_SCHEMA = {
    "name": "gnt_pipeline_diagnose",
    "description": (
        "Submit a rare-disease research case to the private GNT Pipeline. "
        "Prefer the GeneT skill (/genet) for when and how to call this tool. "
        "Use only after the user has supplied a case description and any VCF files. "
        "File references must point to attachments in the active Hermes workspace. "
        "The result supports research and requires qualified clinical review."
    ),
    "parameters": {
        "type": "object",
        "additionalProperties": False,
        "properties": {
            "case_text": {
                "type": "string",
                "minLength": 1,
                "maxLength": 50000,
                "description": "Patient phenotype, history, and family information supplied by the user.",
            },
            "analysis_mode": {
                "type": "string",
                "enum": ["phenotype_only", "single", "family"],
                "description": (
                    "phenotype_only for text/HPO extraction without VCF, single for one VCF, "
                    "or family for a proband-father-mother trio."
                ),
            },
            "files": {
                "type": "array",
                "minItems": 0,
                "maxItems": 3,
                "items": {
                    "type": "object",
                    "additionalProperties": False,
                    "properties": {
                        "role": {
                            "type": "string",
                            "enum": ["vcf", "proband_vcf", "father_vcf", "mother_vcf"],
                        },
                        "workspace_ref": {
                            "type": "string",
                            "minLength": 1,
                            "description": "Relative workspace path or Hermes @file reference.",
                        },
                    },
                    "required": ["role", "workspace_ref"],
                },
            },
            "reference_genome": {
                "type": "string",
                "enum": ["auto", "GRCh37", "GRCh38"],
                "default": "auto",
            },
            "patient_id": {
                "type": "string",
                "minLength": 1,
                "maxLength": 128,
                "description": "Optional non-identifying internal case identifier.",
            },
        },
        "required": ["case_text", "analysis_mode", "files"],
    },
}
