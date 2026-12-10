# Module Architecture

**Status:** Proposed logical code boundaries. Not services, packages, database schemas, or M05 shared contracts.  
**Source of truth for domain ownership:** [M03 bounded contexts](../domain/BOUNDED_CONTEXTS.md) and [context map](../domain/CONTEXT_MAP.md).

## Recommendation

Represent the eight accepted M03 contexts as **logical modules inside the local application core**. They need not all become separately compiled packages. Project & Capability Management, Human Governance, Review & Quality, Repository Management, Agent Execution, Project Knowledge and Observability & Efficiency own their facts and policies. Delivery Orchestration coordinates application workflows by invoking their public application capabilities and retaining references, not by copying or mutating their owned data.

Each module exports a small application boundary (commands/use cases and typed outcomes). Its domain policies and implementation details remain private. A consumer may depend on another module's published application boundary or stable domain-language references; it may not import that module's persistence/adapter internals. A lightweight review rule is preferable to identical folder templates.

## Proposed module catalog

| M03 context / technical role | Responsibility and owned concepts | Public application boundary / consumers | Allowed dependencies | Forbidden dependencies / consistency / testability |
|---|---|---|---|---|
| **Project & Capability Management** — supporting business module | ProjectId, repository/workspace association, integration configuration references, host/project/operation-scoped CapabilityObservation. | Register/configure project; query capability for Delivery, Repository, Agent and UI read models. | Small identity primitives; injected credential-reference/capability ports; composition root. | Must not expose secret bytes, provider DTOs or infer permissions from login. Test capability freshness/unknown and project scope with fake providers. |
| **Delivery Orchestration** — core business module | Delivery lifecycle; WorkflowExecution/step/attempt coordination; waits, checkpoint references, ExternalOperation coordination; readiness assessment reference and completion/report disposition. | Start/resume/pause/cancel delivery, invoke named workflow actions, evaluate readiness, produce report and status queries. | Published capabilities of other modules; stable IDs/evidence refs; application clock/result semantics. | Must not own approval, finding, agent, GitLab or knowledge policy data; no direct ORM/provider/OS imports. Test state transitions with deterministic ports/clock and unknown-effect fixtures. |
| **Repository Management** — supporting business module | RepositoryExecutionContext, snapshots, approved-content refs, commit plan/verification, WriteOwnershipLease per Git common directory, remote-ref observations. | Inspect/authorize snapshot; acquire/reconcile lease; verify commit; request authorized publication and return evidence. | Project identity/capability, Delivery operation context, injected Git/filesystem/process ports. | No direct agent shell authority; no cross-project path access; no provider payload in domain. Test wrong root/remote/tree, external drift and lease lifecycle with disposable repos/fakes. |
| **Human Governance** — supporting business module | HumanActionRequest, immutable actor-attributed FunctionalApproval/AcceptedException/learning decisions, scope/revision applicability and invalidation. | Request, decide, query and revalidate human action; consumers Delivery, Repository, Review and Knowledge. | Stable project/delivery/revision references and injected actor authorization/clock. | Cannot itself resolve a finding/discussion or alter quality evidence; no UI/auth-provider dependency in domain. Test stale/replayed/duplicate decisions and exact-scope authorization. |
| **Review & Quality** — supporting business module | ReviewCycle, Finding, source and revision provenance, discussion/reviewer/pipeline/job observations, QualityEvidence applicability. | Record observations, evaluate evidence applicability, find unresolved items, provide evidence for Delivery readiness. | Project/delivery/revision Published Language; provider adapters only via ports. | Must not equate review signal, approval, CI, mergeability or readiness; no GitLab DTO leakage. Test stale/unavailable/unknown evidence and discussion resolution independently. |
| **Agent Execution** — supporting business capability/module | AgentRole/config references, AgentExecution/attempt, ProviderSessionReference, skill invocation/result, process completion observations. | Start/cancel/observe execution, return safe structured result and capability facts to Delivery. | Project Capability, RepositoryExecutionContext as scoped input, process/agent adapters. | No direct approval, commit, publish, merge, learning activation or durable Delivery ownership; do not persist hidden reasoning. Test provider fakes, interruption, malformed result and child reconciliation. |
| **Project Knowledge** — supporting business module | ProjectRule refs, LearningCandidate, KnowledgeEvidence, approved active KnowledgeRule versions, supersession/rollback. | Propose, deduplicate, decide, activate after M03 gates, retrieve active scoped rules for Agent/Delivery. | Project, Delivery readiness, Human Governance decision refs, evidence and validation refs. | No cross-project lookup, policy weakening, agent text authority or automatic source-skill writes. Test project mismatch, stale readiness, duplicate activation and rejected decision. |
| **Observability & Efficiency** — supporting capability/module | Safe domain/execution/provider observations, usage values with raw semantics, correlation, derived metrics and experiments. | Record allowlisted observation; query event/report/usage projections; publish insights to UI. | Subscription to safe facts from all owners; injected clock/redaction/sink port. | Cannot authorize or mutate workflow; no hidden reasoning/secrets/indiscriminate code capture. Test missing vs zero, redaction, duplicate counters, correlation and derived-metric provenance. |

### Application-level supporting capabilities

The following are technical capabilities, not new bounded contexts or shared business kernel: interface adapters (HTTP/SSE/MCP/CLI as approved later), local composition root/lifecycle, configuration loading, process supervision, safe serialization, event/read-model projection, correlation metadata, structured logging, artifact storage, and persistence. Assign exact hosting/ownership in M04.2–M04.6; do not create a generic “Common” business module.

