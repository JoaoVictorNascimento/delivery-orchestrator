# Requirements Traceability

The approved PRD is authoritative. This matrix links each requirement to use cases, concepts, owning context and evidence/policy. “Unknown” means no supported experimental conclusion exists; design evidence is not implementation validation.

## Functional requirements

| PRD | Screen(s) | Use cases | Concepts / context | Required evidence and policy | Feasibility / remaining unknown |
|---|---|---|---|---|---|
| FR-01 | Projects, Overview | UC-01, UC-03 | Project, RepositoryIdentity, Workspace / Project & Capability | Project identity, rules, validation commands; project isolation | POC-12B synthetic isolation; production config not implemented |
| FR-02 | Agents, Settings, Overview | UC-03, UC-19 | Delivery, WorkflowExecution, AgentExecution, ProviderSessionReference / Delivery, Agent | Shared commands across Cursor/Codex; capability checks | CLI/session evidence bounded; cross-provider common recovery incomplete |
| FR-03 | Delivery Details, Findings & Corrections | UC-03, UC-04 | RepositoryExecutionContext, WorkspaceSnapshot / Repository | Branch/remote/diff/staging snapshot; unexpected state policy | POC-10/10B partial synthetic; wrong-root incident motivates deterministic validation |
| FR-04 | Findings & Corrections, Knowledge | UC-04 | ProjectRule, Finding, SkillDefinition/Result / Review, Knowledge, Agent | Rule provenance, skill/version, files and outcomes | Generic synthetic skill only; original Finding unavailable/unexecuted |
| FR-05 | Delivery Details, Pipeline Monitor | UC-06, UC-12 | LocalValidation, QualityEvidence / Delivery, Review | Configured test/lint/type/build results, missing status | Two controlled test failures corrected remotely; broader matrix incomplete |
| FR-06 | Delivery Details, Action Center | UC-08 | CommitPlan, ApprovedContentReference, VerifiedCommit / Repository | Path/hunk scope, parent/tree sequence, unrelated-change preservation | POC-10/11 synthetic; granular staging on live lab incomplete |
| FR-07 | Action Center, Delivery Details | UC-09 | TargetBranchSelected / Delivery | Eligible branch evidence and explicit human choice | POC-17 branch data observed; product interaction not implemented |
| FR-08 | Delivery Details, Action Center | UC-09 | RevisionReference, EffectiveDiff / Repository | Recomputed target-relative diff, conflict/base evidence | Lab branch/MR reads bounded; conflict matrix incomplete |
| FR-09 | Delivery Details, Pipeline Monitor | UC-10, UC-13 | ExternalOperation, Publication, MergeRequestReference / Delivery | Remote ref read-back, operation reconciliation, scoped MR identity | Real personal lab push/MR; one lost-ack comment not a push/MR network fault |
| FR-10 | Pipeline Monitor, Delivery Details, Overview | UC-11 | ReviewCycle, PipelineEvidence, ExternalResourceReference / Review | Current revision, deduped observations, polling without agent | Lab pipelines and reviewer signal; corporate reviewer/retry not tested |
| FR-11 | Findings & Corrections | UC-04, UC-05, UC-12 | Finding, disposition, CorrectionPlan / Review | Source, evidence, rationale, applicability | Synthetic finding and one live deterministic finding; broad external shapes unknown |
| FR-12 | Pipeline Monitor, Execution Inspector | UC-12 | Diagnosis, PipelineJobEvidence / Review, Delivery | Safe logs, failure cause, bounded retries; no gate weakening | Two cases diagnosed; remainder not tested |
| FR-13 | Findings & Corrections, Action Center | UC-05, UC-06, UC-07 | AppliedCorrection, LocalValidation / Delivery, Repository | Diff summary, validation and manual scenario evidence | Synthetic tests and live correction pipelines; product workflow unimplemented |
| FR-14 | Action Center | UC-07, UC-20 | HumanActionRequest, FunctionalApproval / Governance | Actor, immutable decision, exact snapshot/action scope | Local synthetic approval only; live human approval not claimed |
| FR-15 | Findings & Corrections, Delivery Details | UC-05, UC-07, UC-08, UC-10 | ApprovalInvalidation, ReviewCycle, VerifiedCommit / Governance, Delivery, Repository | Re-run review, new approval, new SHA on correction | SHA-bound lab evidence; full approval rules unavailable |
| FR-16 | Pipeline Monitor, Action Center | UC-11, UC-14, UC-22 | QualityEvidence, MergeReadiness, discussion resolution / Review, Delivery | Current positive GitLab mergeability; all resolvable discussions resolved; required approvals and mandatory CI under actual optionality config | Lab approval gate was vacuous; full readiness unvalidated |
| FR-17 | Knowledge | UC-15, UC-16 | LearningCandidate, KnowledgeRule, version/rollback / Knowledge | Dedup, project scope, approval, provenance; activation only after current MergeReady and required validations | Synthetic isolation; no live knowledge activation |
| FR-18 | Overview, Delivery Details, Execution Inspector | UC-03, UC-13, UC-21 | Checkpoint, WorkflowExecution, ExternalOperation, cancellation / Delivery | Durable structured state, effect reconciliation; cancellation stops future actions but preserves effects; no automatic cleanup/compensation | Synthetic checkpoint and selected lab restart reconciliation; complete engine absent |
| FR-19 | Overview and all monitoring screens | UC-11, UC-19 | Read models from lifecycle/evidence / cross-context | Freshness, reconnect, last update | Local communication POC only; dashboard not implemented |
| FR-20 | Action Center | UC-07, UC-20 | HumanActionRequest/Decision / Governance | Shared decision history, stale/duplicate protection | Synthetic gateway; UX is approved, implementation pending |
| FR-21 | Projects, Overview | UC-01, UC-03, UC-05 | Project, Delivery, RepositoryExecutionContext / Project, Delivery, Repository | Independent projects; one writer per common dir | Synthetic isolation and ownership evidence; external process containment open |
| FR-22 | Delivery Details | UC-16 | DeliveryReport, QualityEvidence, learning disposition / Delivery | Completion requires current MergeReady, report completion and recorded disposition for each candidate; no merge/deploy implication | No production report; source evidence uneven by provider |
| FR-23 | Integrations, Projects, Settings | UC-01, UC-02 | IntegrationConfiguration, CapabilityObservation / Project & Capability | Safe diagnostics, operation-scoped permission | Personal GitLab CLI/API evidence; corporate/MCP/SSH differences remain |
| FR-24 | Insights | UC-17 | Derived metric, denominator, period, baseline / Observability | Population and coverage | No baseline or analytics implementation |
| FR-25 | Overview, Settings, Pipeline Monitor | UC-11 | Notification observation/read model / Observability | Dedup and local preferences | Not tested |
| FR-26 | Overview, Action Center, Pipeline Monitor | UC-18 | Demo scenario, synthetic state / Delivery, Observability | Labeled results; isolated data; no credentials/remote writes/paid AI | Synthetic experiments; demo product mode not implemented |
| FR-27 | All 13 screens, Settings | All UI use cases | Locale preference, localized display values / presentation layer | EN-US/PT-BR, accessible language control and persistence | Design approved; not a domain boundary; implementation pending |
| FR-28 | AI Usage & Efficiency, Execution Inspector | UC-17, UC-19 | UsageObservation, NormalizedUsage / Observability | Raw counters, attribution, semantics, dedup, coverage | Bounded provider samples; cache semantics and billing unresolved |
| FR-29 | AI Usage & Efficiency | UC-17 | Usage measures, experiment/read models / Observability | Filters, safe export, explicit missing values | Not implemented; normalization limited |
| FR-30 | AI Usage & Efficiency | UC-17 | EfficiencyExperiment, baseline, variant, quality result / Observability | Isolated repeatable comparison and quality gates | No experiment runner; quality must be independent |
| FR-31 | Integrations, Agents, Settings | UC-02, UC-19 | CapabilityObservation / Project & Capability | Documented/verified/limited/blocked/stale/unknown per operation | CLI and personal lab observations; capability breadth incomplete |
| FR-32 | All screens | UC-19 | Evidence summaries/references only / presentation | No embedded editor, terminal, diff workspace or duplicate chat | Approved product constraint; prototype is reference only |

