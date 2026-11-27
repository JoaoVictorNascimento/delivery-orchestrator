"""Guarded helpers for the explicitly allowlisted GitLab.com laboratory."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
from typing import Any

HOST = "gitlab.com"
MANIFEST = Path.home() / ".local" / "share" / "delivery-orchestrator" / "round3-gitlab-lab.json"


class LabGuardError(RuntimeError):
    """Raised when an operation cannot be proven to target the isolated lab."""


def manifest() -> dict[str, Any]:
    if not MANIFEST.is_file() or (MANIFEST.stat().st_mode & 0o077):
        raise LabGuardError("private laboratory allowlist is missing or not private")
    data = json.loads(MANIFEST.read_text(encoding="utf-8"))
    if data.get("host") != HOST or data.get("visibility") != "private":
        raise LabGuardError("laboratory host or visibility does not match the allowlist")
    if not data.get("project_id") or not data.get("owner_id"):
        raise LabGuardError("laboratory identity is incomplete")
    if data.get("default_branch") != "main":
        raise LabGuardError("laboratory default branch changed unexpectedly")
    if not str(data.get("http_url", "")).startswith(f"https://{HOST}/"):
        raise LabGuardError("laboratory HTTP remote is outside the host allowlist")
    return data


def git_env() -> dict[str, str]:
    allowed = {
        "PATH", "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "LC_CTYPE", "TMPDIR", "TERM"
    }
    env = {key: value for key, value in os.environ.items() if key in allowed}
    env.update(
        {
            "GIT_CONFIG_GLOBAL": os.devnull,
            "GIT_CONFIG_SYSTEM": os.devnull,
            "GIT_CONFIG_NOSYSTEM": "1",
            "GIT_CONFIG_COUNT": "2",
            "GIT_CONFIG_KEY_0": "credential.helper",
            "GIT_CONFIG_VALUE_0": "!glab auth git-credential",
            "GIT_CONFIG_KEY_1": "credential.useHttpPath",
            "GIT_CONFIG_VALUE_1": "true",
            "GIT_TERMINAL_PROMPT": "0",
        }
    )
    return env


def git(repo: Path, *args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", "-C", str(repo), *args],
        env=git_env(),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        check=check,
        stdin=subprocess.DEVNULL,
    )


def api(endpoint: str, *options: str, check: bool = True) -> subprocess.CompletedProcess[str]:
    """Call glab with explicit host; callers must pass the exact lab project ID."""
    if endpoint.startswith("/") or endpoint.startswith("http"):
        raise LabGuardError("API endpoint must be a host-local path")
    allowed = {"PATH", "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "LC_CTYPE", "TMPDIR"}
    env = {key: value for key, value in os.environ.items() if key in allowed}
    return subprocess.run(
        ["glab", "api", endpoint, "--hostname", HOST, *options],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        check=check,
        stdin=subprocess.DEVNULL,
    )


def verify_remote_project() -> dict[str, Any]:
    data = manifest()
    project = json.loads(api(f"projects/{data['project_id']}").stdout)
    namespace = project.get("namespace") or {}
    owner = project.get("owner") or {}
    valid = (
        project.get("id") == data["project_id"]
        and project.get("path_with_namespace") == data["project_path"]
        and project.get("visibility") == "private"
        and project.get("default_branch") == "main"
        and namespace.get("kind") == "user"
        and namespace.get("path") == data["namespace"]
        and owner.get("id") == data["owner_id"]
        and project.get("ssh_url_to_repo") == data["ssh_url"]
        and project.get("http_url_to_repo") == data["http_url"]
    )
    if not valid:
        raise LabGuardError("remote project no longer matches the private lab allowlist")
    return project


def verify_git_target(repo: Path) -> dict[str, Any]:
    data = manifest()
    expected_repo = Path(data["local_directory"]).resolve()
    approved_clones = {Path(item).resolve() for item in data.get("remote_test_clones", [])}
    if repo.resolve() != expected_repo and repo.resolve() not in approved_clones:
        raise LabGuardError("working directory is not the allowlisted laboratory clone")
    remotes = git(repo, "remote").stdout.splitlines()
    raw = git(repo, "config", "--local", "--get-all", "remote.origin.url", check=False)
    effective = git(repo, "remote", "get-url", "--push", "--all", "origin", check=False)
    push_url = git(repo, "config", "--local", "--get-all", "remote.origin.pushurl", check=False)
    rewrites = git(repo, "config", "--local", "--get-regexp", r"^url\..*\.insteadof$", check=False)
    valid = (
        remotes == ["origin"]
        and raw.returncode == 0
        and raw.stdout.splitlines() == [data["http_url"]]
        and effective.returncode == 0
        and effective.stdout.splitlines() == [data["http_url"]]
        and push_url.returncode != 0
        and rewrites.returncode != 0
    )
    if not valid:
        raise LabGuardError("effective Git push destination is not exactly the allowlisted project")
    return {
        "remote_count": len(remotes),
        "push_url_count": len(effective.stdout.splitlines()),
        "target_matches": True,
        "global_and_system_config_disabled": True,
        "local_url_rewrites_absent": True,
    }


def verify_before_mutation(repo: Path) -> tuple[dict[str, Any], dict[str, Any]]:
    """Re-read GitLab identity and effective push target immediately before a write."""
    project = verify_remote_project()
    target = verify_git_target(repo)
    return project, target

