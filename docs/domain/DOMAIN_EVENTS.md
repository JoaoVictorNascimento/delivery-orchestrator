# Domain Event Catalog

Accepted events are immutable facts that a domain decision or transition occurred. Event names are proposals. Low-level provider callbacks, logs, spans and polling samples remain observations, not domain events. This catalog does not imply event sourcing or an event bus.

Common identifiers when relevant: ProjectId, DeliveryId, WorkflowExecutionId, StepId/AttemptId, OperationId, RequestId, ReviewCycleId, FindingId, RevisionReference, actor identity and occurrence time. Events carry only facts needed by their meaning; no credentials, raw hidden reasoning or indiscriminate source/log payloads.

| Event | Meaning / trigger | Owner | Required business facts | Consumers / immutable? |
|---|---|---|---|---|
| ProjectRegistered | Project entered product scope | Project & Capability | ProjectId, RepositoryIdentity, initial WorkspaceId | Delivery, Knowledge, Observability; yes |
| IntegrationConfigured | Provider integration identity/config reference changed | Project & Capability | ProjectId, provider/host, config version, actor | Agent, Review, Delivery; yes |
| CapabilityObserved | Capability was documented/verified/limited/blocked/stale/unknown at a time | Project & Capability | host/project, operation, status, source, observation time, expiry/freshness | Dependent contexts; yes, new observation not update |
| DeliveryCreated | Durable delivery goal established | Delivery Orchestration | DeliveryId, ProjectId, initial context, initiator | All contexts; yes |
| DeliveryCancelled | Developer cancelled future workflow progression | Delivery Orchestration | DeliveryId, actor, time, confirmed/in-flight operation references, remaining reconciliation obligations | Overview/report/recovery; yes; does not assert remote effects were undone |
| DeliveryFailed | Delivery reached an unsuccessful terminal outcome after external effects were reconciled or obligations recorded | Delivery Orchestration | DeliveryId, failure reason/classification, final state, reconciled and unresolved operation refs, time | Overview/report/recovery; yes; never means successful completion |
| WorkflowExecutionStarted | New run begins for a Delivery | Delivery Orchestration | execution ID, sequence, reason/provider-independent stage | Agent/Observability; yes |
| WriteOwnershipAcquired | A workflow acquired the managed writer lease for a Git common directory | Repository Management | GitCommonDirectoryIdentity, lease generation, holder reference, authorized RepositoryExecutionContext | Workflow/Recovery; yes |
| WriteOwnershipReleased | The managed holder released the lease after writer termination/reconciliation | Repository Management | GitCommonDirectoryIdentity, lease generation, holder reference, termination/reconciliation evidence | Workflow/Recovery; yes |
| WorkflowStepStarted / WorkflowStepCompleted / WorkflowStepFailed | Step attempt entered/completed/failed with evidence | Delivery Orchestration | step and attempt IDs, execution, outcome, evidence refs | Delivery view, Observability; yes |
| AgentExecutionStarted | Provider-neutral agent task was dispatched | Agent Execution | execution/attempt, role, capability/config refs | Workflow, Observability; yes |
| AgentExecutionCompleted | Supervised attempt returned a result | Agent Execution | execution ID, exit/outcome, result reference, process reconciliation status | Workflow, Observability; yes |
| AgentExecutionInterrupted | Execution stopped or was lost before expected completion | Agent Execution | execution, interruption source/time, known process state | Workflow; yes |
| SkillInvoked / SkillResultReceived | Advisory skill called and returned | Agent Execution | skill/version, task, result reference, validation status | Review/Workflow; yes |
| FindingDetected | New evidence-backed finding recorded | Review & Quality | FindingId, origin, revision, severity/classification, evidence refs | Workflow, Knowledge, Observability; yes |
| FindingDispositionChanged | Finding confirmed, duplicate, false-positive, exception or other disposition selected | Review & Quality / Governance where approval required | FindingId, prior/current disposition, actor/policy, scope | Workflow/Knowledge; yes |
| CorrectionPlanned | Plan linked to one or more findings and target revision | Review & Quality | plan ID, finding refs, scope, evidence | Workflow; yes |
| CorrectionApplied | Authorized correction attempt changed workspace content | Delivery Orchestration | attempt, context, changed path/content ref | Repository, Review; yes |
| LocalValidationCompleted | Configured local validation produced results | Delivery Orchestration | snapshot/content ref, checks, source, outcomes, missing checks | Governance/Readiness; yes |
| HumanActionRequested | A named decision/action was requested | Human Governance | request ID, actor audience, project/delivery/cycle/content/action scope | Action Center, Workflow; yes |
| FunctionalApprovalGranted / FunctionalApprovalRejected | Human made immutable functional decision for exact request scope | Human Governance | decision ID, request, actor, action, approved content/revision, time | Repository/Workflow; yes |
| AcceptedExceptionGranted | Authorized human recorded a bounded eligible finding/risk disposition | Human Governance | decision/request ID, actor, project, delivery, finding, scope, revision, policy basis, time | Review and readiness policy; yes; does not satisfy a mandatory gate or resolve a discussion/Finding |
| ApprovalInvalidated | Prior approval no longer applies to current content/revision | Human Governance | approval ID, reason, old and current scope | Workflow/Repository; yes |
| CommitPlanAccepted | Explicit granular commit plan authorized | Repository Management | plan, approved content, parents/order/path sets | Delivery; yes |
| CommitVerified | Created commit verified against the authorized sequence/tree and required checks | Repository Management | commit SHA/tree/parents, content-authorization ref, validation ref, FunctionalApproval ref when applicable | Delivery/Publication; yes |
| TargetBranchSelected | Human explicitly selected target branch | Delivery Orchestration | source and target Repository refs, actor, base observation | Diff/read model; yes |
| ExternalOperationStarted | Identifiable external effect intent entered execution | Delivery Orchestration | OperationId, target, request fingerprint, expected revision | Recovery/Observability; yes |
| PublicationRequested / PublicationConfirmed | Authorized remote ref update intended / confirmed by remote read-back | Delivery Orchestration / Repository Management | operation, remote identity, branch, expected/observed commit SHA | Workflow/Review; yes |
| ExternalOperationOutcomeUnknown | Acknowledgement/evidence cannot establish whether effect occurred | Delivery Orchestration | operation, last known state, uncertainty reason, reconciliation strategy | Recovery; yes |
| ExternalOperationReconciled | Read evidence matched, disproved or narrowed the intended effect | Delivery Orchestration | operation, observation refs, conclusion | Workflow; yes |
| MergeRequestCreated | External MR resource confirmed | Delivery Orchestration | provider-scoped resource ref, source/target, head revision, operation | Review/read model; yes |
| ReviewStarted / ReviewCompleted | Review began or completion was established for a specific scope | Review & Quality | cycle/revision, reviewer identity/type, completion evidence | Readiness; yes |
| ReviewEvidenceObserved | Reviewer result/quality observation stored with provenance | Review & Quality | source, revision, scope, result/applicability | Readiness/Findings; yes |
| ReviewFindingReceived | External finding/comment translated as untrusted evidence | Review & Quality | FindingId, external ref, revision/position/source | Finding workflow; yes |
| DiscussionObserved / DiscussionResolutionObserved | External discussion state was observed; resolution is attributable to an authorized decision or verified correction | Review & Quality | scoped external ref, head/revision, observed state/time, resolution basis and decision/correction evidence reference when resolved | Readiness/Findings; yes; AcceptedException is not a resolution basis |
| PipelineObserved | Pipeline and its type/ref/status were observed | Review & Quality | provider/project/pipeline ref, source/head/target or merge-result refs, status | Readiness/Inspector; yes |
| PipelineJobObserved | Job outcome/trace availability and configured requiredness were observed | Review & Quality | pipeline/job refs, status, configured optional/allow_failure semantics, configuration/source ref, failure reason reference | Diagnosis/readiness; yes |
| PipelineFailed / PipelinePassed | Applicable pipeline result is failed/passed for its defined scope | Review & Quality | evidence ref, revision/target context, result | Readiness; only after policy classification |
| CheckpointCreated | Sufficient structured state was persisted for workflow reconstruction | Delivery Orchestration | checkpoint ref, execution, next action, reconciled operation refs | Recovery; yes |
| OwnershipReconciliationRequired | A write-ownership holder/process state is unknown and the lease cannot safely be released | Repository Management | GitCommonDirectoryIdentity, holder/generation, last observation, reason | Delivery/Recovery; yes; another managed writer remains blocked |
| WorkflowRestored | Workflow state reconstructed after interruption/restart | Delivery Orchestration | source checkpoint, reconciled effects, resumed execution | Delivery/Observability; yes |
| DeliveryMarkedMergeReady | Current policy evaluation satisfied all configured and mandatory readiness gates | Delivery Orchestration | revision/target, policy version, positive current GitLab mergeability evidence ref, all resolvable discussion-resolution refs, mandatory CI outcomes/config semantics, other required evidence, assessment time | UI/report; yes, next evaluation may revoke |
| MergeReadinessInvalidated | New revision/evidence/policy means prior readiness no longer applies | Delivery Orchestration | prior assessment, changed scope/reason | UI/workflow; yes |
| LearningCandidateCreated / Approved / Rejected | Project knowledge proposal entered and received human decision | Project Knowledge / Human Governance | candidate/version, project, evidence, actor/decision | Knowledge/Delivery; yes |
| KnowledgeActivated / KnowledgeSuperseded / KnowledgeRolledBack | Project-scoped knowledge version became active/was replaced/reverted | Project Knowledge | project, rule/version, decision, evidence, delivery MergeReady assessment, applicable validation refs, prior version | Agent/Review; yes |
| UsageObserved | Provider supplied a raw usage observation | Observability & Efficiency | source/version, raw field/value/unit, scope, timestamp | Analytics; yes, preserve original semantics |
| UsageNormalized | A derived metric was calculated under named verified semantics | Observability & Efficiency | raw refs, normalization rule/version, completeness | Analytics; yes, recomputable with provenance |
| EfficiencyExperimentCompleted | Baseline/variant comparison finished with quality and consumption results | Observability & Efficiency | experiment/version, sample, comparable measures, quality gates | Insights; yes |
| DeliveryCompleted | Successful workflow completion followed MergeReady, report completion and processing/disposition of every learning candidate | Delivery Orchestration | DeliveryId, current readiness ref, report ref, each candidate outcome/disposition | Overview/Insights; yes; not a merge or deployment event |

## Events not accepted as business facts by themselves

`turn.completed`, HTTP 200, green UI badge, GitLab `mergeable=true`, pipeline callback, external discussion resolved, or agent-authored “done” text is an observation. A policy must establish what it means and whether it applies to the current revision.
