# POC-26 — Remote Effect Reconciliation

- **Objective:** Reconcile remote effects using stable operation identity and lookup instead of blind retries.
- **Observed:** For a real synthetic MR note, a mode-0600 local pending-operation record stored operation ID, exact target, body marker, and payload SHA-256. The API note creation succeeded and its response was intentionally discarded. A separate process queried notes, found exactly one effect, recorded the external note ID, and marked the operation reconciled. A second restart found the same single effect; no duplicate was created.
- **Also exercised:** Branch publication confirmed by exact remote ref SHA; MR creation used source/target lookup before create; reviewer publication used stable execution markers and commit status lookup. Re-running the same review publication did not create another note/status.
- **Classification:** **PARTIAL.** Lost-ack note reconciliation and selected idempotent lookups passed. Unknown-result/manual escalation, discussion-resolution reconciliation, status interruption, and job retry idempotency remain untested.
- **Limitations:** This was a deliberate client-side acknowledgement discard after a successful API call, not a network failure. GitLab endpoints do not provide one universal idempotency key; each effect needs an operation-specific lookup.
