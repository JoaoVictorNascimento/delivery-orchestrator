"""Dummy credential-handling checks.

This module does not read, print, rotate, or modify real credentials.
"""

from __future__ import annotations

import os
import subprocess
import sys
import tempfile
from pathlib import Path

from common import sanitized_subprocess_env


def redact(text: str, secrets: list[str]) -> str:
    redacted = text
    for secret in secrets:
        if secret:
            redacted = redacted.replace(secret, "[REDACTED]")
    return redacted


def command_without_secrets(argv: list[str], secrets: list[str]) -> list[str]:
    for argument in argv:
        for secret in secrets:
            if secret and secret in argument:
                raise ValueError("credential value in process arguments")
    return argv


def run_checks() -> list[str]:
    from common import check

    secret = "dummy-do-m021-not-a-real-secret"
    leaked = f"authorization={secret} host=example.invalid"
    check(secret not in redact(leaked, [secret]), "redaction left the dummy secret in place")
    try:
        command_without_secrets(["tool", "--token", secret], [secret])
    except ValueError:
        pass
    else:
        raise ValueError("argv secret was accepted")
    safe_argv = command_without_secrets(["tool", "--credential-ref", "keychain:do-m021-r2-dummy"], [secret])
    check(secret not in " ".join(safe_argv), "safe argv contained the dummy secret")

    parent = dict(os.environ)
    parent["DUMMY_DO_M021_SECRET"] = secret
    parent["PATH"] = os.environ.get("PATH", "")
    child_env = sanitized_subprocess_env(parent)
    check("DUMMY_DO_M021_SECRET" not in child_env, "secret variable was inherited")
    check("GITHUB_TOKEN" not in child_env, "token variable was inherited")
    probe = subprocess.run(
        [sys.executable, "-c", "import os; print('LEAK' if 'DUMMY_DO_M021_SECRET' in os.environ else 'CLEAN')"],
        env=child_env,
        stdout=subprocess.PIPE,
        text=True,
        check=True,
    )
    check(probe.stdout.strip() == "CLEAN", "child process observed the dummy secret")

    reference = {"store": "keychain", "service": "do-m021-r2-dummy", "account": "experiment"}
    check(secret not in str(reference), "credential reference stored the secret value")

    keychain_result = _disposable_keychain(secret)
    check(keychain_result == "removed", keychain_result)
    return ["dummy redaction, argv rejection, environment filtering, and disposable keychain checks passed"]


def _disposable_keychain(secret: str) -> str:
    security = "security"
    with tempfile.TemporaryDirectory(prefix="do-m021-keychain-") as temp:
        keychain = str(Path(temp) / "experiment.keychain-db")
        original = subprocess.run(
            [security, "list-keychains", "-d", "user"],
            stdout=subprocess.PIPE,
            text=True,
            check=True,
        ).stdout
        listed = [item.strip().strip('"') for item in original.splitlines() if item.strip()]
        try:
            subprocess.run([security, "create-keychain", "-p", "dummy-password", keychain], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            subprocess.run([security, "unlock-keychain", "-p", "dummy-password", keychain], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            subprocess.run(
                [security, "add-generic-password", "-s", "do-m021-r2-dummy", "-a", "experiment", "-w", secret, keychain],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
            )
            found = subprocess.run(
                [security, "find-generic-password", "-s", "do-m021-r2-dummy", "-a", "experiment", "-w", keychain],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                check=True,
            ).stdout.strip()
            if found != secret:
                return "disposable keychain did not round-trip the dummy value"
            subprocess.run(
                [security, "delete-generic-password", "-s", "do-m021-r2-dummy", "-a", "experiment", keychain],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
            )
            missing = subprocess.run(
                [security, "find-generic-password", "-s", "do-m021-r2-dummy", "-a", "experiment", keychain],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
            if missing.returncode == 0:
                return "disposable keychain entry was not removed"
        finally:
            subprocess.run([security, "delete-keychain", keychain], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
            if listed:
                subprocess.run([security, "list-keychains", "-d", "user", "-s", *listed], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return "removed"
