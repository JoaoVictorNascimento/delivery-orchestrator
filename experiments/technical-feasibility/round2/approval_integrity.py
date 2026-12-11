"""Approved-content integrity using an immutable Git tree.

A worktree fingerprint can detect drift. Publication is allowed only after the
commit object that will be published has the approved tree. This experiment
publishes only to a disposable local bare repository.
"""

from __future__ import annotations

from hashlib import sha256
import os
from pathlib import Path
import subprocess

from common import ExperimentError, assert_no_network_remote, git, init_repo


def worktree_fingerprint(repo: Path, paths: list[str]) -> str:
    digest = sha256()
    for path in sorted(paths):
        file_path = repo / path
        digest.update(path.encode())
        if file_path.exists():
            digest.update(file_path.read_bytes())
        else:
            digest.update(b"<deleted>")
    return digest.hexdigest()


def _git_bytes(repo: Path, *args: str, env: dict[str, str] | None = None) -> str:
    assert_no_network_remote(repo)
    result = subprocess.run(
        ["git", "-C", str(repo), *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        env=env,
        check=False,
    )
    if result.returncode != 0:
        raise ExperimentError(result.stderr.strip()[:400])
    return result.stdout.strip()


def seal_tree(repo: Path, selections: dict[str, str]) -> str:
    """Build a tree from explicit blob sources.

    selections maps a path to "index", "worktree", or "delete".
    Unlisted paths stay at their HEAD blob, so unrelated edits are excluded.
    """
    index_path = repo / ".git" / "approval-index"
    if index_path.exists():
        index_path.unlink()
    env = os.environ.copy()
    env["GIT_INDEX_FILE"] = str(index_path)
    _git_bytes(repo, "read-tree", "HEAD", env=env)
    for path, source in selections.items():
        if source == "delete":
            _git_bytes(repo, "update-index", "--force-remove", "--", path, env=env)
            continue
        if source == "index":
            # Read the repository index, not the temporary approval index.
            blob = _git_bytes(repo, "rev-parse", f":{path}")
            mode = "100644"
        elif source == "worktree":
            file_path = repo / path
            blob = _git_bytes(repo, "hash-object", "-w", str(file_path))
            mode = "100755" if os.access(file_path, os.X_OK) else "100644"
        else:
            raise ExperimentError(f"unknown seal source {source}")
        _git_bytes(repo, "update-index", "--add", "--cacheinfo", f"{mode},{blob},{path}", env=env)
    tree = _git_bytes(repo, "write-tree", env=env)
    index_path.unlink(missing_ok=True)
    return tree


def commit_tree(repo: Path, tree: str, parent: str, message: str) -> str:
    return _git_bytes(repo, "commit-tree", tree, "-p", parent, "-m", message)


def advance_branch(repo: Path, sha: str) -> None:
    parent = git(repo, "rev-parse", "HEAD").strip()
    if git(repo, "rev-parse", f"{sha}^").strip() != parent:
        raise ExperimentError("refusing to advance onto a commit that is not a child of HEAD")
    git(repo, "update-ref", "refs/heads/main", sha, parent)


def publication_allowed(repo: Path, sha: str, approved_tree: str) -> bool:
    actual = git(repo, "rev-parse", f"{sha}^{{tree}}").strip()
    return actual == approved_tree


def publish_local(repo: Path, bare: Path, sha: str, approved_tree: str, sandbox: Path) -> str:
    if not publication_allowed(repo, sha, approved_tree):
        raise ExperimentError("publication rejected because the commit tree differs from approval")
    bare_resolved = bare.resolve()
    if not str(bare_resolved).startswith(str(sandbox.resolve())):
        raise ExperimentError("publication target escaped the disposable sandbox")
    assert_no_network_remote(repo)
    result = subprocess.run(
        ["git", "-C", str(repo), "push", str(bare_resolved), f"{sha}:refs/heads/main"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise ExperimentError(result.stderr.strip()[:400])
    published = subprocess.run(
        ["git", "--git-dir", str(bare_resolved), "rev-parse", "refs/heads/main"],
        stdout=subprocess.PIPE,
        text=True,
        check=True,
    ).stdout.strip()
    if published != sha:
        raise ExperimentError("published SHA differs from the authorized commit")
    return published


def run_checks() -> list[str]:
    import tempfile

    from common import check

    with tempfile.TemporaryDirectory(prefix="do-m021-integrity-") as temp:
        sandbox = Path(temp)
        repo = init_repo(sandbox / "repo")
        (repo / "tracked.txt").write_text("keep-a\nkeep-b\n")
        (repo / "remove.txt").write_text("gone later\n")
        (repo / "binary.bin").write_bytes(b"\x00\x01base")
        git(repo, "add", "tracked.txt", "remove.txt", "binary.bin")
        git(repo, "commit", "-qm", "baseline")
        baseline = git(repo, "rev-parse", "HEAD").strip()

        tracked = repo / "tracked.txt"
        tracked.write_text("changed-a\nkeep-b\n")
        patch = (
            "diff --git a/tracked.txt b/tracked.txt\n"
            "--- a/tracked.txt\n+++ b/tracked.txt\n"
            "@@ -1,2 +1,2 @@\n-keep-a\n+changed-a\n keep-b\n"
        )
        git(repo, "apply", "--cached", "--unidiff-zero", input_text=patch)
        tracked.write_text("changed-a\nchanged-b\n")
        (repo / "added.txt").write_text("added\n")
        (repo / "binary.bin").write_bytes(b"\x00\x01approved")
        (repo / "remove.txt").unlink()
        (repo / "unrelated.txt").write_text("leave me untracked\n")

        selections = {
            "tracked.txt": "index",
            "added.txt": "worktree",
            "binary.bin": "worktree",
            "remove.txt": "delete",
        }
        approved_paths = list(selections)
        fingerprint = worktree_fingerprint(repo, approved_paths)
        tree = seal_tree(repo, selections)
        approval = {"tree": tree, "parent": baseline, "fingerprint": fingerprint, "decision": "approved"}

        tracked.write_text("changed-a\nmutated-after-approval\n")
        mutated_fingerprint = worktree_fingerprint(repo, approved_paths)
        check(mutated_fingerprint != approval["fingerprint"], "worktree mutation did not change the fingerprint")
        resealed = seal_tree(repo, {**selections, "tracked.txt": "worktree"})
        check(resealed != approval["tree"], "mutation stayed inside the approved tree")
        weak_publish = publication_allowed(repo, baseline, approval["tree"])
        check(not weak_publish, "old HEAD must not satisfy the approved tree")
        check(
            worktree_fingerprint(repo, ["unrelated.txt"]) != approval["fingerprint"],
            "unrelated fingerprint collision check was not distinct",
        )

        tracked.write_text("changed-a\nchanged-b\n")
        restored = seal_tree(repo, selections)
        check(restored == approval["tree"], "restored delivery content did not match the approved tree")
        first = commit_tree(repo, approval["tree"], baseline, "logical change")
        check(publication_allowed(repo, first, approval["tree"]), "sealed commit tree drifted")
        advance_branch(repo, first)
        committed_text = git(repo, "show", "HEAD:tracked.txt")
        check(committed_text == "changed-a\nkeep-b\n", "commit did not contain the staged hunk only")
        check("changed-b" in (repo / "tracked.txt").read_text(), "unstaged hunk was overwritten")
        check((repo / "unrelated.txt").exists(), "unrelated file was removed")
        check(git(repo, "ls-tree", "-r", "--name-only", "HEAD").find("unrelated.txt") < 0, "unrelated file was committed")
        check("remove.txt" not in git(repo, "ls-tree", "-r", "--name-only", "HEAD"), "deleted file remained")
        binary = subprocess.run(
            ["git", "-C", str(repo), "show", "HEAD:binary.bin"],
            stdout=subprocess.PIPE,
            check=True,
        ).stdout
        check(binary == b"\x00\x01approved", "binary content was not committed")

        # Granular second commit: include the previously unstaged hunk and keep the same final approval.
        final_selections = dict(selections)
        final_tree = seal_tree(repo, {**final_selections, "tracked.txt": "worktree"})
        second = commit_tree(repo, final_tree, first, "second logical change")
        ancestor = subprocess.run(
            ["git", "-C", str(repo), "merge-base", "--is-ancestor", first, second],
            check=False,
        ).returncode
        check(ancestor == 0, "granular commit was not an ancestor of the final commit")
        advance_branch(repo, second)
        check(git(repo, "rev-parse", "HEAD^{tree}").strip() == final_tree, "final HEAD tree drifted")

        bare = sandbox / "remote.git"
        subprocess.run(["git", "init", "--bare", "-q", str(bare)], check=True)
        try:
            publish_local(repo, bare, baseline, final_tree, sandbox)
        except ExperimentError:
            pass
        else:
            raise ExperimentError("an older SHA was published")
        published = publish_local(repo, bare, second, final_tree, sandbox)
        check(published == second, "local publication did not store the authorized commit")
        moved = git(repo, "rev-parse", "HEAD").strip()
        git(repo, "update-ref", "refs/heads/main", baseline, moved)
        check(not publication_allowed(repo, git(repo, "rev-parse", "HEAD").strip(), final_tree), "moved HEAD still looked publishable")
        git(repo, "update-ref", "refs/heads/main", second, baseline)
    return ["commit tree verification rejected stale and unrelated content before local publication"]
