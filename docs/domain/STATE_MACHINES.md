# State Machines

Each machine describes a business dimension. State names are not implementation enums. Transitions require current evidence and policy guards; Mermaid diagrams summarize the tables. Waiting is a valid workflow state with no active agent requirement.

## Delivery lifecycle

```mermaid
stateDiagram-v2
  [*] --> Created
  Created --> Active: start
  Active --> AwaitingHuman: request decision
  Active --> Monitoring: publish confirmed
  AwaitingHuman --> Active: approve / reject and replan
  Monitoring --> Active: finding or failed gate
  Monitoring --> AwaitingHuman: correction validation request
  Monitoring --> MergeReady: current gates pass
  MergeReady --> Monitoring: evidence stale / new revision
  MergeReady --> Completed: learning disposition and report complete
  Active --> Failed: unrecoverable failure; effects reconciled
  AwaitingHuman --> Failed: terminal failure; effects reconciled
  Monitoring --> Failed: unrecoverable failure; effects reconciled
  Paused --> Failed: terminal failure after reconciliation
  Blocked --> Failed: terminal failure recorded after reconciliation
  Active --> Paused: interruption / user pause
  Monitoring --> Paused: outage / timeout
  Paused --> Active: resume and reconcile
  Paused --> Monitoring: resume waiting observation
  Created --> Cancelled: cancel
  Active --> Cancelled: cancel; stop future work safely
  AwaitingHuman --> Cancelled: cancel; close future workflow actions
  Monitoring --> Cancelled: cancel; preserve external effects
  MergeReady --> Cancelled: cancel; preserve readiness history and effects
  Paused --> Cancelled: cancel; retain reconciliation obligations
  Blocked --> Cancelled: cancel; retain blocker and reconciliation obligations
  Active --> Blocked: safety or unresolved effect
  Created --> Blocked: invalid context or safety blocker
  AwaitingHuman --> Blocked: invalid/stale action state
  Monitoring --> Blocked: unsafe/unknown state
  MergeReady --> Blocked: mandatory evidence invalidated
  Paused --> Blocked: reconciliation cannot establish safe state
  Blocked --> Active: blocker reconciled
  Blocked --> Monitoring: blocker reconciled; awaiting evidence
```

| From → to | Command/guard | Evidence and event | Invalid / interruption behavior |
|---|---|---|---|
| Created → Active | Start; Project and execution context valid | DeliveryCreated, WorkflowExecutionStarted | Reject wrong project/context |
| Active → AwaitingHuman | Named decision request exists | HumanActionRequested | No active agent required while waiting |
| AwaitingHuman → Active | Decision is current; approval or rejection handled in workflow | FunctionalApprovalGranted/Rejected | Stale/duplicate decision rejected; rejection returns to correction/replanning |
| Active → Monitoring | Publication confirmed and MR identity reconciled | PublicationConfirmed, MergeRequestCreated | Unknown effect remains blocked/reconciling |
| Monitoring → Active | Applicable finding/failure requires work | FindingDetected/PipelineFailed, new execution | Preserve remote history; no automatic retry beyond policy |
| Monitoring → AwaitingHuman | Correction validated and requires human review | HumanActionRequested | Approval bound to exact content and revision |
| Monitoring → MergeReady | Current positive GitLab mergeability, all resolvable discussions resolved, mandatory CI and all other required gates satisfied for current revision/target | DeliveryMarkedMergeReady | Missing/unavailable/stale/negative/unknown mergeability, open resolvable discussion, or failed mandatory job blocks; human confirmation and exceptions cannot substitute |
| MergeReady → Monitoring | Revision, target, policy, or evidence changed/stale | MergeReadinessInvalidated | Previous assessment remains historical |
| MergeReady → Completed | Report complete and every learning candidate has a recorded disposition/processing outcome | DeliveryCompleted | Successful workflow completion only; no GitLab merge or deployment |
| Active/AwaitingHuman/Monitoring/Paused/Blocked → Failed | Terminal failure is established and in-flight/unknown external effects are reconciled or explicitly retained as obligations | DeliveryFailed | Never treat as successful completion; no unsafe retry or automatic compensation |
| Any active state → Paused | User pause, app/process interruption, or safe wait | CheckpointCreated when possible | Reconcile external effects before resume |
| Created/Active/AwaitingHuman/Monitoring/MergeReady/Paused → Blocked | Wrong context, unresolved unknown operation, mandatory failure or failed reconciliation | Blocked with reason and preserved state/evidence refs | Resume only after reconciliation/authorized decision; Completed, Failed and Cancelled do not transition back to Blocked |
| Created/Active/AwaitingHuman/Monitoring/MergeReady/Paused/Blocked → Cancelled | Developer requests cancellation; record confirmed and in-flight external effects | DeliveryCancelled; related ExternalOperations retain independent states | Stop future planned work; reconcile in-flight/unknown effects and report them. Preserve branches, commits, MRs, comments and other effects; do not close, delete, reverse or compensate automatically. Repeated cancel is idempotent; Completed/Failed reject cancellation. |
| Paused/Blocked → prior working state | Resume after checkpoint and effect reconciliation | WorkflowRestored | Provider session may be absent; reconstruct from structured state |

