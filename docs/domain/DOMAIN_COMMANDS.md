# Domain Command Catalog

Commands are business intentions, not API endpoints or CLI syntax. A command can be accepted, rejected, deferred or require reconciliation. Queries are listed separately. Command acceptance does not imply an external effect completed.

| Command | Context / actor | Preconditions | Success facts/events | Rejection or wait |
|---|---|---|---|---|
| RegisterProject | Project & Capability / Developer | Unique ProjectId; repository association identified | ProjectRegistered | Duplicate identity or invalid repository scope |
| ConfigureIntegration | Project & Capability / Developer | Project exists; secret handled outside domain | IntegrationConfigured | Unsupported provider or invalid scope |
| CheckIntegrationCapability | Project & Capability / Orchestrator | Configured integration and exact host/project/operation | CapabilityObserved | Unknown, denied or stale; do not infer from login |
| StartDelivery | Delivery Orchestration / Developer | Project active; repository context resolvable; no conflicting managed writer | DeliveryCreated, WorkflowStarted | Wrong repository, unavailable capability, dirty state requiring choice |
| StartWorkflowExecution | Delivery Orchestration / Orchestrator | Delivery can advance; current state reconciled | WorkflowExecutionStarted | Active conflicting execution or unresolved external effect |
| InspectWorkspace | Repository Management / Orchestrator | RepositoryExecutionContext validated | WorkspaceSnapshotObserved | Context mismatch or unavailable Git state |
| AcquireWriteOwnership | Repository Management / Orchestrator | Canonical root and Git common directory match authorized context; no active lease | WriteOwnershipAcquired | Another writer active; process still alive; unknown abandoned owner |
| ReleaseWriteOwnership | Repository Management / Orchestrator | Managed writers terminated or safely reconciled; lease identity matches | WriteOwnershipReleased | Turn completed but process/children still writing |
| RunReview | Delivery Orchestration / Agent capability | Snapshot fixed; proper skill/rules scope; write ownership policy satisfied | AgentExecutionStarted; FindingDetected / ReviewCompleted | Skill unavailable, output invalid, stale snapshot |
| RecordFinding | Review & Quality / Agent or reviewer | Evidence has origin and relevant revision | FindingDetected | Missing provenance/evidence; unsafe instruction content |
| PlanCorrection | Review & Quality / Agent or developer | Finding is applicable and disposition permits correction | CorrectionPlanned | Finding stale, false positive, duplicate, accepted exception or insufficient evidence |
| ApplyCorrection | Delivery Orchestration / Agent execution | Authorized context and exclusive write ownership; approved task scope | CorrectionApplied | No lease, out-of-scope edit, concurrent writer |
| ValidateChanges | Delivery Orchestration / Orchestrator | Snapshot/context captured; configured checks known | LocalValidationCompleted | Required check failed/unavailable; preserve result and reason |
| RequestFunctionalApproval | Human Governance / Orchestrator | Change scope and evidence assembled; action named | HumanActionRequested | No verifiable content reference or policy bypass request |
| GrantFunctionalApproval | Human Governance / Developer | Request current; actor authorized; content/revision matches | FunctionalApprovalGranted | Stale scope, duplicate decision, unauthorized actor |
| RejectFunctionalApproval | Human Governance / Developer | Request current | FunctionalApprovalRejected | Unknown/stale request |
| GrantAcceptedException | Human Governance / Developer | Current request and actor authorize an eligible finding/risk disposition scoped to project, delivery, finding, scope and revision | AcceptedExceptionGranted | Reject attempts to satisfy/bypass mandatory product constraints, required quality gates/approvals or discussion resolution; precise eligible categories remain for M04 |
| InvalidateApproval | Human Governance / Policy | Approved scope no longer applicable | ApprovalInvalidated | History is never rewritten |
| PlanCommits | Repository Management / Orchestrator | No active writers; desired path/hunk scope identified; unrelated changes preserved | CommitPlanAccepted | Ambiguous staging or unauthorized content |
| CreateVerifiedCommit | Repository Management / Orchestrator | Current content authorization covers exact sequence; validation current; WriteOwnershipLease held; FunctionalApproval current when action policy requires it (including corrections) | CommitVerified | Tree/parent/author/content mismatch, required approval absent/stale, lease invalid, or validation stale |
| SelectTargetBranch | Delivery Orchestration / Developer | Eligible refs observed and diff can be calculated | TargetBranchSelected | No eligible target; explicit choice absent |
| RequestPublication | Delivery Orchestration / Orchestrator | Current approvals required for this action, local validation, verified commit sequence, explicit target and authorized remote | PublicationRequested / ExternalOperationStarted | Gate missing, wrong remote, stale required approval, active writer; correction publication without required FunctionalApproval is rejected |
| ConfirmPublication | Repository Management / Orchestrator | Remote ref read-back matches authorized commit | PublicationConfirmed | Remote differs; outcome unknown pending reconciliation |
| CreateMergeRequest | Delivery Orchestration / Orchestrator | Publication confirmed; target/source/diff current; existing MR lookup done | MergeRequestCreated | Unknown create outcome, duplicate or mismatched MR |
| ObserveReview / ObservePipeline | Review & Quality / Observer | Scoped external resource and capability available | ReviewEvidenceObserved / PipelineObserved | Missing permission, stale ref, provider unavailable |
| CompleteReview | Review & Quality / Reviewer or authorized human fallback | Completion signal bound to current revision and required role | ReviewCompleted | Missing signal remains unknown; fallback cannot bypass other gates |
| ProcessFinding | Delivery Orchestration / Developer + Orchestrator | Finding evidence and current disposition known | Correction planned/applied or finding disposition recorded | External discussion resolution alone cannot mark defect fixed |
| ResolveDiscussion | Review & Quality / authorized reviewer or orchestrator recording verified resolution | Current resolvable MR discussion is addressed by authorized decision or verified correction; evidence is tied to current revision | DiscussionResolutionObserved with traceable basis | AcceptedException alone is not a resolution; unresolved resolvable discussion blocks MergeReady |
| DiagnosePipelineFailure | Delivery Orchestration / Agent capability | Job/log evidence allowed and sanitized | DiagnosisRecorded | Insufficient evidence; classify unknown, don't weaken gates |
| RetryPipelineJob | Delivery Orchestration / Orchestrator | Retry capability observed; policy allows bounded retry; operation reconciled | PipelineRetryRequested | Unknown prior outcome, forbidden retry, retry budget exhausted |
| ResumeWorkflow | Delivery Orchestration / Developer or Orchestrator | Checkpoint available; local/remote effects reconciled | WorkflowRestored | Session absence alone is not failure; unresolved operation blocks |
| ReconcileExternalOperation | Delivery Orchestration / Orchestrator | Operation identity and target known; read capability available | ExternalOperationReconciled / OutcomeUnknown | Keep blocked if evidence cannot establish result |
| EvaluateMergeReadiness | Delivery Orchestration / Policy | Current MR/revision/target evidence inventory available | MergeReadinessEvaluated / DeliveryMarkedMergeReady | Require positive current GitLab mergeability; all resolvable discussions resolved; mandatory CI passed under actual optionality config; all other gates pass. Missing/unavailable/stale/negative/unknown evidence blocks; human confirmation or exceptions cannot substitute |
| CreateLearningCandidate | Project Knowledge / Orchestrator or Agent | Delivery evidence and proposed project scope present | LearningCandidateCreated | No provenance, duplicate, cross-project scope |
| DecideLearningCandidate | Human Governance / Developer | Candidate/version current; actor authorized | LearningCandidateApproved/Rejected | Stale version or duplicate decision |
| ActivateKnowledge | Project Knowledge / Orchestrator | Candidate delivery is current MergeReady; applicable required validations complete; evidence sufficient; required human approval current; project isolation, dedup and mandatory-policy checks pass | KnowledgeActivated with readiness and validation references | Candidate remains inactive if any condition is absent or readiness stale |
| CompleteDelivery | Delivery Orchestration / Orchestrator | Delivery is current MergeReady; report complete; every learning candidate has a recorded processing disposition/outcome | DeliveryCompleted | No merge/deployment implied; failed/cancelled deliveries are not successful completion; unresolved candidate action prevents completion |
| FailDelivery | Delivery Orchestration / Orchestrator | Terminal failure established; in-flight/unknown effects reconciled or remaining obligations explicitly recorded | DeliveryFailed | Reject success/completion semantics or unsafe retry; preserve external effects |
| CancelDelivery | Delivery Orchestration / Developer | Delivery is Created, Active, AwaitingHuman, Monitoring, MergeReady, Paused or Blocked; identify in-flight ExternalOperations | DeliveryCancelled | Idempotent if already Cancelled; Completed rejects cancellation. Stops future workflow advancement; does not undo publication or other external effects. In-flight/unknown operations remain reconciled and reported. |
| RecordUsageObservation | Observability & Efficiency / Adapter | Raw source payload and observation scope known | UsageObserved | Missing counters remain missing; no invented values |
| RunEfficiencyExperiment | Observability & Efficiency / Developer | Comparable baseline/variant, independent quality criteria and isolation | ExperimentStarted/Completed | Quality degrades or measurement incomparable |

## Queries (non-mutating)

- GetProjectSummary; GetCapabilityStatus; GetDeliveryStatus; GetWorkflowHistory; GetCurrentActionRequests.
- GetWorkspaceSnapshot; GetCommitPlan; GetVerifiedCommitSequence.
- GetFindingHistory; GetReviewCycle; GetQualityEvidenceApplicability; GetPipelineDiagnosis.
- GetExternalOperationStatus; GetMergeReadinessExplanation; GetKnowledgeByProject; GetUsageCoverage; GetEfficiencyExperimentResult.

A query may refresh an observation only when its intent explicitly allows provider reads; it never silently approves, retries, publishes, or changes domain policy.
