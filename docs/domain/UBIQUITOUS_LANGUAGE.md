# Ubiquitous Language

This glossary is the authoritative source for proposed domain terms. UI labels may be friendlier; the mapping must preserve the meaning here.

| Term | Definition | Explicit distinction / UI relationship |
|---|---|---|
| Project | User-registered scope for repository, rules, integrations, policy and isolated knowledge | Projects screen; not a repository path alone |
| RepositoryIdentity | Stable identity for a Git repository at a host/namespace/project scope | Not a local checkout or Workspace |
| Workspace | Local working area associated with a Project and repository; may contain one or more worktrees | Not identical to a Git worktree or Git common directory |
| RepositoryExecutionContext | Authorization envelope for one managed repository operation, including project/workspace/repository, canonical root and expected refs/content | Domain precondition; operating-system verification is a separate control |
| WriteOwnershipLease | Repository Management aggregate keyed by GitCommonDirectoryIdentity that grants one managed writer at a time and tracks release/reconciliation | Shared across workflows and linked worktrees; advisory ownership cannot stop unmanaged processes |
| Delivery | Durable business objective and lifecycle record for taking a change through feedback, validation, publication, readiness and disposition | Delivery Details; not an execution run |
| WorkflowExecution | One attempt to advance a Delivery through workflow steps | Can be resumed/replaced; may use a different agent provider |
| WorkflowStep | Named business stage such as review, validate, publish or monitor | Definition is distinct from an execution attempt |
| ExecutionAttempt | One concrete attempt to run a WorkflowStep | Retry creates another attempt, not another step or Delivery |
| AgentExecution | A supervised invocation of an agent capability for one task | Not a provider session or agent role |
| ProviderSessionReference | Opaque provider-owned thread/session identifier | Not a DeliveryId, checkpoint, or transferable session guarantee |
| AgentRole | Configured responsibility such as reviewer or correction planner | Capability/configuration, not a persistent autonomous domain actor |
| SkillDefinition | Versioned advisory procedure available to an agent | Does not authorize commits, publication, retries, or approvals |
| SkillInvocation / SkillResult | One invocation and its returned proposal/evidence | A result is untrusted until validated against task, schema and policies |
| Finding | An evidence-backed claim of a possible defect, risk, or required change | Not a correction; external text is untrusted input |
| FindingDisposition | Confirmed, duplicate, false positive, accepted exception, resolved, or still open decision | Does not erase the original Finding |
| CorrectionPlan | Proposed steps to address one or more findings | Not an AppliedCorrection |
| AppliedCorrection | A change actually made in an authorized workspace | Must be validated; multiple attempts/history may exist |
| ReviewCycle | Revision-bounded response cycle covering reviewer evidence and any resulting corrections | Review completed is not automatically accepted or current |
| FunctionalApproval | Human decision authorizing a specific requested product action/content scope | Distinct from GitLab approval; immutable historical decision |
| AcceptedException | Auditable Human Governance disposition of eligible residual risk, scoped to project/delivery/finding/scope/revision | Cannot satisfy or bypass mandatory product constraints, required quality gates/approvals, or resolve discussion; eligible classes remain for M04 |
| GitLabApprovalEvidence | Provider observation about GitLab's approval rules/approvals for a scoped MR revision | Does not satisfy FunctionalApproval |
| ApprovedContentReference | Immutable description of approved change scope and Git content/revision context | Stronger than a working-tree fingerprint |
| WorkingTreeFingerprint | Digest/description of observed workspace bytes and status at a time | Detects drift; does not prove what commit will be pushed |
| GitTree | Immutable Git snapshot of paths and blobs | Not a Git commit; same tree can appear in multiple commits/parents |
| Commit | Immutable Git object with tree, parent(s), metadata and message | Publication authorization must include commit sequence/ancestry, not only final tree |
| VerifiedCommit | Commit whose tree/parent/authorization facts were checked against the approved plan | Does not prove remote publication until observed remotely |
| Publication | Authorized attempt to update a remote ref with a verified commit | Not an MR, merge, or deployment |
| ExternalOperation | Identifiable intended effect against an external system with its own outcome lifecycle | Not the resulting MR/comment/pipeline resource |
| UnknownOutcome | Request may have taken effect, but available acknowledgement/evidence does not establish result | Reconcile before unsafe retry; not the same as Failed |
| QualityEvidence | Provenanced observation relevant to a quality or governance policy | Has source-specific meaning, scope, applicability, freshness and trust limits |
| ReviewCompleted | Evidence that a designated reviewer finished for a stated scope/revision | Not acceptance of every finding and not necessarily current |
| GitLabMergeable | Current provider observation that GitLab considers a specific MR/revision/target mergeable | Positive current evidence is required for MergeReady, but not sufficient alone and not approval to merge |
| ResolvableDiscussion | MR discussion for which the provider permits resolution | Must be resolved before MergeReady regardless of severity, with a traceable decision/correction basis |
| OptionalCIWarning | Failed CI job whose actual project configuration permits failure | Visible warning; does not block if mandatory jobs pass; never make a required job optional to advance |
| MergeReadiness | Orchestrator policy assessment that all required applicable gates are satisfied for a specified revision/target | Reversible; never causes a merge |
| DeliveryCompleted | Successful orchestration after MergeReady, report completion and recorded processing outcome for every learning candidate | Failed/Cancelled are not successful completion; does not mean MR was merged or deployed |
| Checkpoint | Durable structured workflow state sufficient to reconstruct required next actions | Not a ProviderSessionReference or a full agent transcript |
| ProjectRule | Explicitly configured project constraint or convention | Not learned from a single delivery |
| LearningCandidate | Proposed project-scoped knowledge awaiting configured decision | Not active knowledge |
| KnowledgeRule | Approved active project-scoped learned rule with provenance/version | Cannot override mandatory product policy or cross project boundaries |
| QualityEvidence applicability | Whether evidence addresses this project's current delivery, revision, target and policy scope | Not inferred from a green color or recent timestamp alone |
| UsageObservation | Raw provider-reported usage value with original units/scope/semantics | Not normalized usage, billing, cost, or quota |
| NormalizedUsage | Derived measurement produced only under verified provider semantics | Missing inputs stay unknown; do not invent zero |
| Processed tokens | Provider-reported processing amount for a request/turn | May overlap across turns; preserve observation scope |
| Unique context tokens | Estimated or provider-specified nonduplicated context | Do not infer from processed tokens |
| Billable tokens | Provider/account billing quantity | Not equivalent to input+output counters without verified rules |
| Estimated cost | Explicitly modeled estimate with source and assumptions | Not reported provider cost |
| CapabilityObservation | Time- and host-scoped evidence that an operation is documented, verified, limited, blocked, stale or unknown | Authentication alone is insufficient |
| UI Action Center | Presentation surface for human choices | Domain concept is HumanActionRequest/decision; chat and dashboard resolve through same gateway |
| UI Pipeline Monitor | Presentation of pipeline/job evidence and diagnosis | Not an owning domain context |
| UI Knowledge | Presentation of project rules, learning candidates and active versions | Not a separate bounded context |

## State vocabulary

Use `Missing`, `Unknown`, `Pending`, `Available`, `Stale`, `Unavailable`, and `NotApplicable` for evidence observation/applicability where appropriate. Use `Passed`, `Failed`, `Partial`, and `Indeterminate` only as a result meaning where the evidence type supports it. Do not collapse the two dimensions.
