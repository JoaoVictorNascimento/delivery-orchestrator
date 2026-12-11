# Event Storming

This is a document-based model of the approved delivery journey. It separates commands (blue), domain events (orange), policies (lilac), actors (yellow), external systems (pink), decisions (red) and read models (green). Colors are conceptual markers only.

## End-to-end flow

```mermaid
flowchart LR
  Dev([Developer]) -->|RegisterProject / ConfigureIntegration| PM[Project & Capability]
  PM -->|ProjectRegistered / CapabilityObserved| Start[StartDelivery]
  Start -->|DeliveryCreated| Inspect[InspectWorkspace]
  Inspect -->|WorkspaceSnapshotObserved| Review[RunReview]
  Review -->|AgentExecutionStarted| Agent[Cursor or Codex]
  Agent -->|SkillResultReceived / FindingDetected| Triage[Review and triage]
  Triage -->|CorrectionPlanned| Correct[ApplyCorrection]
  Correct -->|CorrectionApplied| Validate[Local validation policy]
  Validate -->|LocalValidationCompleted| NeedsApproval{Does action policy require FunctionalApproval?}
  NeedsApproval -->|No; initial flow baseline| Commit[Plan and create verified commit sequence]
  NeedsApproval -->|Yes; correction or configured action| Human[HumanActionRequest]
  Human -->|Reject| Correct
  Human -->|Approve exact content| Commit
  Commit -->|CommitVerified| Target[Select target and recalculate effective diff]
  Target -->|TargetBranchSelected| Publish[Publication authorization policy]
  Publish -->|ExternalOperationStarted| Git[Git remote]
  Git -->|PublicationConfirmed or outcome unknown| MR[Create or reconcile MR]
  MR --> GitLab[GitLab / reviewers / CI]
  GitLab -->|Positive mergeability, review, discussions, approvals, pipelines| Evidence[QualityEvidence applicability]
  Evidence -->|Finding / failed gate| Correct
  Evidence --> Ready{MergeReadiness policy}
  Ready -->|Missing/stale/unknown| Wait[Wait, reconcile or request human]
  Wait --> Evidence
  Ready -->|Positive provider evidence + all resolvable discussions + mandatory CI + other gates| Learn[Learning disposition and report]
  Learn -->|Report and candidate outcomes recorded| Done([DeliveryCompleted])
```

## Event timeline and failure branches

