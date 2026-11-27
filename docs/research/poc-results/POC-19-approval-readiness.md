# POC-19 — Approval Rules and Merge Readiness

- **Objective:** Establish which GitLab approval signals are available and keep them separate from product functional approval.
- **Observed:** Project approvals report zero required approvals; the approval-rules list is empty. The MR approval endpoint reports no approvers, no approval rules, `user_can_approve=false`, and no users in `approved_by`. Its `approved=true` is vacuous because `approvals_required=0`; it is not evidence of a human approval. The project has a protected `main` branch with force push disabled. The current mergeability status was returned separately from CI and review signals.
- **Classification:** **PARTIAL**. Read capability passed. Independent reviewer approval, reset-on-push behavior, mandatory approvals, and required unresolved-discussion gating could not be validated with this project configuration/tier. No approval was fabricated, and the MR was not merged.
- **Product implication:** GitLab approval, Orchestrator functional approval, review completion, CI, and mergeability must be separate readiness predicates.
