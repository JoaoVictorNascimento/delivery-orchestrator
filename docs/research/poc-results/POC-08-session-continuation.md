# POC-08 — Agent Session Continuation

- **Objective / hypothesis:** Existing agent sessions can resume after interruption, with checkpoint recovery as a fallback.
- **Environment / preconditions:** Codex CLI `0.169.0-alpha.11.1`; no session identifier retained from the bounded ephemeral POC-02 invocation. Cursor CLI absent.
- **Procedure / sanitized command:** `codex exec resume --help`; `codex exec fork --help`. No session resumed and no process was interrupted.
- **Observed result:** Installed Codex CLI help accepts a session UUID/name and supports `resume --last`, `--ephemeral`, JSON events and worktrees. Cursor docs describe resumption. These interfaces do not prove recovery after process/application restart.
- **Evidence:** Captured help command output; POC-02; [Codex non-interactive mode](https://developers.openai.com/codex/non-interactive-mode); [Cursor CLI](https://cursor.com/docs/cli/using).
- **Limitations / failures:** No resume/fork invocation, process kill, app restart, human intervention, expiration or unavailable-session case tested. Cursor unavailable.
- **Alternatives:** Store workflow checkpoints and start a new session with bounded structured context whenever resume fails; reconcile side effects before continuing.
- **Security / privacy:** Persist only task context needed for continuation, with safe paths and redaction; never assume the prior transcript is safe to replay.
- **Architecture impact:** Treat provider session IDs as optional adapter handles, not durable workflow identity; checkpoint storage remains Orchestrator-owned.
- **Reproduction:** Run a multi-step synthetic Codex task, retain session ID in a private temporary fixture, terminate the process, resume in the same workspace, then separately test restart recovery.
- **Classification:** **PARTIAL** — resume interface observed; interruption/recovery behavior not experimentally validated.
