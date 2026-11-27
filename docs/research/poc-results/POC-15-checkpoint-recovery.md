# POC-15 — Durable Checkpoint and Failure Recovery

- **Objective:** Show local checkpoint restore and why an unknown external effect must be reconciled before retry.
- **Acceptance criteria:** Interrupt before and during the main workflow points; restore state and approval history; invalidate a stale approval; avoid duplicate commits and duplicate publication; continue in a new session; simulate success, failure, timeout before execution, timeout after execution, lost acknowledgement, and duplicate retry.
- **Environment:** Temporary JSON checkpoint and an in-memory fake remote. No GitLab calls.
- **Tool versions:** Python 3.13.5.
- **Reproduction:** `experiments/technical-feasibility/round2/checkpoint_recovery.py` through the local suite. The synthetic delivery also saves and reloads a checkpoint.
- **Sanitized evidence:** Each named interruption point restored the same state, approval list, commit id, and publication id. A partial temp file did not replace a complete checkpoint. An approval bound to one revision did not match the next revision. A second success for the same key returned the existing effect. Timeout before execution was safe to retry. Timeout after execution and a lost acknowledgement were reconciled by lookup and did not create a second effect. A retry that ignored the recorded effect issued another create.
- **Observed results:** Reconciliation is required when the caller does not know whether the remote accepted the request. The fake adapter does not validate GitLab write behavior. Provider session resume is independent and was tested in POC-08B.
- **Limitations:** The fake remote is idempotent only when the caller looks up the key first. Real GitLab mutation was not performed and is out of scope for this round.
- **Security considerations:** No corporate identifier or credential was included in the checkpoint fixture.
- **Remaining risks:** A checkpoint that records "publication succeeded" without the remote id can still cause a duplicate if the process crashes before that write. The experiment stores the effect id after reconciliation.
- **Architectural implications:** Persist orchestrator checkpoints apart from provider transcripts. Record external-effect keys. Look up unknown results before retry. Do not claim remote recovery from this simulation.
- **Classification:** **PASS** for the synthetic recovery model. Real GitLab writes remain unvalidated.
