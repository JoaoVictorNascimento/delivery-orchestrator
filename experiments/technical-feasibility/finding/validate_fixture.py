#!/usr/bin/env python3
"""Validate the synthetic Finding result against the experiment schema subset."""

import json
from pathlib import Path
import re

ROOT = Path(__file__).parent
schema = json.loads((ROOT / "poc09.schema.json").read_text())
payload = json.loads((ROOT / "fixture.json").read_text())
properties = schema["properties"]
assert set(payload) == set(properties)
assert all(key in payload for key in schema["required"])
for key, value in payload.items():
    rule = properties[key]
    if "enum" in rule:
        assert value in rule["enum"]
    elif rule["type"] == "string":
        assert isinstance(value, str) and len(value) >= rule.get("minLength", 0)
        if "pattern" in rule:
            assert re.fullmatch(rule["pattern"], value)
    elif rule["type"] == "array":
        assert isinstance(value, list) and len(value) >= rule.get("minItems", 0)
        if rule["items"]["type"] == "string":
            assert all(isinstance(item, str) for item in value)
print("PASS: synthetic Finding fixture satisfies required fields and declared constraints")
print("Scope: schema mechanism only; actual Finding skill discovery/invocation was not validated")
