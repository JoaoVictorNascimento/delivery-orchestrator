"""Synthetic pipeline classification. Real GitLab responses are not included."""

from __future__ import annotations


def classify(mr_head: str, pipeline: dict) -> str:
    status = pipeline.get("status")
    sha = pipeline.get("sha")
    if status in {None, "", "unknown"}:
        return "unknown"
    if status in {"running", "pending", "created", "waiting_for_resource", "preparing"}:
        return "running"
    if status in {"canceled", "cancelled"}:
        return "canceled"
    if status == "skipped":
        return "skipped"
    if status == "failed":
        return "failed"
    if status == "success":
        if sha == mr_head:
            return "current_sha_success"
        return "previous_sha_success"
    return "unknown"


def sha_relationship(mr_head: str, pipeline: dict) -> str:
    sha = pipeline.get("sha")
    if sha == mr_head:
        return "matches_mr_head"
    source = pipeline.get("source")
    if source in {"merge_request_event", "merge_train"}:
        return "merge_result_or_train_sha_requires_verification"
    return "different_revision"


def synthetic_fixtures(mr_head: str = "sha-current") -> list[dict]:
    return [
        {"label": "synthetic", "status": "success", "sha": mr_head, "source": "push"},
        {"label": "synthetic", "status": "success", "sha": "sha-previous", "source": "push"},
        {"label": "synthetic", "status": "running", "sha": mr_head, "source": "push"},
        {"label": "synthetic", "status": "failed", "sha": mr_head, "source": "push", "failed_job": "synthetic-test"},
        {"label": "synthetic", "status": "canceled", "sha": mr_head, "source": "push"},
        {"label": "synthetic", "status": "skipped", "sha": mr_head, "source": "push"},
        {"label": "synthetic", "status": "mystery", "sha": mr_head, "source": "push"},
        {"label": "synthetic", "status": "success", "sha": "sha-merge-result", "source": "merge_request_event"},
        {"label": "synthetic", "status": "success", "sha": "sha-train", "source": "merge_train"},
    ]


def run_checks() -> list[str]:
    from common import check

    head = "sha-current"
    expected = [
        "current_sha_success",
        "previous_sha_success",
        "running",
        "failed",
        "canceled",
        "skipped",
        "unknown",
        "previous_sha_success",
        "previous_sha_success",
    ]
    fixtures = synthetic_fixtures(head)
    check([classify(head, item) for item in fixtures] == expected, "pipeline classification drifted")
    check(sha_relationship(head, fixtures[0]) == "matches_mr_head", "current SHA relationship drifted")
    check(
        sha_relationship(head, fixtures[7]) == "merge_result_or_train_sha_requires_verification",
        "merge-result SHA was treated as the source branch SHA",
    )
    check(all(item["label"] == "synthetic" for item in fixtures), "fixture was not labeled synthetic")
    check("real_gitlab_pipelines" not in synthetic_fixtures.__dict__, "real pipeline payload was embedded")
    return ["synthetic pipeline states were classified without reading a corporate pipeline"]
