# Domain Review Record

**Status:** Original independent read-only reviews completed; eight findings resolved. Final PO-decision alignment self-review completed 2026-11-27.  
**Review scope:** M03 proposal in this folder, M02.1 acceptance, approved PRD and 13 screen specifications.  
**Reviewer:** `/root/qa_review` (independent reviewing agent; no file modifications).

The review must assess PRD/screen coverage, aggregate and consistency boundaries, invariants, provider coupling, failure/recovery scenarios, overengineering, premature infrastructure choices, terminology, context cycles, state transitions, approval/readiness semantics, scope-incident security implications, and evidence-backed claims.

The reviewer was instructed not to modify files. Findings and their disposition are recorded below.

| ID | Severity | Finding | Resolution / disposition |
|---|---|---|---|
| DR-01 | High | Approval policy was inconsistent about whether initial publication always requires FunctionalApproval. | Resolved in [INVARIANTS.md](INVARIANTS.md), [DOMAIN_COMMANDS.md](DOMAIN_COMMANDS.md), [BUSINESS_POLICIES.md](BUSINESS_POLICIES.md), and scenario 1 of [DOMAIN_SCENARIOS.md](DOMAIN_SCENARIOS.md). M03 baseline now follows the product-owner interpretation in [PRODUCT_OWNER_DECISIONS.md](PRODUCT_OWNER_DECISIONS.md): content authorization/current checks for initial flow; required FunctionalApproval for correction publication. |
| DR-02 | Medium | Cancellation after external effects was present in the PRD vocabulary but absent from the transition/command model. | Resolved by adding CancelDelivery, DeliveryCancelled, post-publication cancellation transitions, UC-21, and scenario 31. Existing effects remain; in-flight/unknown operations continue reconciliation; cancellation does not compensate automatically. |
| DR-03 | Medium | Wrong-repository scenario overstated what a domain guard can prevent when agents can issue unmanaged shell commands. | Resolved in scenario 13 of [DOMAIN_SCENARIOS.md](DOMAIN_SCENARIOS.md): domain rejects managed operations; unmanaged-write prevention depends on verified M04/M05 process containment. Without it the context is blocked and affected repositories are reconciled. |
| DR-04 | High | The common-directory writer lease was ambiguously assigned to WorkflowExecution/RepositoryExecutionContext, which could not serialize different workflows/contexts. | Resolved in [AGGREGATES.md](AGGREGATES.md): RepositoryExecutionContext is an immutable authorization Value Object; `WriteOwnershipLease` is a Repository Management aggregate keyed by `GitCommonDirectoryIdentity`. Workflows reference the lease and do not own exclusivity. |
| DR-05 | Medium | Merge readiness and the initial event flow unconditionally required FunctionalApproval, conflicting with the action-specific M03 baseline. | Resolved in [BUSINESS_POLICIES.md](BUSINESS_POLICIES.md), UC-14, and [EVENT_STORMING.md](EVENT_STORMING.md): readiness collects FunctionalApproval only where policy requires it; corrections require it per FR-14/15; initial flow does not gain an inferred gate. |
| DR-06 | Medium | CancelDelivery allowed any non-completed state while the state machine omitted AwaitingHuman, Blocked and MergeReady. | Resolved by aligning [DOMAIN_COMMANDS.md](DOMAIN_COMMANDS.md) and [STATE_MACHINES.md](STATE_MACHINES.md): every nonterminal Delivery state may be cancelled; repeated cancellation is idempotent; Completed rejects; external reconciliation continues. |
| DR-07 | Medium | AcceptedException had unclear ownership and readiness effect. | Original modeling review resolved ownership as an immutable Human Governance decision within HumanActionRequest, referenced by Finding. The final product-owner decision in [PRODUCT_OWNER_DECISIONS.md](PRODUCT_OWNER_DECISIONS.md) supersedes the proposal's former waivable-gate effect: the disposition cannot satisfy any required gate, approval or discussion resolution. Scenarios 32 and 38 cover the accepted rule. |
| DR-08 | Low | Project `Archived` was introduced without an approved state definition. | Removed `Archived` and any inferred active/suspended lifecycle from the M03 baseline in [AGGREGATES.md](AGGREGATES.md); project lifecycle remains open for product decision. |

The original reviewer confirmed all 32 functional requirements and all 13 screens have traceability entries and found no other material context-cycle/provider-coupling or premature-infrastructure issue. The supplemental reviewer checked aggregate ownership, lease boundaries and consistency after the standalone aggregate catalog was added; a final read-only recheck confirmed all five supplemental findings were resolved and found no remaining material contradictions in the split. Reviewers made no edits. These are independent model reviews, not product-owner acceptance or production validation.

## Final decision-alignment self-review (2026-11-27)

After the product-owner decisions were recorded, the author performed a read-only cross-document consistency review. This pass is not represented as an independent reviewer review. It checked the decision register against policies, invariants, commands, events, aggregates, state machines, use cases, scenario walkthroughs, traceability, M03 acceptance and M04 readiness.

| Decision area | Result |
|---|---|
| Initial versus correction FunctionalApproval (Q01/Q06) | Aligned: no redundant initial approval; correction publication requires approval; material behavior change renews functional validation. |
| GitLab mergeability and discussions (Q02/Q03) | Aligned: positive current GitLab evidence and all resolvable discussions are mandatory for MergeReady; human confirmation/exception cannot substitute. |
| AcceptedException (Q07) | Aligned: scoped finding/risk disposition only; no bypass of mandatory gates, approvals or discussion resolution; eligible classes deferred to M04. |
| Completion and failure (Q08/Q25) | Aligned: Completed only after MergeReady, report and candidate dispositions; Failed/Cancelled are not successful completion; no merge/deployment implication. |
| Optional CI, cancellation, learning (Q13/Q19/Q20) | Aligned: actual CI semantics; cancellation preserves effects; learning activation requires current readiness, validation, evidence, approval and isolation. |
| Documentary validation | 45 scenarios cover all requested walkthroughs; no production code or automated tests were run. |

No remaining cross-document contradiction was found in this self-review. This result records documentation consistency only; architecture, security controls and production behavior remain future work.