## Non-functional requirements

| PRD | Supporting use cases / concepts | Owning contexts | Policy/evidence | Unknown or future validation |
|---|---|---|---|---|
| NFR-01 | UC-01/02/18; local-first delivery | All | No mandatory paid service; explicit quota/capability | Cost across providers and CI |
| NFR-02 | UC-03/13; checkpoints, leases | Delivery, Repository | Recovery and write ownership | Production durable storage/process control |
| NFR-03 | UC-10/13; OperationId | Delivery | Reconcile unknown result; dedup effects | Provider-specific idempotency/failure matrix |
| NFR-04 | UC-02/10/18; capability refs | Project, Repository, Delivery | Least privilege, no secret telemetry, guarded writes | Credential storage and threat model in M04 |
| NFR-05 | UC-11/17/19; domain events/observations | Observability | Correlated safe events and evidence | Retention and persistence implementation |
| NFR-06 | UC-03/11/12/13/21; state machines | Delivery, Review | Timeouts are not success; bounded retry/recovery; cancellation preserves in-flight effect reconciliation | Full provider outage/cancellation validation |
| NFR-07 | UC-11/19; dashboard read model | Presentation/Observability | Freshness and reconnect indication | UI latency/implementation |
| NFR-08 | UC-07/20; human action content | Presentation | Keyboard, focus, non-color status, target WCAG 2.2 AA | Accessibility implementation testing |
| NFR-09 | UC-02/03/19; capability semantics | Project, Agent | Common intent; explicit differences/fallback | Provider portability and macOS-first validation |
| NFR-10 | All | Context boundaries | Separate domain/integrations/UI; ADRs for architecture | M04 modularity decisions and tests |
| NFR-11 | UC-17/19; evidence refs | Observability, all | Redaction, privacy, retention, no reasoning | Retention/deletion design |
| NFR-12 | UC-18; docs/evidence | All | English docs, synthetic data, no proprietary material | Release/install/license validation |