Terminal meaning: `Completed` is successful workflow completion only after MergeReady, report completion and learning-candidate disposition; it does not mean merged or deployed. `Failed` is unsuccessful terminal outcome after effects are reconciled or obligations recorded. `Cancelled` stops future planned orchestration while preserving and reconciling external effects, including after publication. Cancellation is not rollback. `Blocked` is recoverable, not necessarily terminal.

## WorkflowExecution / step / attempt

```mermaid
stateDiagram-v2
  [*] --> Planned
  Planned --> Running
  Running --> Waiting: human / remote evidence
  Running --> Succeeded
  Running --> Failed
  Running --> Interrupted
  Waiting --> Running: condition observed/decision received
  Failed --> Planned: bounded replan
  Interrupted --> ReconciliationRequired
  ReconciliationRequired --> Planned: effects reconciled
  ReconciliationRequired --> Blocked: cannot establish prior effect
  Blocked --> Planned: authorized recovery
```

| State | Meaning / transition rule |
|---|---|
| Planned | Work is defined, no attempt is active. |
| Running | One attempt is active; writer ownership tracked independently. |
| Waiting | Explicitly waiting on human/provider/CI/time; no agent must be active. |
| Succeeded | Attempt produced its declared outcome and required evidence. |
| Failed | Attempt ended with known failure; retry requires policy decision and new AttemptId. |
| Interrupted | Process/app/provider ended before a conclusive outcome. |
| ReconciliationRequired | Inspect workspace and remote effects before repeating step. |
| Blocked | Recovery cannot proceed safely or requires a human decision. |

A WorkflowStep is a named stage; each retry creates a new ExecutionAttempt. WorkflowExecution can contain several steps and survive application restarts using checkpoints.

## AgentExecution

```mermaid
stateDiagram-v2
  [*] --> Requested
  Requested --> Starting
  Starting --> Running
  Starting --> FailedToStart
  Running --> ResultReceived
  Running --> Interrupted
  Running --> ProcessUnknown
  ResultReceived --> Reconciled
  Interrupted --> Reconciled
  ProcessUnknown --> Reconciled: verify process tree
  ProcessUnknown --> Blocked: writer may still run
  Reconciled --> [*]
```

`turn.completed` can produce an observed provider turn boundary but does not prove all child writers exited. `Reconciled` requires the completion semantics needed by the operation. Provider session reference may be absent, expired or nonresumable without invalidating workflow checkpoint.

