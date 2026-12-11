# POC-08B — Session Continuation and Interruption Recovery

- **Objective:** Test provider session continuation and show that workflow recovery does not depend on it.
- **Acceptance criteria:** Resume a completed session, send a second instruction, interrupt an owned process, resume that session when supported, start from a checkpoint in a new session, reject an invalid session, and reconstruct context without confusing session identity with delivery identity.
- **Environment:** Cursor Agent `2026.11.22-e9042b2` with `--trust`. Codex CLI `0.172.0` with `--ignore-user-config`. Only processes started by the probe were signalled.
- **Tool versions:** As in the environment inventory.
- **Reproduction:** Provider probes. Cancellation used SIGTERM on the probe process group after the run had started.
- **Sanitized evidence:** Cursor resume after a successful write exited 0. Cursor cancellation exited 143, and a later resume exited 0. Codex resume after a successful write exited 0 with a new per-turn usage object. A non-ephemeral Codex run was interrupted with exit -15 after `turn.started` and `command_execution` started; resume of that session exited 0. Codex resume of an all-zero session id exited 1. A new ephemeral Codex session read the disposable workspace after a checkpoint-style prompt and exited 0. Reply text was not retained.
- **Observed results:** Provider session continuation works for both CLIs in these bounded cases, including Codex after SIGTERM. The orchestrator checkpoint used by POC-15 is a different identity: it restored workflow state without a provider session. Delivery identity was the disposable repository and its commits, not the provider session id.
- **Limitations:** The first Cursor invalid-session attempt was rejected for workspace trust before session lookup. Cursor resume reply text was not retained, so success is exit status and a result event, not a checked phrase. Interrupted Codex usage for the killed turn was absent, which is expected because `turn.completed` did not occur.
- **Security considerations:** Session identifiers were kept in process memory and were not written to the repository. No unrelated agent process was signalled.
- **Remaining risks:** Sessions can expire or be unavailable. Recovery must still work from the checkpoint and workspace.
- **Architectural implications:** Keep four identifiers separate: provider session, orchestrator execution, delivery, and workflow checkpoint. Provider resume is an optimization. `turn.completed` does not release workspace ownership and does not by itself mean the process exited.
- **Classification:** **PASS** for the continuation and interruption cases that were actually executed.
