# Product Owner Decisions — M03 Final Acceptance

**Decision authority:** Product owner, as explicitly approved in the M03 Final Acceptance instruction.  
**Recorded:** 2026-11-27  
**Status:** Approved domain policy decisions.  
**Scope:** Resolve the named M03 questions and govern documentation updates. No production implementation or M04 authorization is included.

## Approved decisions

| Question | Decision | Required domain interpretation |
|---|---|---|
| Q01 — Initial publication approval | An initial delivery does not need a redundant FunctionalApproval solely because Delivery Orchestrator was invoked; the developer has validated the original task. | Keep current local validation, content/commit/publication authorization, and explicit target selection mandatory. FunctionalApproval remains mandatory for correction publication. If an automated correction materially changes behavior from what the developer validated, require renewed human functional validation before commit/publication; record this as a behavior-scope policy clarification, not a blanket extra approval on every initial delivery. |
| Q02 — GitLab mergeability | Current positive GitLab mergeability evidence is mandatory for MergeReady. | Evidence must apply to the current MR/revision and target context. Missing, unavailable, stale, negative, or unknown mergeability blocks MergeReady. Internal gates and human reviewer confirmation cannot substitute. |
| Q03 — Discussion resolution | Every resolvable MR discussion must be resolved before MergeReady, regardless of severity. | Non-resolvable informational comments are not automatically mandatory. Resolution must be traceable to an authorized decision or verified correction. An AcceptedException never resolves a discussion. |
| Q07 — Accepted exceptions | Allow explicit, justified, auditable human acceptance of eligible findings/exceptions. | Bind the decision to Project, Delivery, Finding, scope and revision. It cannot bypass mandatory product constraints, required quality gates, required approvals, or discussion resolution. M04 defines precise eligible finding categories. |
| Q08 — Delivery completion | A successful delivery must reach MergeReady before Completed. | After MergeReady, complete the delivery report and process all learning candidates to a recorded outcome. Completed does not mean merged or deployed. MergeReady is reversible. Cancelled or failed outcomes are never successful completion. |
| Q13 — Optional CI jobs | Use the project's actual configured optional-job and allowed-failure semantics. | Failed optional jobs remain visible as warnings and do not independently prevent MergeReady when mandatory checks pass. Never change CI configuration to make a mandatory check optional just to advance delivery. Unknown requiredness prevents a positive readiness decision. |
| Q19 — Cancellation | Cancellation stops future planned workflow actions and preserves external effects. | Reconcile in-flight and unknown operations. Do not automatically close MRs, delete branches, revert commits, or compensate effects. Each additional external mutation needs separate authorization. |
| Q20 — Knowledge activation | Candidates may be created during a delivery; activation has strict eligibility conditions. | Activation requires current MergeReady, applicable required validations, sufficient learning evidence, recorded required human approval, and project isolation. Candidates remain inactive until eligible. Stale readiness blocks activation until re-established. |

## Consolidated questions

- **Q06 is resolved by Q01.** Initial publication does not require redundant FunctionalApproval. Material behavior change caused by an automated correction requires renewed functional validation. Correction publication always requires FunctionalApproval.
- **Q25 is resolved by Q08.** Completed means a successful orchestration outcome after MergeReady, report completion and learning-candidate disposition. It does not mean merged or deployed.
- **Q05 is preserved.** Every newly published revision establishes a new revision-bound evidence scope while retaining its relationship to the logical correction cycle.

## Interpretation boundaries

These decisions update the domain policy model. They do not redefine PRD requirements unrelated to the named questions, select provider APIs, establish GitLab production behavior, or specify infrastructure. An AcceptedException records an authorized disposition; it does not change the evidence state of a discussion, pipeline, approval, or mandatory quality gate.

M03 acceptance does not authorize M04. Architecture exploration, security/process containment, adapters, persistence, API/MCP contracts, schemas, production code, remote operations, commits and pushes remain outside this decision record.
