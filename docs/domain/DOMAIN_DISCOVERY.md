# Domain Discovery

## Sources and evidence levels

1. **Approved product baseline:** `docs/product/PRODUCT_VISION.md`, `docs/product/PRD.md`, and approved design specifications. These define required outcomes.
2. **Feasibility evidence:** M02.1 Rounds 1–3 and individual POC reports. These validate bounded observations, not universal provider behavior.
3. **Interaction reference:** the 13 approved screen specifications and Unified Prototype. They describe presentation and user tasks, not context boundaries.
4. **Model proposal:** the domain boundaries and rules in this folder. They remain proposed until product-owner review.

Round 3 used one private personal GitLab.com laboratory. It exercised guarded normal pushes and remote SHA read-back, non-fast-forward rejection, MR/discussion/pipeline operations, SHA-bound reviewer notes/status, two corrected unit-failure pipelines, and reconciliation after a deliberately discarded comment acknowledgement. Zero required GitLab approvals were configured; no human functional approval was claimed. Four Delivery Skill files were read in Downloads, but native installation/invocation was not demonstrated. The scope incident (wrong working directory, temporary commit, reported reset and cleanup) is retained in M02.1 history. See [acceptance](../research/M02_1_ACCEPTANCE.md).

## Lifecycle discovery

| Stage | Business work | Primary owner | Evidence/status | Typical wait or failure |
|---|---|---|---|---|
| Register | Associate project, repository/workspace, rules, integrations, capabilities | Project & Capability Management | Project facts and capability observations | Missing permission or unsupported operation |
| Start | Create stable Delivery and workflow plan | Delivery Orchestration | Initial workspace snapshot and policy | Dirty/unexpected state or unavailable provider |
| Inspect and review | Analyze authorized workspace, run checks, identify findings | Delivery Orchestration + Review & Quality | Findings, skill results, local validation | Agent interruption, stale input, review failure |
| Correct and validate | Plan/apply corrections; run configured checks | Delivery Orchestration | New content reference and local evidence | Human rejection, validation failure, concurrent writer |
| Approve and commit | Request FunctionalApproval when action-specific policy requires it; plan granular authorized commits | Human Governance + Repository Management | Immutable decision bound to approved content when required; verified commits | Content drift or required approval invalidation |
| Publish and open MR | Publish authorized commits, create or reconcile MR | Delivery Orchestration | ExternalOperation and remote resource evidence | Unknown result, push rejection, duplicate risk |
| Monitor | Observe review, discussions, CI, approvals, target changes | Review & Quality | Revision-scoped QualityEvidence | Waiting, stale evidence, provider outage |
| Respond | Diagnose findings/failures; request approval for corrections | Delivery Orchestration + Governance | Correction plan, new approval and revision | Retry limits, infrastructure failure, false positive |
| Assess readiness | Evaluate all required current evidence; never merge automatically | Delivery Orchestration | Reversible MergeReadiness assessment | Any missing, stale, failed, or unknown gate |
| Learn and complete | Propose and decide project-scoped knowledge; create report | Project Knowledge + Delivery Orchestration | Learning disposition and final report | Learning rejected/pending; unresolved items |

## Concept disposition

| Concept family | Domain state, evidence, or derived? | Proposed ownership and identity |
|---|---|---|
| Project, repository association, integration configuration | Domain state | Project & Capability Management; stable ProjectId, WorkspaceId and provider-scoped IntegrationId |
| Delivery | Domain state | Delivery Orchestration; stable DeliveryId across executions and provider sessions |
| Workflow execution, step and attempt | Domain state | Delivery Orchestration; execution and attempt identities; separate from stage definition |
| WriteOwnershipLease | Domain state protecting managed workspace write ownership | Repository Management; one lease keyed by GitCommonDirectoryIdentity, referenced by each WorkflowExecution using that resource |
| Agent execution, provider session, skill invocation | Execution fact plus external reference | Agent Execution; ProviderSessionReference is opaque and provider-scoped |
| Finding, correction plan, correction attempt | Review/workflow state | Review & Quality owns finding lifecycle; orchestration owns execution of approved plans |
| Human request and decision | Immutable governance state | Human Governance; decision binds action, project, delivery, review cycle, revision/content and actor |
| Git tree, commit, publication | Repository facts plus external observations | Repository Management; tree and commit identities are not interchangeable |
| MR, pipeline, job, discussion | External resources/evidence | Review & Quality anti-corruption boundary; host+project scope required for identifiers |
| QualityEvidence | Evidence record, not a blanket success flag | Evidence owner retains origin, scope, revision, freshness and applicability |
| MergeReadiness | Derived, reversible assessment | Delivery Orchestration policy result, with explainable satisfied/missing/stale/failed gates |
| Checkpoint | Durable workflow recovery fact | Delivery Orchestration; distinct from provider session state |
| ExternalOperation | Domain state for intended external effect | Delivery Orchestration; unique OperationId, target, fingerprint, uncertain-outcome lifecycle |
| ProjectRule and activated knowledge | Project-scoped domain state | Project Knowledge; versioned, project-isolated records |
| UsageObservation | Raw external observation | Observability & Efficiency; never equated with normalized usage or cost |
| Trace/span/log/artifact | Operational supporting record | Observability & Efficiency; references only, redaction/retention rules deferred |
| Efficiency experiment | Domain record for controlled comparison | Observability & Efficiency; baseline/variant and independent quality result |

## Modeling decisions and alternatives

- **Delivery is not a workflow run.** A delivery identity survives retries, app restarts, and provider changes. A workflow execution records one orchestration run. This avoids treating a Codex thread or Cursor session as the product's durable identity.
- **Do not put the lifecycle in one aggregate.** Human approval, agent work, Git operations, findings, and external effects have different consistency and retention needs. The Delivery aggregate coordinates references and stage progression; specialized aggregates own independent invariants.
- **Finding ownership is separate from correction execution.** Review & Quality owns source, evidence, disposition, applicability, recurrence and resolution. Delivery Orchestration schedules and executes correction work after required authorization. A finding can have several correction attempts; one correction can address several findings.
- **MergeReady is derived and reversible.** It requires current positive GitLab mergeability evidence plus all other required, applicable evidence, including resolution of every resolvable discussion and mandatory CI. It is re-evaluated when evidence or policy changes. Completed means successful orchestration after MergeReady, report completion and learning-candidate disposition; it does not merge or deploy the MR. Failed and Cancelled remain unsuccessful outcomes.
- **Evidence has specialized semantics.** A shared provenance envelope is useful, but a pipeline result, approval response, human validation, and token observation must not share one success enum. Preserve source-specific payload references and normalize only verified meaning.
- **Project knowledge is not project configuration.** Explicit ProjectRules and learned KnowledgeRules have separate provenance and activation; neither may weaken mandatory product constraints.
- **ExternalOperation differs from the external resource.** A create-MR operation may have unknown outcome while an MR already exists. Reconcile the operation against observed resources before retrying.
- **No shared kernel yet.** Several contexts refer to stable identity values, but no shared mutable domain model is justified. Prefer published language and translation boundaries over coupling.

## Boundaries and non-goals

The candidate contexts do not imply microservices, packages, databases, event sourcing, or deployment boundaries. The model excludes editor, diff viewer, file explorer, terminal, debugger, duplicate agent chat, hidden reasoning, credential values, production schemas, and provider wire contracts.
