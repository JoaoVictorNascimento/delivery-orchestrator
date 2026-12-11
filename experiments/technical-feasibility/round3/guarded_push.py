"""Push one explicitly approved laboratory commit after revalidating its target."""

from __future__ import annotations

import argparse
from pathlib import Path
import subprocess

from common import git, verify_before_mutation


def push(repo: Path, branch: str, approved_sha: str, approved_tree: str) -> None:
    if not branch or branch.startswith("-") or ":" in branch:
        raise ValueError("branch must be a simple local branch name")
    if len(approved_sha) != 40 or any(c not in "0123456789abcdef" for c in approved_sha):
        raise ValueError("approved commit must be a full lowercase SHA-1")
    if len(approved_tree) != 40 or any(c not in "0123456789abcdef" for c in approved_tree):
        raise ValueError("approved tree must be a full lowercase SHA-1")

    actual_sha = git(repo, "rev-parse", f"refs/heads/{branch}").stdout.strip()
    actual_tree = git(repo, "rev-parse", f"{actual_sha}^{{tree}}").stdout.strip()
    if actual_sha != approved_sha or actual_tree != approved_tree:
        raise ValueError("local commit or tree differs from the approved values")

    # Re-read the allowlisted GitLab project and effective push target immediately
    # before this sole remote mutation. Git's configured credential helper supplies
    # authentication without putting credentials in the remote URL or argv.
    verify_before_mutation(repo)
    try:
        git(repo, "push", "origin", f"{branch}:refs/heads/{branch}")
    except subprocess.CalledProcessError as error:
        diagnostic = (error.stderr or "").lower()
        if "non-fast-forward" in diagnostic or "fetch first" in diagnostic:
            raise RuntimeError("normal push rejected as non-fast-forward") from None
        raise

    refs = git(repo, "ls-remote", "origin", f"refs/heads/{branch}").stdout.split()
    if len(refs) != 2 or refs[0] != approved_sha or refs[1] != f"refs/heads/{branch}":
        raise RuntimeError("remote branch does not resolve to the approved commit")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", type=Path, required=True)
    parser.add_argument("--branch", required=True)
    parser.add_argument("--approved-sha", required=True)
    parser.add_argument("--approved-tree", required=True)
    args = parser.parse_args()
    push(args.repo, args.branch, args.approved_sha, args.approved_tree)
    print("push_verified=true")
    print(f"branch={args.branch}")
    print(f"approved_sha={args.approved_sha}")
    print(f"approved_tree={args.approved_tree}")


if __name__ == "__main__":
    main()
