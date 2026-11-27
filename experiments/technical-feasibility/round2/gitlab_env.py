"""Read-only GitLab environment probe.

Project and merge-request resources are not requested.
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess


def _redact(text: str) -> str:
    text = re.sub(r"https?://\S+", "[url]", text)
    text = re.sub(r"\b[\w.+-]+@[\w.-]+\b", "[email]", text)
    text = re.sub(r"\b(?:\d{1,3}\.){3}\d{1,3}\b", "[ip]", text)
    text = re.sub(r"\b[a-z0-9.-]+\.[a-z]{2,}\b", "[host]", text, flags=re.IGNORECASE)
    return text


def _run(args: list[str]) -> tuple[int, str]:
    if shutil.which(args[0]) is None:
        return 127, ""
    completed = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False)
    return completed.returncode, completed.stdout


def collect() -> dict:
    executable = shutil.which("glab")
    report: dict = {
        "cli_present": bool(executable),
        "projects_requested": False,
        "merge_requests_requested": False,
        "repository_files_requested": False,
        "writes_attempted": False,
    }
    if not executable:
        report["classification_hint"] = "BLOCKED"
        return report
    version = subprocess.run([executable, "version"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False)
    report["version_present"] = version.returncode == 0 and "glab" in version.stdout
    code, body = _run([executable, "api", "version"])
    report["version_endpoint_ok"] = code == 0
    if code == 0:
        report["version_keys"] = sorted(json.loads(body).keys())
    code, body = _run([executable, "api", "user"])
    report["user_endpoint_ok"] = code == 0 and len(body) > 2
    report["user_body_retained"] = False
    code, body = _run([executable, "api", "personal_access_tokens/self"])
    report["token_metadata_ok"] = code == 0
    if code == 0:
        payload = json.loads(body)
        report["scopes"] = sorted(payload.get("scopes") or [])
        report["token_active"] = bool(payload.get("active")) and not bool(payload.get("revoked"))
        report["token_identifiers_retained"] = False
    status = subprocess.run([executable, "auth", "status"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, check=False)
    redacted = _redact(status.stdout)
    report["auth_status_ok"] = status.returncode == 0
    report["git_transport_ssh"] = "ssh" in status.stdout.lower()
    report["api_transport_https"] = "https" in status.stdout.lower()
    report["auth_status_redacted_excerpt_has_host"] = "[host]" in redacted or "[url]" in redacted
    report["raw_auth_status_retained"] = False
    return report


def run_checks() -> list[str]:
    from common import check

    report = collect()
    check(report["projects_requested"] is False, "project resources were requested")
    check(report["writes_attempted"] is False, "a write was attempted")
    check(report["cli_present"] is True, "glab is not available")
    check(report["version_endpoint_ok"] is True, "version endpoint failed")
    check(report["user_endpoint_ok"] is True, "user endpoint failed")
    check("read_api" in report["scopes"], "read_api scope was not observed")
    check("read_user" in report["scopes"], "read_user scope was not observed")
    check(report["token_identifiers_retained"] is False, "token identifiers were retained")
    check(report["git_transport_ssh"] is True, "git transport was not reported as ssh")
    print("GITLAB_ENV " + json.dumps(report, sort_keys=True))
    return ["GitLab CLI authenticated for read endpoints; no project resource was requested"]
