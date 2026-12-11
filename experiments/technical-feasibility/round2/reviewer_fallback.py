"""Human confirmation fallback for reviewer completion.

Silence is not completion. A manual confirmation does not bypass approvals,
required CI, or unresolved discussions, and it becomes stale when the revision changes.
"""

from __future__ import annotations


class ReviewPolicyError(PermissionError):
    pass


def automated_completion(signal: dict | None, current_head: str) -> bool:
    if not signal:
        return False
    if signal.get("kind") != "explicit_completion":
        return False
    if not signal.get("revision") or signal.get("revision") != current_head:
        return False
    return True


def confirm_manually(
    *,
    revision: str,
    actor: str,
    current_head: str,
    automated: bool,
) -> dict:
    if automated or not actor or actor == "automation":
        raise ReviewPolicyError("an authorized human decision is required")
    if revision != current_head:
        raise ReviewPolicyError("confirmation revision does not match the current head")
    return {
        "kind": "manual_confirmation",
        "revision": revision,
        "actor": actor,
        "automated": False,
    }


def is_stale(confirmation: dict, current_head: str) -> bool:
    return confirmation["revision"] != current_head


def merge_ready(
    confirmation: dict | None,
    *,
    current_head: str,
    approvals_satisfied: bool,
    required_ci_satisfied: bool,
    discussions_resolved: bool,
) -> bool:
    if confirmation is None or is_stale(confirmation, current_head):
        return False
    if confirmation.get("kind") not in {"manual_confirmation", "explicit_completion"}:
        return False
    return approvals_satisfied and required_ci_satisfied and discussions_resolved


def run_checks() -> list[str]:
    from common import check

    head = "sha-current"
    check(automated_completion(None, head) is False, "missing comments counted as completion")
    check(automated_completion({"kind": "no_comments", "revision": head}, head) is False, "silence counted as completion")
    check(
        automated_completion({"kind": "explicit_completion", "revision": "sha-old"}, head) is False,
        "an outdated review counted as completion",
    )
    check(automated_completion({"kind": "explicit_completion", "revision": head}, head) is True, "current explicit signal was rejected")
    try:
        confirm_manually(revision=head, actor="automation", current_head=head, automated=True)
    except ReviewPolicyError:
        pass
    else:
        raise ReviewPolicyError("automation confirmed its own review")
    confirmation = confirm_manually(revision=head, actor="human-reviewer", current_head=head, automated=False)
    check(confirmation["kind"] == "manual_confirmation", "manual confirmation was not distinguished")
    check(merge_ready(confirmation, current_head=head, approvals_satisfied=False, required_ci_satisfied=True, discussions_resolved=True) is False, "confirmation bypassed approvals")
    check(merge_ready(confirmation, current_head=head, approvals_satisfied=True, required_ci_satisfied=False, discussions_resolved=True) is False, "confirmation bypassed CI")
    check(merge_ready(confirmation, current_head=head, approvals_satisfied=True, required_ci_satisfied=True, discussions_resolved=False) is False, "confirmation bypassed discussions")
    check(is_stale(confirmation, "sha-next") is True, "confirmation survived a revision change")
    check(merge_ready(confirmation, current_head="sha-next", approvals_satisfied=True, required_ci_satisfied=True, discussions_resolved=True) is False, "stale confirmation was merge-ready")
    check(merge_ready(confirmation, current_head=head, approvals_satisfied=True, required_ci_satisfied=True, discussions_resolved=True) is True, "fresh confirmed gates were not merge-ready")
    return ["reviewer fallback required a current human decision and preserved mandatory gates"]
