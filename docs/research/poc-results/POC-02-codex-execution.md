# POC-02 — Codex Programmatic Execution

- **Objective / hypothesis:** Installed Codex can execute a bounded task non-interactively in an isolated working directory and emit structured events with a process exit code.
- **Environment / preconditions:** macOS 26.5.2 arm64, Codex CLI `0.169.0-alpha.11.1` (extension-provided), Git 2.51.0, Node 22.17.1. Fresh temporary Git repository; read-only agent sandbox; ephemeral session.
- **Procedure / sanitized command:** `codex exec --json --ephemeral --sandbox read-only -C <temporary-repository> 'Reply with exactly: synthetic-ok'`.
- **Observed result:** Exit code `0`; JSONL event types included `thread.started`, `turn.started`, `item.completed` (3), `turn.completed`. This is a real local invocation. Auth source, exact final response, session identifier and error paths were not retained or validated. CLI help lists resume/fork and app-server commands.
- **Evidence:** [Environment inventory](../ENVIRONMENT_INVENTORY.md); captured sanitized event type counts in this report; [reproduction script](../../../experiments/technical-feasibility/codex/poc02_codex_exec.py); [Codex non-interactive mode](https://developers.openai.com/codex/non-interactive-mode); [App Server](https://developers.openai.com/codex/app-server).
- **Limitations / failures:** One successful, no-tool task only. No write, command-tool, file-change, failure, process termination, app-server or SDK behavior tested. Subscription-vs-API authentication remains unknown.
- **Alternatives:** Evaluate the installed CLI for bounded batch runs and app-server/SDK separately for a long-lived product adapter; retain capability checks and a manual fallback.
- **Security / privacy:** Only a synthetic prompt and temporary repository were used; raw logs/stderr were withheld and discarded. Read-only sandbox and `--ephemeral` were used.
- **Architecture impact:** A Codex executor is technically plausible, but model/provider identity, durable session handling and error mapping need further evidence.
- **Reproduction:** Run `python3 experiments/technical-feasibility/codex/poc02_codex_exec.py` only when the configured provider/account is appropriate; it creates a fresh temporary repository and emits event counts, allowlisted usage fields and exit code only.
- **Classification:** **PARTIAL** — real non-interactive structured execution and exit status validated; remaining lifecycle and auth requirements untested.
