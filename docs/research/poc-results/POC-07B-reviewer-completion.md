# POC-07B — Automated Reviewer Completion

- **Objective:** Decide how reviewer completion can be recognized without treating silence as success, and define a human fallback if no machine-readable signal is available.
- **Acceptance criteria:** On an authorized MR, look for an explicit completion signal tied to the current revision. If none is available, specify a human confirmation that identifies the revision, requires a human, stays distinct from automation, becomes stale when the revision changes, and does not bypass approvals, required CI, or mandatory discussions.
- **Environment:** No authorized MR and no corporate reviewer was queried. The fallback was tested locally.
- **Tool versions:** Python 3.13.5.
- **Reproduction:** `experiments/technical-feasibility/round2/reviewer_fallback.py` through the local suite.
- **Sanitized evidence:** Missing input and a `no_comments` signal are not completion. An explicit completion whose revision differs from the current head is not completion. A manual confirmation rejected an actor named `automation`. The same confirmation did not become merge-ready when approvals, required CI, or discussions were unsatisfied. Changing the head made it stale.
- **Observed results:** The corporate reviewer signal is still unknown. The fallback above is the candidate strategy until an authorized MR shows a reliable machine-readable signal tied to the current revision.
- **Limitations:** The fallback is a policy experiment, not evidence that the corporate reviewer emits or lacks a specific comment, status, or approval event.
- **Security considerations:** No reviewer comment or identity was read. The synthetic actor name is not a real user.
- **Remaining risks:** A future adapter might treat a green pipeline or an empty discussion list as review completion. The tested policy rejects both.
- **Architectural implications:** Model automated completion and manual confirmation as different evidence types. Both bind to a revision. Merge readiness remains a separate gate over approvals, required checks, and discussions.
- **Classification:** **PARTIAL**. The fallback is tested. Real reviewer behavior remains **BLOCKED**.
