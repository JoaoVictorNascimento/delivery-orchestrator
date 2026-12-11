# Recovery and Escalation

| Condition | Immediate response | Handoff |
|---|---|---|
| Session interrupted | Inspect status, diff, task brief, latest evidence and findings before resuming. | Record last known commit and incomplete work; do not reset/clean. |
| Required check fails or is unavailable | Keep the gate failed/unknown, diagnose command and environment, repair within scope and rerun. | Exact command, exit code, output summary and blocker. |
| Finding remains open | Builder responds with fix evidence or a reason it cannot be addressed. Verifier rechecks. | Stable finding ID and unresolved consequence. |
| Ownership or shared contract conflicts | Stop overlapping edits and route interface change to Integrator. | Paths, owners and proposed resolution. |
| Requirement conflict, external operation, credentials, destructive action or policy exception | Continue independent safe work; request a named human decision before dependent action. | Concrete options, evidence and affected task. |

Do not infer success from missing output, a stopped agent or a silent reviewer. Never auto-merge. This playbook governs repository work, not product workflow recovery.
