# Entities and Value Objects

Aggregate candidates and their consistency boundaries are documented in [AGGREGATES.md](AGGREGATES.md). This catalog defines domain identity and value semantics; these are conceptual terms, not TypeScript interfaces or database fields.

## Entity catalog

- **Project**: stable identity and configuration history.
- **Delivery**: durable business outcome with lifecycle independent of provider run; successful `Completed` follows `MergeReady`, while `Failed` and `Cancelled` remain unsuccessful outcomes.
- **WorkflowExecution / WorkflowStepExecution / ExecutionAttempt**: separate identities for run, stage instance, and retry attempt.
- **AgentExecution / SkillInvocation**: attempt-specific execution facts; roles and definitions are configuration references.
- **HumanActionRequest / Decision**: request and immutable actor-attributed decision.
- **ReviewCycle / Finding / CorrectionPlan / CorrectionAttempt**: revision-scoped review and correction history.
- **ExternalOperation**: separately identifiable intended effect and reconciliation lifecycle.
- **WriteOwnershipLease**: Repository Management entity/aggregate keyed by `GitCommonDirectoryIdentity`, shared by workflows using linked worktrees.
- **LearningCandidate / KnowledgeRuleVersion**: scoped, versioned knowledge decisions.
- **AcceptedExceptionDecision**: immutable, auditable Human Governance disposition within a HumanActionRequest, scoped to project/delivery/finding/scope/revision; it cannot satisfy mandatory gates or resolve discussions.
- **MergeReadiness**: reversible assessment requiring positive current GitLab mergeability, all resolvable discussions resolved, mandatory CI passed under actual project configuration, and all other required gates.
- **DiscussionResolutionEvidence / PipelineJobRequiredness**: traceable basis for MR discussion closure and actual configured optional/mandatory CI-job semantics.
- **EfficiencyExperiment / Variant / Result**: controlled comparison record, separate from product workflow authority.

## Value Objects

| Value Object | Meaning and equality | Validation / why it exists |
|---|---|---|
| ProjectId, DeliveryId, WorkspaceId, WorkflowExecutionId, ExecutionAttemptId, OperationId | Stable identity in its owning domain | Prevent accidental substitution across lifecycles |
| RepositoryIdentity | Host plus repository namespace/project identity | Path alone can be renamed or duplicated; scope host explicitly |
| GitCommonDirectoryIdentity | Canonical shared Git metadata identity | Linked worktrees share refs/index coordination risk |
| RepositoryExecutionContext | Authorized project/workspace/repository/ref/action/remote/content scope | Makes operation authorization explicit; does not replace OS isolation |
| BranchReference | Repository-scoped branch name | Same name can exist in different repositories |
| CommitSha, GitTreeSha, ParentCommitReference | Distinct immutable Git object references | Prevent treating content tree and commit/history as the same proof |
| ContentFingerprint | Digest of observed working content/status at a given capture | Detect drift only; not authorization or commit identity |
| ApprovedContentReference | Scope, approved tree/path set, parent/base and permitted commit sequence | Approval applicability and granular commit authorization |
| RevisionReference | Provider/repository-scoped source revision plus target context where needed | Review and pipeline evidence can refer to different revisions |
| ProviderSessionReference | Provider + opaque session/thread identifier | Not portable workflow state |
| ExternalResourceReference | Provider instance + account/project scope + resource kind and ID | Namespaces non-global MR/pipeline/job IDs |
| FindingSeverity / FindingClassification | Controlled domain meaning with preserved source value | Normalize only established distinctions; retain raw provider label |
| EvidenceScope / EvidenceApplicability | Project/delivery/revision/target/policy scope and current applicability result | Prevent stale/irrelevant evidence from satisfying gates |
| CapabilityStatus | Documented, Verified, Limited, Blocked, Stale, Unknown | Distinguish configuration and observation state |
| QualityResult | Evidence-type-specific outcome | Avoid universal success enum; result may be Partial/Indeterminate where meaningful |
| Duration / ObservationTime | Measured value plus unit/clock basis | Preserve whether provider-reported or supervisor-derived |
| UsageObservationReference | Link to raw provider observation and scope | Keep raw and normalized measures separate |

Do not create wrappers for every scalar. A value object is justified when it enforces identity scope, equality, immutable meaning, or validation. Credential bytes, token strings, API DTOs, database rows, and UI filter values are not domain value objects here.

