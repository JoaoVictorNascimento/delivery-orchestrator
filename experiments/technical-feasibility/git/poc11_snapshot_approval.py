#!/usr/bin/env python3
"""Prototype deterministic local snapshot hashing and stale-approval rejection."""

from hashlib import sha256
from pathlib import Path
import json
import subprocess
import tempfile


def git(repo: Path, *args: str) -> bytes:
    return subprocess.run(
        ["git", "-C", str(repo), *args], stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, check=True,
    ).stdout


def snapshot(repo: Path) -> str:
    # Include HEAD, index bytes, staged diff, unstaged diff, and untracked file bytes.
    # Git's binary-safe diff includes deletions and binary content for tracked files.
    h = sha256()
    h.update(b"delivery-orchestrator-snapshot-v1\0")
    h.update(git(repo, "rev-parse", "HEAD"))
    for label, data in (
        (b"index", git(repo, "ls-files", "--stage", "-z")),
        (b"cached-diff", git(repo, "diff", "--cached", "--binary", "--no-ext-diff")),
        (b"worktree-diff", git(repo, "diff", "--binary", "--no-ext-diff")),
    ):
        h.update(label + b"\0" + len(data).to_bytes(8, "big") + data)
    names = git(repo, "ls-files", "--others", "--exclude-standard", "-z").split(b"\0")
    for raw in sorted(name for name in names if name):
        path = repo / raw.decode("utf-8", errors="surrogateescape")
        data = path.read_bytes()
        h.update(b"untracked\0" + len(raw).to_bytes(8, "big") + raw)
        h.update(len(data).to_bytes(8, "big") + data)
    return h.hexdigest()


def git_text(repo: Path, *args: str) -> str:
    return git(repo, *args).decode().strip()


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="do-m02-poc11-") as temp:
        container = Path(temp)
        repo = container / "repository"
        repo.mkdir()
        subprocess.run(["git", "init", "-q", str(repo)], check=True)
        git_text(repo, "config", "user.name", "Synthetic Experiment")
        git_text(repo, "config", "user.email", "synthetic@example.invalid")
        (repo / "tracked.txt").write_bytes(b"baseline\n")
        (repo / "deleted.txt").write_text("delete me\n")
        git(repo, "add", "tracked.txt", "deleted.txt")
        git(repo, "commit", "-qm", "baseline")

        (repo / "tracked.txt").write_bytes(b"approved content\n")
        (repo / "staged.bin").write_bytes(b"\x00\x01approved\xff")
        git(repo, "add", "staged.bin")
        (repo / "untracked.txt").write_text("relevant untracked content\n")
        (repo / "deleted.txt").unlink()

        approved = snapshot(repo)
        approval = {"snapshot_sha256": approved, "decision": "approved"}
        # Keep approval metadata outside the snapshot it describes.
        approval_path = container / "approval.json"
        approval_path.write_text(json.dumps(approval, sort_keys=True) + "\n")
        persisted_approval = json.loads(approval_path.read_text())
        assert persisted_approval["snapshot_sha256"] == snapshot(repo)
        (repo / "tracked.txt").write_bytes(b"changed after approval\n")
        publication_snapshot = snapshot(repo)
        authorized = persisted_approval["snapshot_sha256"] == publication_snapshot
        assert not authorized
        assert len(approved) == 64 and len(publication_snapshot) == 64
        print("PASS: mutation invalidated approval-bound snapshot")
        print("Fingerprint: SHA-256 over HEAD, index metadata, binary-safe staged/worktree diffs, and untracked content")
        print("Included in fixture: staged binary, unstaged edit, untracked file, staged deletion")
        print("Limitation: this prototype does not close filesystem races or atomically bind approval to a remote publication")


if __name__ == "__main__":
    main()
