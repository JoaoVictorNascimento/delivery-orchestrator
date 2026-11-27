#!/usr/bin/env python3
"""Run a minimal Codex JSONL probe and print only sanitized event/usage metadata."""

import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

USAGE_FIELDS = {
    "input_tokens", "cached_input_tokens", "cache_write_input_tokens",
    "output_tokens", "reasoning_output_tokens", "total_tokens",
}


def main() -> int:
    executable = shutil.which("codex")
    if not executable:
        print("BLOCKED: codex executable not found on PATH")
        return 2
    with tempfile.TemporaryDirectory(prefix="do-m02-poc02-") as directory:
        repo = Path(directory)
        init = subprocess.run(
            ["git", "-C", str(repo), "init", "-q"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        if init.returncode:
            print(f"BLOCKED: temporary git init exited {init.returncode}")
            return init.returncode
        run = subprocess.run(
            [executable, "exec", "--json", "--ephemeral", "--sandbox", "read-only",
             "-C", str(repo), "Reply with exactly: synthetic-ok"],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        )
        counts: dict[str, int] = {}
        usage_events: list[dict[str, int | float]] = []
        for line in run.stdout.splitlines():
            try:
                event = json.loads(line)
            except json.JSONDecodeError:
                continue
            event_type = event.get("type")
            if isinstance(event_type, str):
                counts[event_type] = counts.get(event_type, 0) + 1
            usage = event.get("usage")
            if isinstance(usage, dict):
                safe = {key: value for key, value in usage.items()
                        if key in USAGE_FIELDS and isinstance(value, (int, float))}
                if safe:
                    usage_events.append(safe)
        # Never emit raw stdout/stderr, prompts, paths, account data, or session identifiers.
        print(f"exit_code={run.returncode}")
        print("event_counts=" + json.dumps(counts, sort_keys=True))
        print("usage=" + json.dumps(usage_events, sort_keys=True))
        print(f"stderr_bytes={len(run.stderr.encode('utf-8'))}; content withheld")
        return run.returncode


if __name__ == "__main__":
    sys.exit(main())
