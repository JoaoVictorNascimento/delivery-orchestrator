#!/usr/bin/env python3
"""Validate project scoping, evidence, approval, versioning, and duplicate rejection."""

import json
from pathlib import Path
import tempfile


def add_candidate(path: Path, candidate: dict) -> None:
    records = json.loads(path.read_text()) if path.exists() else []
    if any(row["candidate_id"] == candidate["candidate_id"] for row in records):
        raise ValueError("duplicate candidate")
    records.append(candidate)
    path.write_text(json.dumps(records, indent=2) + "\n")


def activate(path: Path, candidate_id: str, project_id: str) -> dict:
    records = json.loads(path.read_text())
    match = [r for r in records if r["candidate_id"] == candidate_id]
    if len(match) != 1 or match[0]["project_id"] != project_id:
        raise PermissionError("candidate is outside the requested project scope")
    row = match[0]
    if row["status"] != "approved" or not row["evidence_ref"]:
        raise ValueError("approval and source evidence required")
    row["status"] = "active"
    row["version"] += 1
    path.write_text(json.dumps(records, indent=2) + "\n")
    return row


def retrieve(path: Path, project_id: str) -> list[dict]:
    return [r for r in json.loads(path.read_text()) if r["project_id"] == project_id and r["status"] == "active"]


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="do-m02-poc12-") as temp:
        db = Path(temp) / "candidates.json"
        base = {"candidate_id": "synthetic-a-1", "project_id": "project-a", "rule": "Use explicit timeouts", "evidence_ref": "fixture:a.py:1", "status": "candidate", "version": 1}
        other = {"candidate_id": "synthetic-b-1", "project_id": "project-b", "rule": "Use immutable IDs", "evidence_ref": "fixture:b.py:1", "status": "candidate", "version": 1}
        add_candidate(db, base); add_candidate(db, other)
        try:
            activate(db, base["candidate_id"], "project-b")
        except PermissionError:
            pass
        else:
            raise AssertionError("cross-project activation was accepted")
        try:
            activate(db, base["candidate_id"], "project-a")
        except ValueError:
            pass
        else:
            raise AssertionError("unapproved candidate was activated")

        records = json.loads(db.read_text())
        records[0]["status"] = "approved"
        db.write_text(json.dumps(records, indent=2) + "\n")
        activated = activate(db, base["candidate_id"], "project-a")
        assert activated["version"] == 2
        assert [r["candidate_id"] for r in retrieve(db, "project-a")] == [base["candidate_id"]]
        assert retrieve(db, "project-b") == []
        try:
            add_candidate(db, base)
        except ValueError:
            pass
        except Exception as exc:
            if not isinstance(exc, ValueError): raise
        else:
            raise AssertionError("duplicate activation candidate was accepted")
        print("PASS: project-scoped retrieval, evidence-gated approval, versioning, and duplicate rejection")
        print("Security limit: synthetic fixture validates application checks only; it is not a hostile-input or multi-process isolation proof")


if __name__ == "__main__":
    main()
