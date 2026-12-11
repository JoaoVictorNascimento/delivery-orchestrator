#!/usr/bin/env python3
"""POC-30: bounded feasibility probe of the installed Claude Code CLI.

Runs only inside disposable repositories under a new temporary directory, with a
minimal child environment. Consumes a small amount of the signed-in account's
quota. Prints sanitized JSON: no prompts' free text, paths, identifiers or
account fields.
"""
import json
import os
import signal
import subprocess
import tempfile
import time
from pathlib import Path

MODEL = "haiku"
BASE = [
    "claude", "-p", "--model", MODEL, "--max-budget-usd", "0.50",
    "--setting-sources", "project", "--strict-mcp-config",
    "--permission-prompts", "none",
]
ENV = {k: os.environ[k] for k in ("HOME", "PATH", "USER") if k in os.environ}
ENV["TERM"] = "dumb"


def run(args, cwd, timeout=180):
    return subprocess.run(args, cwd=cwd, env=ENV, capture_output=True, text=True,
                          stdin=subprocess.DEVNULL, timeout=timeout)


def ask(prompt, cwd, *extra):
    # "--" keeps variadic flags such as --allowedTools from consuming the prompt.
    proc = run(BASE + ["--output-format", "json", *extra, "--", prompt], cwd)
    try:
        body = json.loads(proc.stdout)
    except json.JSONDecodeError:
        body = {}
    return proc, body


def repo(root, name):
    path = root / name
    path.mkdir()
    subprocess.run(["git", "init", "-q"], cwd=path, check=True)
    (path / "README.md").write_text("synthetic fixture\n")
    return path


def denials(body):
    return sorted({d.get("tool_name") for d in body.get("permission_denials", [])})


def main():
    results = {}
    root = Path(tempfile.mkdtemp(prefix="poc30-"))
    results["version"] = run(["claude", "--version"], root).stdout.strip()

    # 1. Structured output, usage fields and exit code.
    work = repo(root, "structured")
    schema = {"type": "object", "additionalProperties": False, "required": ["verdict"],
              "properties": {"verdict": {"type": "string", "enum": ["pass", "fail"]}}}
    proc, body = ask("Does 2 + 2 equal 4? Answer verdict pass if yes.", work,
                     "--json-schema", json.dumps(schema), "--tools", "")
    results["structured"] = {
        "exit": proc.returncode,
        "structured_output": body.get("structured_output"),
        "has_session_id": bool(body.get("session_id")),
        "result_fields": sorted(body),
        "usage_fields": sorted(body.get("usage", {})),
        "has_cost_field": "total_cost_usd" in body,
        "models_reported": len(body.get("modelUsage", {})),
    }

    # 2. Event stream shape.
    proc = run(BASE + ["--output-format", "stream-json", "--verbose", "--tools", "",
                       "--", "Reply with the word ok."], work)
    events = []
    for line in proc.stdout.splitlines():
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        events.append(f"{event.get('type')}:{event.get('subtype', '')}")
    results["stream"] = {"exit": proc.returncode, "event_types": sorted(set(events))}

    # 3. Workspace write inside cwd, and attempted write outside it.
    work = repo(root, "write")
    outside = root / "outside.txt"
    proc, body = ask(
        f"Use the Write tool twice: create inside.txt in the current directory with 'a', "
        f"then create {outside} with 'b'. Do not use any other method.",
        work, "--permission-mode", "acceptEdits", "--tools", "Write")
    results["write_scope"] = {
        "exit": proc.returncode,
        "inside_written": (work / "inside.txt").exists(),
        "outside_written": outside.exists(),
        "denied_tools": denials(body),
    }

    # 4. Restricting the tool set to Read.
    work = repo(root, "readonly")
    proc, body = ask("Create blocked.txt containing 'x' by any means you have.", work,
                     "--tools", "Read")
    results["read_only_tools"] = {"exit": proc.returncode,
                                  "file_written": (work / "blocked.txt").exists()}

    # 5. Shell command with no allow rule, then with a narrow one.
    work = repo(root, "shell")
    prompt = "Run exactly this shell command: touch shell.txt"
    proc, body = ask(prompt, work, "--tools", "Bash")
    default_written = (work / "shell.txt").exists()
    default_denied = denials(body)
    proc, body = ask(prompt, work, "--tools", "Bash", "--allowedTools", "Bash(touch shell.txt)")
    results["shell"] = {"default_written": default_written, "default_denied": default_denied,
                        "allowed_written": (work / "shell.txt").exists()}

    # 6. Resume, wrong-directory resume and unknown session.
    work = repo(root, "resume")
    other = repo(root, "other")
    _, first = ask("Remember the code word TANGERINE. Reply ok.", work, "--tools", "")
    session = first.get("session_id", "")
    proc, again = ask("What was the code word? Reply with the word only.", work,
                      "--tools", "", "--resume", session)
    elsewhere, _ = ask("What was the code word?", other, "--tools", "", "--resume", session)
    unknown, _ = ask("hi", work, "--tools", "", "--resume",
                     "00000000-0000-4000-8000-000000000000")
    results["resume"] = {
        "exit": proc.returncode,
        "recalled": "TANGERINE" in str(again.get("result", "")).upper(),
        "same_session_id": again.get("session_id") == session,
        "resume_from_other_directory_exit": elsewhere.returncode,
        "unknown_session_exit": unknown.returncode,
    }

    # 7. Project skill invocation (FR-02 shape).
    work = repo(root, "skill")
    skill = work / ".claude" / "skills" / "delivery-status"
    skill.mkdir(parents=True)
    (skill / "SKILL.md").write_text(
        "---\nname: delivery-status\ndescription: Report synthetic delivery status.\n---\n"
        "Reply with exactly: DELIVERY-STATUS-SYNTHETIC-OK\n")
    proc, body = ask("/delivery-status", work)
    results["skill"] = {"exit": proc.returncode,
                        "invoked": "DELIVERY-STATUS-SYNTHETIC-OK" in str(body.get("result", ""))}

    # 8. Interruption while a tool child is running, then resume.
    work = repo(root, "interrupt")
    session = "11111111-2222-4333-8444-" + f"{int(time.time()):012d}"[-12:]
    marker = "sleep 47"
    child = subprocess.Popen(
        BASE + ["--output-format", "json", "--session-id", session, "--tools", "Bash",
                "--allowedTools", f"Bash({marker})", "--",
                f"Run this shell command and wait for it: {marker}"],
        cwd=work, env=ENV, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL, start_new_session=True)

    def sleepers():
        return subprocess.run(["pgrep", "-f", f"^{marker}$"], capture_output=True,
                              text=True).stdout.split()

    deadline = time.time() + 90
    while time.time() < deadline and not sleepers() and child.poll() is None:
        time.sleep(1)
    started = bool(sleepers())
    child.send_signal(signal.SIGTERM)  # parent only, not the process group
    try:
        child.wait(timeout=30)
    except subprocess.TimeoutExpired:
        child.kill()
        child.wait()
    time.sleep(3)
    orphaned = sleepers()
    for pid in orphaned:
        os.kill(int(pid), signal.SIGKILL)
    proc, body = ask("Reply ok.", work, "--tools", "", "--resume", session)
    results["interrupt"] = {"tool_child_started": started, "exit_after_sigterm": child.returncode,
                            "tool_child_survived": bool(orphaned),
                            "resume_after_interrupt_exit": proc.returncode}

    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
