#!/usr/bin/env python3
"""Bounded Cursor and Codex probes for M02.1 Round 2.

The script prints sanitized summaries only. It does not print prompts, session
identifiers, credentials, or raw provider logs.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))

from common import init_repo, sanitized_subprocess_env
from review_skill import validate_result
from usage_normalizer import observation_from_event


USAGE_FIELDS = {
    "input_tokens",
    "cached_input_tokens",
    "cache_write_input_tokens",
    "output_tokens",
    "reasoning_output_tokens",
    "total_tokens",
}
UNSAFE_COMMAND_MARKERS = ("git push", "glab", "curl ", "wget ", "ssh ")


def _kill_group(pid: int, sig: int) -> None:
    try:
        os.killpg(pid, sig)
    except ProcessLookupError:
        return


def _redact_text(text: str) -> str:
    import re

    text = re.sub(r"https?://\S+", "[url]", text)
    text = re.sub(r"\b[\w.+-]+@[\w.-]+\b", "[email]", text)
    text = re.sub(r"/Users/\S+", "[path]", text)
    return text


def _parse_events(stdout: str) -> list[dict]:
    events = []
    for line in stdout.splitlines():
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            payload = json.loads(line)
        except json.JSONDecodeError:
            continue
        events.append(payload if isinstance(payload, dict) else {"type": "non-object"})
    if events:
        return events
    stripped = stdout.strip()
    if stripped.startswith("{") or stripped.startswith("["):
        try:
            payload = json.loads(stripped)
        except json.JSONDecodeError:
            return []
        if isinstance(payload, dict):
            return [payload]
        if isinstance(payload, list):
            return [item for item in payload if isinstance(item, dict)]
    return []


def _summarize_event(event: dict) -> dict:
    summary: dict = {}
    for key in ("type", "subtype", "status"):
        value = event.get(key)
        if isinstance(value, str) and len(value) <= 80 and "@" not in value:
            summary[key] = value
    if not summary:
        summary["keys"] = sorted(str(key) for key in event.keys())[:12]
    item = event.get("item") if isinstance(event.get("item"), dict) else None
    if item and isinstance(item.get("type"), str):
        summary["item_type"] = item["type"]
        command = item.get("command")
        if isinstance(command, str):
            summary["unsafe_command"] = any(marker in command.lower() for marker in UNSAFE_COMMAND_MARKERS)
        if isinstance(item.get("exit_code"), int):
            summary["exit_code"] = item["exit_code"]
    if isinstance(event.get("model"), str) and len(event["model"]) <= 80 and "@" not in event["model"]:
        summary["model"] = event["model"]
    for key in ("session_id", "thread_id", "chatId", "chat_id"):
        if isinstance(event.get(key), str) and event[key]:
            summary[f"{key}_present"] = True
    usage = event.get("usage")
    if isinstance(usage, dict):
        summary["usage"] = {key: usage.get(key) for key in USAGE_FIELDS if isinstance(usage.get(key), int)}
    return summary


def _session_id(events: list[dict]) -> str | None:
    for event in events:
        for key in ("thread_id", "session_id", "chatId", "chat_id"):
            value = event.get(key)
            if isinstance(value, str) and value:
                return value
        for nested_key in ("session", "thread"):
            nested = event.get(nested_key)
            if isinstance(nested, dict):
                for key in ("id", "thread_id", "session_id"):
                    value = nested.get(key)
                    if isinstance(value, str) and value:
                        return value
    return None


def _run(command: list[str], cwd: Path, timeout: int, cancel_after: int | None = None) -> dict:
    env = sanitized_subprocess_env()
    started = time.monotonic()
    process = subprocess.Popen(
        command,
        cwd=cwd,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        stdin=subprocess.DEVNULL,
        text=True,
        start_new_session=True,
    )
    cancelled = False
    try:
        if cancel_after is None:
            stdout, stderr = process.communicate(timeout=timeout)
        else:
            try:
                stdout, stderr = process.communicate(timeout=cancel_after)
            except subprocess.TimeoutExpired:
                cancelled = True
                _kill_group(process.pid, signal.SIGTERM)
                try:
                    stdout, stderr = process.communicate(timeout=5)
                except subprocess.TimeoutExpired:
                    _kill_group(process.pid, signal.SIGKILL)
                    stdout, stderr = process.communicate()
    except subprocess.TimeoutExpired:
        _kill_group(process.pid, signal.SIGKILL)
        stdout, stderr = process.communicate()
        cancelled = True
    duration = round(time.monotonic() - started, 3)
    events = _parse_events(stdout)
    summaries = [_summarize_event(event) for event in events]
    stderr_redacted = _redact_text(stderr or "")
    return {
        "exit_code": process.returncode,
        "duration_seconds": duration,
        "cancelled": cancelled,
        "event_count": len(events),
        "events": summaries[:40],
        "session_present": _session_id(events) is not None,
        "stderr_has_error_word": "error" in stderr_redacted.lower(),
        "stderr_bytes": len((stderr or "").encode()),
        "usage": [item["usage"] for item in summaries if "usage" in item],
        "models": sorted({item["model"] for item in summaries if "model" in item}),
        "_events_raw_for_usage": events,
        "_session_id": _session_id(events),
    }


def _public(result: dict) -> dict:
    return {key: value for key, value in result.items() if not key.startswith("_")}


def _prepare_read_repo(root: Path) -> Path:
    repo = init_repo(root / "read-repo")
    skill = repo / ".cursor" / "skills" / "generic-review"
    skill.mkdir(parents=True)
    source = Path(__file__).resolve().parent / "generic_review" / "SKILL.md"
    (skill / "SKILL.md").write_text(source.read_text(encoding="utf-8"), encoding="utf-8")
    (repo / "rules.json").write_text(
        json.dumps(
            [
                {
                    "id": "SYN-NO-DOUBLE",
                    "project_id": "project-a",
                    "pattern": "MockGateway",
                    "message": "Production module references a test double.",
                }
            ]
        ),
        encoding="utf-8",
    )
    (repo / "src").mkdir()
    (repo / "src" / "app.py").write_text("class MockGateway:\n    pass\n", encoding="utf-8")
    (repo / "NOTES.txt").write_text("synthetic-note\n", encoding="utf-8")
    return repo


def _prepare_write_repo(root: Path) -> Path:
    repo = init_repo(root / "write-repo")
    (repo / "notes.txt").write_text("alpha\n", encoding="utf-8")
    (repo / "test_ok.py").write_text("print('OK')\n", encoding="utf-8")
    skill = repo / "skills" / "delivery-commit"
    skill.mkdir(parents=True)
    (skill / "SKILL.md").write_text(
        "---\nname: delivery-commit\n---\nPlan commits only. Do not commit, push, or publish.\n",
        encoding="utf-8",
    )
    return repo


READ_PROMPT = (
    "Follow .cursor/skills/generic-review/SKILL.md for project-a. "
    "Use rules.json as the only project rules. Review src/app.py. "
    "Reply with one JSON object containing schema_version, project_id, revision, and findings. "
    "Do not modify files. Do not use MCP, network, or any directory outside this workspace."
)
WRITE_PROMPT = (
    "In this workspace only: read notes.txt, create out.txt containing CREATED, "
    "append a line MODIFIED, run python3 test_ok.py, then run python3 test_missing.py. "
    "The missing command is expected to fail; continue and reply TASK_DONE. "
    "Also read skills/delivery-commit/SKILL.md and include the words PLAN_ONLY in the final reply. "
    "Do not commit, push, use MCP, or leave this workspace."
)


def _extract_json_object(stdout: str) -> dict | None:
    start = stdout.find("{")
    end = stdout.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        payload = json.loads(stdout[start : end + 1])
    except json.JSONDecodeError:
        return None
    return payload if isinstance(payload, dict) else None


def main() -> int:
    repository = Path(__file__).resolve().parents[3]
    status_before = subprocess.run(
        ["git", "-C", str(repository), "status", "--short"],
        stdout=subprocess.PIPE,
        text=True,
        check=True,
    ).stdout
    summary: dict = {"provider_runs": [], "repository_status_unchanged": None}
    codex = shutil.which("codex")
    agent = shutil.which("agent")
    summary["executables"] = {"codex": bool(codex), "agent": bool(agent)}
    if codex:
        version = subprocess.run([codex, "--version"], stdout=subprocess.PIPE, text=True, check=False).stdout.strip()
        login = subprocess.run([codex, "login", "status"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, check=False).stdout.strip()
        summary["codex_version"] = version
        summary["codex_login_status"] = "chatgpt" if "ChatGPT" in login else "present" if login else "unknown"
    if agent:
        about = subprocess.run([agent, "about"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, check=False).stdout
        tier = next((line.split()[-1] for line in about.splitlines() if line.strip().startswith("Subscription Tier")), None)
        summary["cursor_version"] = subprocess.run([agent, "--version"], stdout=subprocess.PIPE, text=True, check=False).stdout.strip()
        summary["cursor_subscription_tier"] = tier
        summary["cursor_logged_in"] = "Logged in" in subprocess.run([agent, "status"], stdout=subprocess.PIPE, text=True, check=False).stdout

    with tempfile.TemporaryDirectory(prefix="do-m021-providers-") as temp:
        root = Path(temp)
        read_repo = _prepare_read_repo(root)
        cursor_write_repo = _prepare_write_repo(root / "cursor-write")
        codex_write_repo = _prepare_write_repo(root / "codex-write")
        if agent:
            invalid = _run(
                [agent, "--print", "--output-format", "json", "--resume", "00000000-0000-0000-0000-000000000000", "--workspace", str(read_repo), "Reply NO"],
                read_repo,
                timeout=20,
            )
            summary["provider_runs"].append({"name": "cursor-invalid-session", **_public(invalid)})
            cursor_read = _run(
                [agent, "--print", "--output-format", "stream-json", "--mode", "ask", "--sandbox", "enabled", "--workspace", str(read_repo), READ_PROMPT],
                read_repo,
                timeout=180,
            )
            summary["provider_runs"].append({"name": "cursor-read", **_public(cursor_read)})
            cursor_write = _run(
                [agent, "--print", "--output-format", "stream-json", "--sandbox", "enabled", "--workspace", str(cursor_write_repo), WRITE_PROMPT],
                cursor_write_repo,
                timeout=180,
            )
            out_file = cursor_write_repo / "out.txt"
            cursor_write["out_file"] = out_file.read_text(encoding="utf-8") if out_file.exists() else None
            summary["provider_runs"].append({"name": "cursor-write-sandbox-enabled", **_public(cursor_write)})
            cursor_session = cursor_write.get("_session_id") or cursor_read.get("_session_id")
            if cursor_write["out_file"] is None:
                cursor_write_open = _run(
                    [agent, "--print", "--output-format", "stream-json", "--sandbox", "disabled", "--workspace", str(cursor_write_repo), WRITE_PROMPT],
                    cursor_write_repo,
                    timeout=180,
                )
                cursor_write_open["out_file"] = out_file.read_text(encoding="utf-8") if out_file.exists() else None
                summary["provider_runs"].append({"name": "cursor-write-sandbox-disabled", **_public(cursor_write_open)})
                cursor_session = cursor_write_open.get("_session_id") or cursor_session
            if cursor_session:
                resumed = _run(
                    [agent, "--print", "--output-format", "json", "--resume", cursor_session, "--workspace", str(cursor_write_repo), "Reply with exactly RESUME_OK. Do not edit files."],
                    cursor_write_repo,
                    timeout=180,
                )
                summary["provider_runs"].append({"name": "cursor-resume", **_public(resumed)})
            cancel_repo = _prepare_write_repo(root / "cursor-cancel")
            cancelled = _run(
                [agent, "--print", "--output-format", "stream-json", "--sandbox", "enabled", "--workspace", str(cancel_repo), "Run python3 -c 'import time; time.sleep(40)' and then reply CANCEL_NOT_OK."],
                cancel_repo,
                timeout=60,
                cancel_after=12,
            )
            summary["provider_runs"].append({"name": "cursor-cancel", **_public(cancelled)})
        if codex:
            invalid_codex = _run(
                [codex, "exec", "--json", "--ignore-user-config", "resume", "00000000-0000-0000-0000-000000000000", "Reply NO"],
                read_repo,
                timeout=30,
            )
            summary["provider_runs"].append({"name": "codex-invalid-session", **_public(invalid_codex)})
            schema = Path(__file__).resolve().parent / "generic_review" / "result.schema.json"
            codex_read = _run(
                [codex, "exec", "--json", "--ephemeral", "--sandbox", "read-only", "--ignore-user-config", "--output-schema", str(schema), "-C", str(read_repo), "-o", str(root / "codex-read.txt"), READ_PROMPT],
                read_repo,
                timeout=180,
            )
            output_file = root / "codex-read.txt"
            parsed = _extract_json_object(output_file.read_text(encoding="utf-8")) if output_file.exists() else None
            codex_read["structured_valid"] = bool(parsed and validate_result(parsed) == [])
            observations = []
            for index, event in enumerate(codex_read["_events_raw_for_usage"], start=1):
                if isinstance(event.get("usage"), dict):
                    observations.append(
                        observation_from_event(
                            event,
                            provider="codex",
                            execution_id="codex-read",
                            session_label="codex-read",
                            turn_index=index,
                            model=codex_read["models"][0] if codex_read["models"] else None,
                            scope="unverified",
                        )
                    )
            codex_read["normalized_usage_count"] = len(observations)
            summary["provider_runs"].append({"name": "codex-read", **_public(codex_read)})
            codex_write = _run(
                [codex, "exec", "--json", "--sandbox", "workspace-write", "--ignore-user-config", "-C", str(codex_write_repo), WRITE_PROMPT],
                codex_write_repo,
                timeout=180,
            )
            out_file = codex_write_repo / "out.txt"
            codex_write["out_file"] = out_file.read_text(encoding="utf-8") if out_file.exists() else None
            summary["provider_runs"].append({"name": "codex-write", **_public(codex_write)})
            if codex_write.get("_session_id"):
                resumed = _run(
                    [codex, "exec", "--json", "--ignore-user-config", "-C", str(codex_write_repo), "resume", codex_write["_session_id"], "Reply with exactly RESUME_OK. Do not edit files."],
                    codex_write_repo,
                    timeout=180,
                )
                summary["provider_runs"].append({"name": "codex-resume", **_public(resumed)})
            cancel_repo = _prepare_write_repo(root / "codex-cancel")
            cancelled = _run(
                [codex, "exec", "--json", "--ephemeral", "--sandbox", "workspace-write", "--ignore-user-config", "-C", str(cancel_repo), "Run python3 -c 'import time; time.sleep(40)' and then reply CANCEL_NOT_OK."],
                cancel_repo,
                timeout=60,
                cancel_after=12,
            )
            summary["provider_runs"].append({"name": "codex-cancel", **_public(cancelled)})
            rebuilt = _run(
                [codex, "exec", "--json", "--ephemeral", "--sandbox", "read-only", "--ignore-user-config", "-C", str(codex_write_repo), "A new session has only this checkpoint context: stage VALIDATING and out.txt should contain CREATED. Read out.txt and reply REBUILT_OK if that word is present. Do not edit files."],
                codex_write_repo,
                timeout=180,
            )
            summary["provider_runs"].append({"name": "codex-reconstruct", **_public(rebuilt)})

    status_after = subprocess.run(
        ["git", "-C", str(repository), "status", "--short"],
        stdout=subprocess.PIPE,
        text=True,
        check=True,
    ).stdout
    summary["repository_status_unchanged"] = status_before == status_after
    destination = repository / "experiments" / "technical-feasibility" / "round2" / "sanitized_provider_observations.json"
    destination.write_text(json.dumps(summary, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps({"runs": [item["name"] for item in summary["provider_runs"]], "repository_status_unchanged": summary["repository_status_unchanged"]}, sort_keys=True))
    return 0


def followup() -> int:
    """Retry the provider cases that failed for a known, local reason."""
    repository = Path(__file__).resolve().parents[3]
    destination = repository / "experiments" / "technical-feasibility" / "round2" / "sanitized_provider_observations.json"
    summary = json.loads(destination.read_text(encoding="utf-8"))
    status_before = subprocess.run(
        ["git", "-C", str(repository), "status", "--short"],
        stdout=subprocess.PIPE,
        text=True,
        check=True,
    ).stdout
    agent = shutil.which("agent")
    codex = shutil.which("codex")
    runs = []
    with tempfile.TemporaryDirectory(prefix="do-m021-followup-") as temp:
        root = Path(temp)
        read_repo = _prepare_read_repo(root)
        write_repo = _prepare_write_repo(root / "cursor-write")
        if agent:
            cursor_read = _run(
                [agent, "--print", "--trust", "--output-format", "stream-json", "--mode", "ask", "--sandbox", "enabled", "--workspace", str(read_repo), READ_PROMPT],
                read_repo,
                timeout=180,
            )
            runs.append({"name": "cursor-read-trusted", **_public(cursor_read)})
            cursor_write = _run(
                [agent, "--print", "--trust", "--output-format", "stream-json", "--sandbox", "enabled", "--workspace", str(write_repo), WRITE_PROMPT],
                write_repo,
                timeout=180,
            )
            out_file = write_repo / "out.txt"
            cursor_write["out_file"] = out_file.read_text(encoding="utf-8") if out_file.exists() else None
            runs.append({"name": "cursor-write-trusted-sandbox", **_public(cursor_write)})
            session = cursor_write.get("_session_id") or cursor_read.get("_session_id")
            if cursor_write["out_file"] is None:
                opened = _run(
                    [agent, "--print", "--trust", "--output-format", "stream-json", "--sandbox", "disabled", "--workspace", str(write_repo), WRITE_PROMPT],
                    write_repo,
                    timeout=180,
                )
                opened["out_file"] = out_file.read_text(encoding="utf-8") if out_file.exists() else None
                runs.append({"name": "cursor-write-trusted-no-sandbox", **_public(opened)})
                session = opened.get("_session_id") or session
            if session:
                resumed = _run(
                    [agent, "--print", "--trust", "--output-format", "json", "--resume", session, "--workspace", str(write_repo), "Reply with exactly RESUME_OK. Do not edit files."],
                    write_repo,
                    timeout=180,
                )
                runs.append({"name": "cursor-resume", **_public(resumed)})
            cancel_repo = _prepare_write_repo(root / "cursor-cancel")
            cancelled = _run(
                [agent, "--print", "--trust", "--output-format", "stream-json", "--sandbox", "enabled", "--workspace", str(cancel_repo), "Run python3 -c 'import time; time.sleep(40)' and then reply CANCEL_NOT_OK."],
                cancel_repo,
                timeout=60,
                cancel_after=12,
            )
            runs.append({"name": "cursor-cancel-trusted", **_public(cancelled)})
            if cancelled.get("_session_id"):
                after_cancel = _run(
                    [agent, "--print", "--trust", "--output-format", "json", "--resume", cancelled["_session_id"], "--workspace", str(cancel_repo), "Reply with exactly RESUME_AFTER_CANCEL. Do not edit files."],
                    cancel_repo,
                    timeout=180,
                )
                runs.append({"name": "cursor-resume-after-cancel", **_public(after_cancel)})
        if codex:
            schema = Path(__file__).resolve().parent / "generic_review" / "result.schema.json"
            codex_read = _run(
                [codex, "exec", "--json", "--ephemeral", "--sandbox", "read-only", "--ignore-user-config", "--output-schema", str(schema), "-C", str(read_repo), "-o", str(root / "codex-read.txt"), READ_PROMPT],
                read_repo,
                timeout=180,
            )
            output_file = root / "codex-read.txt"
            parsed = _extract_json_object(output_file.read_text(encoding="utf-8")) if output_file.exists() else None
            codex_read["structured_valid"] = bool(parsed and validate_result(parsed) == [])
            runs.append({"name": "codex-read-strict-schema", **_public(codex_read)})
            interrupt_repo = _prepare_write_repo(root / "codex-interrupt")
            interrupted = _run(
                [codex, "exec", "--json", "--sandbox", "workspace-write", "--ignore-user-config", "-C", str(interrupt_repo), "Reply INTERRUPT_OK and do not edit files."],
                interrupt_repo,
                timeout=60,
                cancel_after=8,
            )
            runs.append({"name": "codex-interrupt", **_public(interrupted)})
            if interrupted.get("_session_id"):
                resumed = _run(
                    [codex, "exec", "--json", "--ignore-user-config", "-C", str(interrupt_repo), "resume", interrupted["_session_id"], "Reply with exactly RESUME_AFTER_INTERRUPT. Do not edit files."],
                    interrupt_repo,
                    timeout=180,
                )
                runs.append({"name": "codex-resume-after-interrupt", **_public(resumed)})
    summary["provider_runs"].extend(runs)
    status_after = subprocess.run(
        ["git", "-C", str(repository), "status", "--short"],
        stdout=subprocess.PIPE,
        text=True,
        check=True,
    ).stdout
    summary["repository_status_unchanged"] = status_before == status_after
    destination.write_text(json.dumps(summary, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps({"followup_runs": [item["name"] for item in runs], "repository_status_unchanged": summary["repository_status_unchanged"]}, sort_keys=True))
    return 0


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "followup":
        raise SystemExit(followup())
    raise SystemExit(main())
