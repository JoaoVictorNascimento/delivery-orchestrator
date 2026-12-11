#!/usr/bin/env python3
"""Demonstrate partial Git staging and preservation in a disposable repository."""

from pathlib import Path
import subprocess
import tempfile


def git(repo: Path, *args: str, input: str | None = None) -> str:
    result = subprocess.run(
        ["git", "-C", str(repo), *args], input=input, text=True,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True,
    )
    return result.stdout


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="do-m02-poc10-") as temp:
        repo = Path(temp)
        git(repo, "init", "-q")
        git(repo, "config", "user.name", "Synthetic Experiment")
        git(repo, "config", "user.email", "synthetic@example.invalid")
        target = repo / "tracked.txt"
        target.write_text("keep-a\nkeep-b\nkeep-c\nkeep-d\n")
        git(repo, "add", "tracked.txt")
        git(repo, "commit", "-qm", "baseline")

        target.write_text("changed-a\nkeep-b\nkeep-c\nchanged-d\n")
        (repo / "unrelated.txt").write_text("unrelated synthetic change\n")
        # Stage the first hunk only. The second hunk and unrelated file stay unstaged.
        patch = (
            "diff --git a/tracked.txt b/tracked.txt\n"
            "--- a/tracked.txt\n+++ b/tracked.txt\n"
            "@@ -1,4 +1,4 @@\n-keep-a\n+changed-a\n keep-b\n keep-c\n keep-d\n"
        )
        git(repo, "apply", "--cached", "--unidiff-zero", input=patch)
        staged = git(repo, "diff", "--cached", "--name-only").splitlines()
        unstaged = git(repo, "diff", "--name-only").splitlines()
        status_before = git(repo, "status", "--short")
        assert staged == ["tracked.txt"], staged
        assert unstaged == ["tracked.txt"], unstaged
        assert "?? unrelated.txt" in status_before, status_before

        git(repo, "commit", "-qm", "logical change one")
        committed = git(repo, "show", "HEAD:tracked.txt")
        remaining = git(repo, "diff", "--", "tracked.txt")
        status_after = git(repo, "status", "--short")
        assert committed.startswith("changed-a\n"), committed
        assert "changed-d" in remaining, remaining
        assert "?? unrelated.txt" in status_after, status_after
        print("PASS: staged hunk committed; second hunk and unrelated file preserved")
        print("Observed: staged and unstaged diffs, partial-index commit, post-commit status")


if __name__ == "__main__":
    main()