## End-to-end acceptance criteria

| PRD AC | Use cases / scenarios | Domain support | Evidence/unknown |
|---|---|---|---|
| AC-01 | UC-03/06/08/09/10/14/16; S1 | Delivery, Repository, Review | Personal MR lifecycle bounded; production flow unimplemented |
| AC-02 | UC-05/07/10/12; S5/S11/S12 | Review, Governance, Delivery | Multiple-cycle concept; complete real approval untested |
| AC-03 | UC-07; S10 | Governance | Synthetic rejection path; real UI pending |
| AC-04 | UC-07/08; S12 | Governance, Repository | Snapshot invalidation synthetic; production race safety unknown |
| AC-05 | UC-06/12; S6/S7 | Review, Delivery | Two code failures and correction pipelines; infra/retry matrix incomplete |
| AC-06 | UC-11/14; S25 | Review, Delivery | Silent reviewer not success; corporate completion unknown |
| AC-07 | UC-10/13; S19/S20 | Delivery | Comment ack reconciliation demonstrated; MR-create lost ack not established |
| AC-08 | UC-03/13; S15/S16/S18 | Delivery, Agent | Checkpoint/session distinctions; full restart engine absent |
| AC-09 | UC-11/13; S20/S21 | Delivery, Review | Selected dedup/stale signals observed; all out-of-order cases not run |
| AC-10 | UC-01/05; S14/S29 | Project, Repository, Knowledge | Synthetic isolation; process-level boundary remains open |
| AC-11 | UC-11/19 | Presentation/Observability | Local replay experiment; production dashboard pending |
| AC-12 | UC-15; S27/S28 | Knowledge, Governance | Synthetic approval/isolation; real activation pending |
| AC-13 | UC-18 | Delivery | Domain demo must not create remote effects |
| AC-14 | UC-02/10; S26 | Project & Capability | Host-specific access handling; safe error UX pending |
| AC-15 | UC-12/18; S5/S9 | Review, Delivery | External text untrusted invariant; security implementation pending |
| AC-16 | UC-20; S10/S18 | Governance | Duplicate/stale decision guard; accessible UI pending |
| AC-17 | UC-18 | Delivery | Synthetic scope modeled; clean install not verified |
| AC-18 | UI crosswalk | Presentation | Locale is presentation preference, not domain context; implementation pending |
| AC-19 | UC-17; S observations | Observability | Raw/missing distinction modeled; provider semantics unresolved |
| AC-20 | UC-02/11/14; S25/S26 | Capability, Review | Unsupported/unverified states remain safe; full matrix incomplete |
| AC-21 | UC-04/20 | Review, Governance | Evidence references without embedded workspace; prototype/UI validation pending |
| AC-22 | UC-17 | Observability | Consistent definitions/coverage; experiment quality gate required |

## Approved screens crosswalk

Screens are read models and command entry points, not bounded contexts.

| Screen | Use cases | Main concepts and contexts | Evidence/policies / unknown |
|---|---|---|---|
| Overview | UC-03, UC-11, UC-16 | Delivery status, waiting reason, activity / Delivery + Observability | Freshness, next action, pending items; production projection unknown |
| Delivery Details | UC-03, UC-08–16 | Delivery graph, cycles, commits, findings, evidence, report / multi-context | Distinguish local, published and CI SHA; no single progress percentage |
| Action Center | UC-07, UC-09, UC-15, UC-20 | HumanActionRequest, decision history / Governance | Immutable scope, stale/duplicate rejection; chat uses same gateway |
| Execution Inspector | UC-19 | WorkflowStep, Attempt, AgentExecution, Trace/Artifact refs / Agent + Observability | Safe structured facts only, never hidden reasoning |
| Findings & Corrections | UC-04/05/12 | Finding, plan, attempt, disposition / Review + Delivery | Origin, scope, applicability, correction and resolution history |
| Pipeline Monitor | UC-11/12/14 | Pipeline/job evidence and diagnosis / Review | SHA/type/target applicability, sanitized logs, retries under policy |
| Knowledge | UC-15 | ProjectRule, LearningCandidate, KnowledgeVersion / Knowledge | Project isolation, provenance, approval, rollback |
| AI Usage & Efficiency | UC-17 | UsageObservation, NormalizedUsage, experiment / Observability | Missing != zero, coverage and independent quality |
| Agents | UC-02/19 | AgentRole, provider capability, skill reference, run history / Agent + Project | Capability is scoped; no provider session as Delivery identity |
| Projects | UC-01/03 | Project, RepositoryIdentity, Workspace, ProjectRule / Project | Project isolation and authorized repo context |
| Integrations | UC-02 | IntegrationConfiguration, CapabilityObservation / Project | Safe configuration diagnostics, host-specific scopes |
| Settings | UC-02/18/20 | Policy preferences and UI preferences / Project + presentation | Separate domain policy from locale/theme; no hidden weakening |
| Insights | UC-17 | Derived productivity/quality metrics / Observability | Denominator, period, baseline, coverage; distinguish from token analytics |
