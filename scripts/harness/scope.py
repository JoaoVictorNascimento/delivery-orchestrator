#!/usr/bin/env python3
"""Check every task change against owned paths, optionally since a base commit."""

from __future__ import annotations

import argparse
import subprocess
from pathlib import PurePosixPath


def git(root: str, *args: str) -> bytes:
    return subprocess.check_output(["git", "-C", root, *args])


def changed_paths(data: bytes) -> list[str]:
    """Parse Git --name-status -z, including both ends of renames/copies."""
    fields = data.split(b"\0")
    paths: list[str] = []
    index = 0
    while index < len(fields) and fields[index]:
        status = fields[index].decode("ascii")
        index += 1
        count = 2 if status.startswith(("R", "C")) else 1
        for _ in range(count):
            paths.append(fields[index].decode("utf-8", "surrogateescape"))
            index += 1
    return paths


def allowed_path(value: str) -> str:
    path = PurePosixPath(value.rstrip("/"))
    if path.is_absolute() or str(path) == "." or ".." in path.parts:
        raise argparse.ArgumentTypeError(f"invalid owned path: {value}")
    return str(path)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", help="Task base commit; includes committed changes since this ancestor")
    parser.add_argument("--allow", action="append", required=True, type=allowed_path,
                        help="Exact owned path or directory prefix; repeatable")
    args = parser.parse_args()
    root = git(".", "rev-parse", "--show-toplevel").decode().strip()
    groups: dict[str, list[str]] = {}
    if args.base:
        try:
            base = git(root, "rev-parse", "--verify", f"{args.base}^{{commit}}").decode().strip()
            subprocess.run(["git", "-C", root, "merge-base", "--is-ancestor", base, "HEAD"],
                           check=True, capture_output=True)
        except subprocess.CalledProcessError:
            parser.error("--base must resolve to an ancestor commit of HEAD")
        committed: set[str] = set()
        for line in git(root, "rev-list", "--parents", "--reverse", f"{base}..HEAD").decode().splitlines():
            commit, *parents = line.split()
            for parent in parents:
                committed.update(changed_paths(git(root, "diff", "--name-status", "-z",
                                                  "--find-renames", parent, commit)))
        groups["committed"] = sorted(committed)
    groups["staged"] = changed_paths(git(root, "diff", "--cached", "--name-status", "-z", "--find-renames"))
    groups["unstaged"] = changed_paths(git(root, "diff", "--name-status", "-z", "--find-renames"))
    groups["untracked"] = [p.decode("utf-8", "surrogateescape") for p in
                           git(root, "ls-files", "--others", "--exclude-standard", "-z").split(b"\0") if p]
    bad = [(group, name) for group, names in groups.items() for name in names
           if not any(name == owner or name.startswith(owner + "/") for owner in args.allow)]
    for group, name in bad:
        print(f"OUT OF SCOPE [{group}] {name}")
    counts = ", ".join(f"{group}={len(names)}" for group, names in groups.items())
    print(f"Scope: {counts}; {len(bad)} outside declared ownership")
    return bool(bad)


if __name__ == "__main__":
    raise SystemExit(main())
