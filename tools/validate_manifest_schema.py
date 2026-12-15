#!/usr/bin/env python3
"""Validate a .w2in manifest against an official W2IN JSON Schema.

This is a development tool. It does not import the W2IN runtime.

Usage:
    python tools/validate_manifest_schema.py dist/input.w2in --schema path/to/manifest.schema.json
"""
from __future__ import annotations

import argparse
import json
import sys
import zipfile
from pathlib import Path


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Validate a .w2in manifest against a W2IN schema")
    parser.add_argument("package", type=Path)
    parser.add_argument("--schema", type=Path, required=True)
    args = parser.parse_args(argv)

    try:
        import jsonschema
    except ImportError:
        print("error: jsonschema is required (pip install jsonschema)", file=sys.stderr)
        return 2

    if not args.package.is_file():
        print(f"error: package not found: {args.package}", file=sys.stderr)
        return 2
    if not args.schema.is_file():
        print(f"error: schema not found: {args.schema}", file=sys.stderr)
        return 2

    with zipfile.ZipFile(args.package) as archive:
        manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
    schema = json.loads(args.schema.read_text(encoding="utf-8"))

    validator = jsonschema.Draft202012Validator(schema)
    errors = sorted(validator.iter_errors(manifest), key=lambda error: list(error.path))
    if errors:
        print("manifest: INVALID", file=sys.stderr)
        for error in errors:
            location = "/".join(str(part) for part in error.path) or "<root>"
            print(f"  {location}: {error.message}", file=sys.stderr)
        return 1
    print(f"manifest: VALID against {args.schema.name}")
    print(f"package:  {manifest.get('id')} {manifest.get('version')}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
