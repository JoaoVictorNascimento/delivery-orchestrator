"""Publish one current-revision deterministic review result to the lab MR."""

from __future__ import annotations

import json
from pathlib import Path
import re
import sys
from typing import Any

from common import api, manifest, verify_before_mutation


def validate_result(result: dict[str, Any], head_sha: str) -> None:
    required = (
        "reviewer_identity",
        "review_execution_id",
        "reviewed_revision",
        "completed_at",
        "result_status",
    )
    if any(not result.get(key) for key in required):
        raise ValueError("review completion payload is incomplete")
    if result["reviewer_identity"] != "deterministic-reviewer-v1":
        raise ValueError("unexpected reviewer identity")
    if result["reviewed_revision"] != head_sha:
        raise ValueError("review result does not match current MR head")
    if not re.fullmatch(r"[0-9a-f]{40}", head_sha):
        raise ValueError("MR head is not a full commit SHA")
    if result["result_status"] not in ("completed_clean", "completed_with_findings"):
        raise ValueError("review result is not a completed status")
    if not isinstance(result["finding_count"], int) or result["finding_count"] < 0:
        raise ValueError("finding count is invalid")


def publish(repo: Path, iid: int, result_path: Path) -> dict[str, Any]:
    m = manifest()
    base = f"projects/{m['project_id']}/merge_requests/{iid}"
    result = json.loads(result_path.read_text(encoding="utf-8"))
    mr = json.loads(api(base).stdout)
    head_sha = mr.get("sha")
    validate_result(result, head_sha)

    marker = f"[R3-REVIEW:{result['review_execution_id']}]"
    notes = json.loads(api(base + "/notes?per_page=100").stdout)
    if not any(marker in note.get("body", "") for note in notes):
        verify_before_mutation(repo)
        body = (
            f"{marker} reviewer={result['reviewer_identity']} "
            f"revision={head_sha} completed_at={result['completed_at']} "
            f"status={result['result_status']} findings={result['finding_count']}"
        )
        api(base + "/notes", "--method", "POST", "--raw-field", f"body={body}")

    for finding in result.get("findings", []):
        finding_marker = f"[R3-FINDING:{result['review_execution_id']}:{finding['finding_id']}]"
        notes = json.loads(api(base + "/notes?per_page=100").stdout)
        if any(finding_marker in note.get("body", "") for note in notes):
            continue
        verify_before_mutation(repo)
        files = ", ".join(finding.get("affected_files", []))
        body = (
            f"{finding_marker} severity={finding['severity']} "
            f"description={finding['description']} files={files} "
            f"suggested_correction={finding['suggested_correction']}"
        )
        api(base + "/notes", "--method", "POST", "--raw-field", f"body={body}")

    status_name = f"deterministic-review:{result['review_execution_id']}"
    statuses = json.loads(
        api(f"projects/{m['project_id']}/repository/commits/{head_sha}/statuses?per_page=100").stdout
    )
    if not any(s.get("name") == status_name for s in statuses):
        verify_before_mutation(repo)
        state = "success" if result["result_status"] == "completed_clean" else "failed"
        api(
            f"projects/{m['project_id']}/statuses/{head_sha}",
            "--method",
            "POST",
            "--raw-field",
            f"state={state}",
            "--raw-field",
            f"name={status_name}",
            "--raw-field",
            f"description=Deterministic review completed with {result['finding_count']} findings",
        )

    # Refuse to report a completion if the MR advanced during publication.
    current = json.loads(api(base).stdout).get("sha")
    if current != head_sha:
        raise RuntimeError("MR advanced during reviewer publication; result is stale")
    return {
        "published": True,
        "current_revision": head_sha,
        "review_execution_id": result["review_execution_id"],
        "result_status": result["result_status"],
        "finding_count": result["finding_count"],
    }


if __name__ == "__main__":
    m = manifest()
    outcome = publish(Path(m["local_directory"]), int(sys.argv[1]), Path(sys.argv[2]))
    print(json.dumps(outcome))
