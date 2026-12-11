"""Shared helpers for disposable M02.1 Round 2 experiments."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path


class ExperimentError(AssertionError):
    """A feasibility check failed."""


def check(condition: bool, message: str) -> None:
    if not condition:
        raise ExperimentError(message)


def _git_dir_exists(repo: Path) -> bool:
    git_dir = repo / ".git"
    return git_dir.exists() or git_dir.is_file()


def assert_no_network_remote(repo: Path) -> None:
    """Refuse Git remotes that are not local filesystem paths."""
    if not _git_dir_exists(repo):
        return
    result = subprocess.run(
        ["git", "-C", str(repo), "remote", "-v"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        check=False,
    )
    for line in result.stdout.splitlines():
        parts = line.split()
        if len(parts) < 2:
            continue
        url = parts[1]
        if url.startswith("/") or url.startswith("file://"):
            resolved = url[7:] if url.startswith("file://") else url
            if resolved.startswith("/"):
                continue
        raise ExperimentError(f"refusing non-local Git remote {parts[0]}")


def git(repo: Path, *args: str, input_text: str | None = None) -> str:
    assert_no_network_remote(repo)
    result = subprocess.run(
        ["git", "-C", str(repo), *args],
        input=input_text,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if result.returncode != 0:
        detail = result.stderr.strip().replace("\n", " ")[:400]
        raise ExperimentError(f"git {' '.join(args)} failed ({result.returncode}): {detail}")
    return result.stdout


def init_repo(path: Path) -> Path:
    path.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["git", "init", "-q", "-b", "main", str(path)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        check=True,
    )
    # Local identity inside the disposable repository only.
    git(path, "config", "user.name", "Synthetic Experiment")
    git(path, "config", "user.email", "synthetic@example.invalid")
    return path


def git_common_dir(repo: Path) -> Path:
    raw = git(repo, "rev-parse", "--git-common-dir").strip()
    path = Path(raw)
    if not path.is_absolute():
        path = repo / path
    return path.resolve()


def sanitized_subprocess_env(parent: dict[str, str] | None = None) -> dict[str, str]:
    """Environment for child processes that must not inherit credential variables."""
    source = parent if parent is not None else os.environ
    allowed = {
        "PATH",
        "HOME",
        "USER",
        "LOGNAME",
        "SHELL",
        "LANG",
        "LC_ALL",
        "LC_CTYPE",
        "TMPDIR",
        "TERM",
        "SYSTEMROOT",
    }
    denied_fragments = ("TOKEN", "SECRET", "PASSWORD", "PASSWD", "KEY", "CREDENTIAL", "AUTHORIZATION")
    cleaned: dict[str, str] = {}
    for name in allowed:
        value = source.get(name)
        if value:
            cleaned[name] = value
    for name, value in source.items():
        upper = name.upper()
        if any(fragment in upper for fragment in denied_fragments):
            continue
        if name in cleaned:
            continue
    cleaned["GIT_TERMINAL_PROMPT"] = "0"
    cleaned["GIT_CONFIG_GLOBAL"] = os.devnull
    cleaned["GIT_CONFIG_SYSTEM"] = os.devnull
    return cleaned