## Dependency rules

1. **Domain depends on domain concepts only.** A domain module cannot import React, Fastify, Node HTTP/process APIs, storage drivers, GitLab/Cursor/Codex SDKs, MCP SDK, logging packages or validation-library types.
2. **Application coordinates; it does not reach into internals.** A use case may call another module's published application boundary or publish a business fact. It may not issue direct SQL against another context's state.
3. **Adapters depend inward.** HTTP, UI, MCP, Git/GitLab, agent and database adapters translate external data and invoke application capabilities. Core behavior does not call adapter packages.
4. **Delivery is coordinator, not data owner.** For example, Delivery requests a current evidence assessment from Review & Quality and a decision-applicability result from Human Governance; it stores the returned refs and advances only if its aggregate policy guards pass.
5. **No cycles.** Two-way domain calls are forbidden. Shared facts move through stable references/events and application coordination. If modules need each other's private fields, revisit ownership rather than add a “shared” model.
6. **Composition is explicit.** One composition root wires modules and adapters; test compositions substitute deterministic fakes. Do not introduce a service locator or global mutable singleton to evade dependency direction.

## Coordination patterns

| Need | Proposed interaction | Why |
|---|---|---|
| Developer asks to start/cancel/select/approve | Synchronous application command, typed accepted/rejected/waiting outcome | Caller needs immediate authorization/status. A command is intent, not proof of an external effect. |
| Delivery needs repository snapshot/evidence/decision result before next guarded step | Synchronous call to owning module's application boundary | Makes policy outcome explicit and keeps source context authoritative. |
| Owner records a durable business fact (approval, finding, publication, pipeline observation) | Owner commits fact first, then publishes an internal notification/read-model update | Consumers can refresh projections without owning or mutating source facts. Exact persistence/outbox guarantees remain M04.3. |
| Workflow needs long delay, retries or unknown-effect reconciliation | Durable activity/operation under Delivery workflow coordinator (mechanism M04.4) | In-process timer/event is insufficient across process restart; do not assume broker. |
| External side effect | Explicit application port/adapter with operation identity, precondition and read-back/reconciliation | External API/CLI is not part of local transaction; M03 requires unknown outcomes not be blindly retried. |
| Browser state update | Local read-model query plus optional server event stream, then refresh snapshot on reconnect | Browser is a consumer, not state authority; dashboard event stream is distinct from domain event persistence. |

Do not use Event Sourcing as a consequence of having events. Domain fact, command, ephemeral app notification, durable scheduled activity, external effect and UI event have different ownership/retention needs. M04.3/4 selects persistence and delivery semantics.

## Shared kernel and shared infrastructure

M03 rejected a broad Shared Kernel. M04.1 proposes only a tiny **platform primitives** library if multiple real modules need identical mechanics: opaque identifier wrapper helpers, `Clock`, correlation metadata, typed `Result`/error envelope, and test fixture utilities. These have no domain behavior and must not become a place for arbitrary shared DTOs.

Ownership rules:

- A domain owner defines its own business types and public application boundary.
- A Published Language value (ProjectId, DeliveryId, RevisionReference, evidence ref) is shared only where its semantics and equality are genuinely the same; host-scoped identifiers retain source.
- API contracts belong to M05 and must not be mistaken for a Shared Kernel.
- Shared UI components belong to the dashboard presentation layer, not the domain core.
- Logging, process, filesystem, persistence and clock implementations are infrastructure; modules consume narrow owned ports only when behavior needs them.
- Common test utilities are dev-only and cannot be imported by production runtime modules.

## Proposed dependency map

```mermaid
flowchart LR
  UI[Dashboard / Chat / Future CLI or MCP adapters] --> APP[Application use cases / composition]
  APP --> DO[Delivery Orchestration]
  APP --> PM[Project & Capability]
  APP --> RM[Repository Management]
  APP --> HG[Human Governance]
  APP --> RQ[Review & Quality]
  APP --> AE[Agent Execution]
  APP --> PK[Project Knowledge]
  APP --> OE[Observability & Efficiency]
  DO -->|published capabilities / references| PM
  DO -->|commands and verified facts| RM
  DO -->|action requests / decision result| HG
  DO -->|evidence assessment| RQ
  DO -->|bounded execution request| AE
  DO -->|candidate processing| PK
  PM -. safe facts .-> OE
  RM -. safe facts .-> OE
  HG -. safe facts .-> OE
  RQ -. safe facts .-> OE
  AE -. safe facts .-> OE
  PK -. safe facts .-> OE
  DO -. safe facts .-> OE
  EXT[Git / GitLab / Cursor / Codex / CI] <--> AD[Infrastructure adapters]
  AD -->|implements ports| APP
  COMP[Composition root] --> APP
```

The dashed edges are observations, not reverse dependencies. Actual import rules and shared contracts are provisional until M05.

## Component-level boundaries and test strategy

Every module should have unit-level policy tests, application tests with fake ports, and only the owning adapter's integration tests. Cross-module scenarios call public application boundaries in an in-memory composition, then add selected storage/provider contract tests in later milestones. No individual module receives direct access to another module's physical persistence. M04.3/5 determines how local atomicity and stream notifications implement these boundaries without creating one database per context.

See [module dependency map](MODULE_ARCHITECTURE.md) and preliminary [C4 component view](diagrams/COMPONENT_DIAGRAM.md).
