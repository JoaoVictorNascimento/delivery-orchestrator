# POC-22 — Review Completion Detection

- **Objective:** Require an explicit, revision-bound reviewer completion signal.
- **Observed:** The experimental publisher validates required completion fields and full SHA, rejects a result that does not match the current MR head, checks for a stable execution marker before writing, and confirms the MR head again after publication. A current completion note and successful commit status were verified against the final correction SHA. Older completion notes remain tied to earlier SHAs and were not reused.
- **Classification:** **PARTIAL**. Current revision, duplicate idempotency, and stale-SHA behavior are implemented and exercised. Not-started, running, missing-signal, malformed-result, explicit-failure, and human-confirmation fallback state cases have not all been run.
- **Boundary:** Human confirmation cannot substitute for CI, mandatory approvals, or required discussion resolution.