| Phase / actor | Command | Policy or decision | Domain event / fact | External system/read model | Failure and recovery |
|---|---|---|---|---|---|
| Setup / Developer | RegisterProject, ConfigureIntegration | Identity and operation capability | ProjectRegistered, CapabilityObserved | Projects / Integrations | Permission unknown; mark limited and use safe fallback |
| Start / Developer | StartDelivery | Project and repository context authorization | DeliveryCreated, WorkflowExecutionStarted | Overview | Wrong root or dirty state; block and request correction |
| Inspect / Orchestrator | InspectWorkspace | Snapshot and ownership | WorkspaceSnapshotObserved, WriteOwnershipAcquired | Delivery Details / Inspector | Concurrent writer; wait and reconcile lease |
| Review / Agent | RunReview | Skill advisory; result validation | AgentExecutionStarted, SkillResultReceived, FindingDetected | Findings & Corrections | Invalid/missing output; do not fabricate finding; retry/review manually by policy |
| Correct / Agent+Developer | PlanCorrection, ApplyCorrection | Finding applicability and write lease | CorrectionPlanned, CorrectionApplied | Findings & Corrections | Writer exits unexpectedly; hold lease until process reconciliation |
| Validate / Orchestrator | ValidateChanges | Required checks and quality gates | LocalValidationCompleted | Inspector | Required check fails/unavailable; diagnosis, no gate weakening |
| Approve / Human | Request/Grant/Reject FunctionalApproval when action policy requires it | Request/content/revision match; correction publication requires approval under FR-14/15 | HumanActionRequested, FunctionalApprovalGranted/Rejected | Action Center | Rejection returns to plan; new content invalidates prior approval. Initial flow has no inferred FunctionalApproval gate. |
| Exception / Human | GrantAcceptedException | Eligible finding/risk disposition; actor and project/delivery/finding/scope/revision authorized | AcceptedExceptionGranted, FindingDispositionChanged | Action Center / Findings | Cannot bypass mandatory gates/approvals or resolve discussion; eligibility classes remain M04 |
| Commit / Orchestrator | PlanCommits, CreateVerifiedCommit | Granular content and sequence authorization | CommitPlanAccepted, CommitVerified | Delivery Details | Final tree may match while intermediate commit unauthorized; reject sequence |
| Publish / Orchestrator | RequestPublication | Current validation; explicit target/remote; FunctionalApproval only where action policy requires it | ExternalOperationStarted, PublicationRequested | Git remote | Lost acknowledgement -> UnknownOutcome, read back before retry |
| MR / Orchestrator | CreateMergeRequest | Existing resource lookup and target consistency | MergeRequestCreated | GitLab MR | Unknown create result -> lookup by scoped identity/fingerprint |
| Monitor / Observer | ObserveReview, ObservePipeline, ResolveDiscussion | Evidence scope/freshness/applicability; all resolvable discussions resolved with traceable basis | ReviewCompleted, PipelineObserved, DiscussionObserved/DiscussionResolutionObserved | Pipeline Monitor / Delivery | No reviewer signal, stale/non-positive mergeability, open resolvable discussion or unknown requiredness -> pending/not ready |
| Corrective loop / Developer | ProcessFinding/Diagnose | Bounded retries; required correction approval; any exception is explicitly scoped and policy-authorized | FindingDispositionChanged, new cycle | Findings, Pipeline | False positive/infra failure separated; preserve old evidence; exceptions cannot waive mandatory gates |
| Ready / Policy | EvaluateMergeReadiness | Positive current GitLab mergeability, all resolvable discussions resolved, mandatory CI under actual config, all other gates current | DeliveryMarkedMergeReady | Delivery Details | Internal gates and human review cannot substitute; new SHA/target/stale evidence invalidates; re-evaluate |
| Learn / Human | Create/Decide/Activate candidate | Candidate stays inactive until current MergeReady, applicable validation, sufficient evidence, required approval and project isolation | LearningCandidateCreated/Approved, KnowledgeActivated | Knowledge | Rejected/stale-readiness candidate remains inactive; duplicate/cross-project access rejected |
| Complete / Orchestrator | CompleteDelivery | MergeReady, report complete and every candidate outcome recorded | DeliveryCompleted | Overview/Insights | Failed/cancelled are not successful; no merge/deploy operation is generated |

## Read models

The Overview composes Delivery lifecycle, pending HumanActionRequest, and recent events. Delivery Details composes workflow, Git, findings, approvals, review cycles and learning. Action Center exposes pending requests and immutable decisions. Pipeline Monitor composes provider pipeline/job evidence. Inspector composes safe execution events/traces. Knowledge, Usage and Insights compose project-scoped domain facts and derived metrics. None is an aggregate boundary solely because it is a screen.

## Event acceptance notes

- `PipelinePassed` is emitted only after policy classifies a completed pipeline result as applicable; raw provider status remains an observation.
- `ReviewCompleted` requires explicit signal or authorized human fallback tied to revision; silence does not emit it.
- `PublicationConfirmed` requires remote read-back of the authorized commit/ref; successful request response alone is insufficient.
- `DeliveryMarkedMergeReady` is a dated policy assessment; later changes can produce `MergeReadinessInvalidated`.
- `DeliveryCompleted` does not imply GitLab merge.
- `DeliveryMarkedMergeReady` requires positive current GitLab mergeability evidence and every resolvable discussion resolved; a human fallback cannot replace provider mergeability.
- Optional failed CI jobs follow actual project configuration and remain visible as warnings; they do not individually block when mandatory jobs pass.
- A lost acknowledgement is not a unique event by itself; it is an observation that moves ExternalOperation to UnknownOutcome and requires reconciliation.
