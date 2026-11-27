# POC-27 — Workflow Recovery

- **Objective:** Re-read remote state after a process restart and resume from verified effects.
- **Observed:** Separate CLI processes reconciled the published branch SHA, existing MR, comment markers, current MR head, pipeline status, and reviewer execution marker. A deliberately discarded note response was reconciled on restart without repeating the write. An older green pipeline and review completion were identified as belonging to a stale SHA.
- **Classification:** **PARTIAL.** Remote-state reconciliation for selected stages passed. A persisted full workflow state machine across before-push, waiting, correction, and approval transitions has not been implemented; stale approval is not claimed as a completed feature.
- **Safety:** No unrelated process was interrupted, and no external writers were launched.