## HumanActionRequest / FunctionalApproval

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> Granted: valid authorized decision
  Pending --> Rejected: valid rejection
  Pending --> Cancelled: requester/policy cancels
  Pending --> Expired: configured deadline expires
  Granted --> Invalidated: content/revision/action no longer applies
  Rejected --> Superseded: new request after replan
  Granted --> Superseded: new request after material scope change
```

| Transition | Guard/evidence | Result |
|---|---|---|
| Pending → Granted | actor authorized; request open; exact project/delivery/cycle/action/content/revision match | Immutable FunctionalApprovalGranted |
| Pending → Rejected | actor authorized; request current | Preserve reason; correction path resumes without publication |
| Pending → Cancelled/Expired | explicit cancellation or configured deadline policy | No effect authorized |
| Granted → Invalidated | material content/revision/target/action change | Preserve old decision; new approval required |
| Any repeated/late decision | request/decision identity and applicability check | Reject duplicate or stale action |

Expiration is a policy-dependent state; if no deadline applies, omit it for that request. GitLab approval remains a separate external evidence lifecycle.

## ReviewCycle and Finding

ReviewCycle states: `NotStarted → Running → Completed | Failed | Interrupted`; a completion binds reviewer and revision. New relevant revision creates a new cycle or explicit superseding scope, never silently rewrites prior evidence. Evidence can be `Current`, `Stale`, `Unknown`, `Unavailable`, or `NotApplicable` independently from result.

Finding lifecycle: `Detected → Triaged → Planned → CorrectionAttempted → VerifiedResolved`, with branches to `Duplicate`, `FalsePositive`, `AcceptedException`, `Stale`, `Reopened/Recurring`. A finding can remain unresolved after a discussion is closed. Resolution requires evidence of corrected content and applicable validation/review. Repeated finding links to historical finding/cycle rather than deleting it.

```mermaid
stateDiagram-v2
  [*] --> Detected
  Detected --> Triaged
  Triaged --> Planned
  Triaged --> Duplicate
  Triaged --> FalsePositive
  Triaged --> AcceptedException
  Planned --> CorrectionAttempted
  CorrectionAttempted --> VerifiedResolved: evidence passes
  CorrectionAttempted --> Planned: correction fails/rejected
  Detected --> Stale: source revision superseded
  Triaged --> Stale
  VerifiedResolved --> Recurring: new applicable evidence
```

## ExternalOperation

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> Executing
  Executing --> Confirmed: effect read back
  Executing --> Failed: definitive no-effect failure
  Executing --> UnknownOutcome: acknowledgement/effect uncertain
  UnknownOutcome --> Reconciling
  Reconciling --> Confirmed
  Reconciling --> Failed: evidence proves no effect
  Reconciling --> Blocked: result cannot be established
  Blocked --> Reconciling: new evidence/capability
```

`UnknownOutcome` is not failure. Before retry, determine whether effect exists using scoped external identity/fingerprint. A retry is allowed only after evidence proves no effect or policy establishes safe idempotency. `Confirmed` refers to the intended effect, not merely successful HTTP response.

## LearningCandidate / ProjectKnowledge

Candidate: `Proposed → PendingApproval → Approved | Rejected → Activated` with `Superseded`/`Withdrawn` branches. A candidate may be created during delivery and stays inactive until its delivery is current MergeReady, applicable required validations are complete, evidence is sufficient, required approval is current, and project scope/dedup/mandatory-policy checks pass. Stale readiness blocks activation pending reevaluation. `Approved` does not itself mean activated. Activated rules can later be superseded or rolled back while retaining history. No state transition modifies original skill content automatically.

## MergeReadiness assessment lifecycle

A readiness evaluation has result `Ready`, `NotReady`, or `Indeterminate` for a specific revision, target context and policy version. `Ready` requires current positive GitLab mergeability, all resolvable MR discussions resolved, mandatory CI jobs passed under actual configured requiredness, and all other gates. Any new revision, required gate, target change, evidence expiry or capability limitation makes it stale and requires reevaluation. It is an assessment, not a terminal Delivery state and never triggers merge.
