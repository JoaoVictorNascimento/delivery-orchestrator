# Architecture Overview — M04.1

**Status:** Architecture decisions accepted by the product owner on 2026-12-11; safety and persistence conditions remain open.
**Decision date for evidence snapshot:** 2026-11-27.

## Purpose and boundaries

Delivery Orchestrator is a local-first control system that supervises delivery work across a developer's existing IDE/AI agent, local repositories, GitLab and CI. It coordinates; it does not replace an IDE, code editor, GitLab workspace, CI system, reviewer, or human decision-maker. The first audience remains a single developer on a workstation. Team/multi-user use is a future extension, not an initial architecture assumption.

This M04.1 proposal recommends logical and deployment direction. It does not select a database, durable queue, process-isolation mechanism, secret store, wire contract, MCP schema, polling interval, packaging method, or production dependency versions. Those are assigned to later investigations.

## M03 acceptance verified

The repository contains [M03 acceptance](../domain/M03_ACCEPTANCE.md) with status `ACCEPTED`, the [product-owner decision record](../domain/PRODUCT_OWNER_DECISIONS.md), and a [completed domain review](../domain/DOMAIN_REVIEW.md). The domain README had stale proposal wording; it was aligned in this task. M03 accepted contexts, policies and concepts are referenced throughout this folder.

Key decisions held as hard constraints here:

- No redundant initial FunctionalApproval; correction publication and material behavior changes follow the accepted action-specific validation rule.
- MergeReady requires current positive GitLab mergeability, all resolvable discussions resolved, and other required evidence. Unknown/stale/unavailable/negative evidence blocks it.
- AcceptedException is scoped and auditable but cannot bypass mandatory constraints, approvals or gates.
- Optional CI jobs follow actual configured semantics; failures remain visible warnings.
- Completed follows MergeReady, reporting and learning disposition; it does not mean merged or deployed.
- Cancellation preserves external effects and requires reconciliation of in-flight/unknown operations.
- Knowledge activation requires current MergeReady, applicable validations, sufficient evidence, human approval, and project isolation.

## Architecture driver catalog

Priorities: **P0** protects product correctness/safety or a first-release requirement; **P1** materially affects quality or planned capability; **P2** is a future extension or optimization. Driver IDs are stable identifiers for traceability.

| ID | Priority | Driver and source | Architectural influence |
|---|---|---|---|
| AD-01 | P0 | Deterministic repository and operation authorization (PRD FR-06/08; M02.1 wrong-root incident) | Every mutation must pass through a trusted application boundary that binds Project, canonical repository identity, operation, content, branch/remote and authorization. Prompt text and UI state cannot authorize writes. |
| AD-02 | P0 | Recovery and external-effect reconciliation (PRD FR-18, NFR-02/03/06; M02.1 partial lost-ack evidence) | Durable business/workflow state must be distinct from provider sessions and dashboard connections; unknown outcomes require scoped read-back before retry. Persistence/transaction details belong to M04.3/4. |
| AD-03 | P0 | Human governance and evidence integrity (PRD FR-14–16, NFR-03/05; M03 Q01–Q08) | Keep approval, reviewer completion, CI, GitLab mergeability and discussion resolution as separate evidence; decisions are immutable and revision-bound. No agent-only authority for mandatory gates. |
| AD-04 | P0 | Local-first and low operating cost (Vision principles 1/11; NFR-01) | Core coordination, state and dashboard must run locally without required SaaS, paid AI API, message broker or cloud backend. External provider use remains optional/capability-aware. |
| AD-05 | P0 | Project and workspace isolation (PRD FR-21, NFR-04; M03 INV-01/24/26) | Project identity must scope repository access, knowledge retrieval, decisions, configuration and telemetry. Managed write ownership is coordinated by Git common directory. |
| AD-06 | P0 | Human/CI waiting without an active agent (Vision recovery; PRD FR-10/18; M03 state machine) | Waiting and monitoring are workflow states; no agent process or provider session may be required to remain alive. Monitoring runs only while the local application host is running. |
| AD-07 | P0 | Controlled provider execution and observable lifecycle (PRD FR-02/04/05/23/31; M02.1 Cursor/Codex CLI experiments) | Provider execution is behind adapters; process completion, cancellation, capability and raw telemetry are supervisor-owned and version-scoped. Provider session IDs are not workflow identity. |
| AD-08 | P0 | Published-content integrity (PRD FR-06/08/09; M02.1 local tree verification and personal GitLab guarded push) | Separate worktree fingerprint, authorized tree/commit sequence and remote ref read-back. Revalidate immediately before a write. Never force-push or publish unverified content. |
| AD-09 | P0 | Visible, reconnectable delivery state (PRD FR-19/20, NFR-05/07; approved 13 screens) | Dashboard is a read/decision client over persisted application state; disconnect/reconnect fetches current state and event gap. Stale data cannot authorize mutation. |
| AD-10 | P0 | Open-source reproducibility and synthetic demo (PRD FR-26, NFR-12) | Avoid proprietary runtime requirements; document licensing, supported platforms and setup; demo state/fixtures remain isolated and synthetic. |
| AD-11 | P1 | Maintainable module boundaries and parallel changes (PRD NFR-10; M03 bounded contexts; future M05) | Keep code boundaries aligned to M03 ownership, forbid reverse/circular dependency; allow branch/worktree parallelism without one package per context. |
| AD-12 | P1 | Privacy-aware structured observability (PRD FR-04/28/29, NFR-05/11; M02.1 token ambiguity) | Store safe correlated facts and raw usage semantics with explicit missing values; no hidden reasoning or indiscriminate code/log retention. Retention and telemetry normalization remain open. |
| AD-13 | P1 | Cross-platform evolution (Vision public-project principles; PRD NFR-09; macOS-only observed environment) | Keep OS process/path/credential handling behind narrow adapters and validate Windows/Linux before claims. Initial discovery evidence is macOS only. |
| AD-14 | P1 | Changeability across actual providers (Vision provider-independent principles; Cursor/Codex and GitLab evidence) | Normalize demonstrated variance behind small anti-corruption adapters. Keep host/version/operation capability and unknown semantics explicit; avoid speculative plugin ecosystem. |
| AD-15 | P1 | Localization, themes and accessibility (PRD FR-27, NFR-08; M02 approved design) | Preserve all 13 screens, en-US/pt-BR, light/dark/system, keyboard/accessibility requirements and approved shadcn-based design baseline. UI state remains separate from domain policy. |
| AD-16 | P2 | Efficient resource use and measured AI optimization (PRD FR-29/30, NFR-01; ambiguous cache/billing semantics) | Collect only provider-reported values; missing is not zero. Optimize only against independent quality gates and comparable evidence; experiment runner is later scope. |
| AD-17 | P2 | Future hosting/provider expansion (PRD explicitly GitLab-first; Vision future possibilities) | Keep GitLab-specific vocabulary out of core domain where variance is observed, while leaving GitHub hosting and additional agent/reviewer providers optional. Do not build a general plugin marketplace. |

## Requirements and constraint classes

### Functional architecture drivers

The initial system needs multi-project and multi-delivery workflow state; supervised agent tasks; explicit decisions through one Action Center gateway; local review/validation and granular authorized commits; explicit target selection and safe GitLab publication; MR, discussion and pipeline evidence; correction cycles; learning candidates with project isolation; resumable workflow and audit/report; a local dashboard and chat/CLI/MCP entry surfaces using one source of state.

### Quality attributes

Prioritized measurable scenarios live in [QUALITY_ATTRIBUTE_SCENARIOS.md](QUALITY_ATTRIBUTE_SCENARIOS.md). The highest priorities are repository/data integrity, security, reliability/recoverability and correctness of human governance. Testability, maintainability, observability, usability and portability support those P0 qualities. Performance and broad extensibility are below integrity and safety absent evidence of a scale need.

### Technical and delivery constraints

- Existing working branch is a documentation/design repository, not an implementation workspace. No application package or dependency installation exists.
- Candidate technology baseline from product/design/research docs: TypeScript, Node.js, pnpm, React, Vite, shadcn/ui, Fastify, SQLite, Git CLI, GitLab REST, Cursor/Codex CLI, MCP, SSE, Zod, Pino, Vitest and Playwright. Each remains a candidate except approved UI/product direction and bounded experimental evidence; see [technology evaluation](TECHNOLOGY_EVALUATION.md).
- macOS is the only host observed in the feasibility inventory; cross-platform guarantees are not established.
- Incremental implementation, testable modules, worktree-aware parallel work, no mandatory paid service, English public documentation and synthetic demo data are required.

### Business/product constraints

Local-first, no mandatory cloud or paid AI API; no automatic merge, force push, unauthorized mutation, quality-gate weakening, approval bypass, cross-project knowledge sharing, unverified publication, dependence on hidden reasoning, or active-agent requirement during human/CI waits. Preserve approved 13-screen UX, design system, EN-US/PT-BR, themes and “Orchestrate, don't duplicate.” Do not add editor/diff/terminal/chat surfaces.

### Environmental assumptions (must be validated)

| Assumption | Current basis | Validation boundary |
|---|---|---|
| A-01 A developer can run a local Node application and browser dashboard. | Local platform is product direction; Node v22.17.1 appeared in the 2026-11-26 inventory. | Reassess supported LTS/runtime/platform matrix before packaging. |
| A-02 The user has existing IDE/agent, Git and GitLab accounts/capabilities where needed. | M02.1 observed selected installed Cursor/Codex CLIs and personal GitLab.com lab only. | Authentication and operation permissions are separate, per host/project/version. |
| A-03 The application host remains running during background CI polling. | Local-first design; no machine-off promise. | Product states monitoring paused when process/OS stopped; resume with reconciliation. |
| A-04 Initial user is one developer, but several local deliveries/projects may be active. | Approved Vision; team use future. | Do not infer multi-user authorization model; Q18 remains open. |

### Architecture risks and future extension drivers

Risks are detailed in [ARCHITECTURE_RISKS.md](ARCHITECTURE_RISKS.md); uncertain items are not claimed as mitigated. Likely future extensions are additional agent/reviewer providers, host variants and optional GitHub delivery, local daemon mode, telemetry adapters and more test platforms. They justify small provider boundaries, not general-purpose plugins or remote services now.

## Architecture style evaluation

Deployment style, code organization, process topology, communication and extension model are separate axes. A modular monolith can contain feature-oriented modules, ports/adapters and a small number of supervised child processes without making every domain context a deployment container.

### Scoring method

Scores are comparative design judgments, not measured performance or a formal ATAM result. Each criterion is rated 1 (poor fit) to 5 (strong fit). Weighted score is `sum(weight × rating) / 100`, on a 1–5 scale. Weights privilege safety and data consistency; the matrix is a discussion aid and does not remove owner approval.

| Criterion | Weight |
|---|---:|
| Local-first fit and distribution | 15 |
| Recovery/reliability potential | 15 |
| Security/integrity boundary potential | 15 |
| Cross-module consistency for local state | 15 |
| Operational simplicity and resource cost | 15 |
| Testability and independent development | 10 |
| Needed provider extensibility | 5 |
| Portability/compatibility | 10 |
| Total | **100** |

| Option | Local | Recovery | Security | Consistency | Operations | Test/dev | Extension | Portability | Weighted score | Assessment |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| A. Layered monolith | 5 | 2 | 2 | 3 | 5 | 3 | 2 | 3 | 3.25 | Small runtime, but technical layers alone obscure M03 ownership and invite cross-cutting coupling. |
| B. Modular monolith | 5 | 3 | 4 | 5 | 5 | 4 | 3 | 4 | **4.25** | Best initial foundation: explicit domain modules, one local app boundary and no distributed operations. Recovery still depends on M04.3/4 design. |
| C. Modular monolith + internal event-driven coordination | 5 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4.15 | Useful selectively for notifications and durable work; risks hidden ordering, duplicate handling and premature event infrastructure if every call becomes async. |
| D. Multi-process local architecture | 5 | 4 | 4 | 3 | 2 | 4 | 3 | 3 | 3.55 | Process separation can contain failure but adds lifecycle, IPC, shared-store and upgrade concerns. Use child processes for agent/Git tools; reconsider a separate worker after M04.2/4. |
| E. Microservices | 1 | 3 | 2 | 1 | 1 | 3 | 4 | 4 | 2.10 | Remote service operations, deployment and distributed consistency conflict with no cloud/local simplicity; no scale/team need supports this cost. |
| F. Plugin-oriented/microkernel | 4 | 3 | 3 | 4 | 4 | 4 | 5 | 4 | 3.75 | Provider interfaces are justified; a general plugin loading, trust and compatibility model is speculative and expands attack surface. |

### Recommendation

Recommend **Option B, a modular monolith**, with selective in-process events and durable background activities only where workflow semantics require them (an Option C technique, not a broker/Event Sourcing commitment). Start with synchronous application use-case calls when the caller needs an immediate decision; publish immutable facts for projections/notifications; persist long-lived work using the M04.3/4 design. Keep the initial runtime local and single-deployable. Treat supervised agent/Git subprocesses as execution boundaries; defer a dedicated worker/daemon until process and recovery investigations show it is needed.

Option B is not a claim that one process guarantees safety. Repository identity, authorization, process control, credential boundaries and child lifetime need deterministic enforcement in M04.2/M04.4. Proposed ADR-001 records this as a recommendation pending owner approval.

## Domain architecture recommendation

Use a pragmatic **ports-and-adapters dependency direction** within M03-owned business modules. Domain rules depend only on stable business values/policies; application use cases coordinate those rules and owned capabilities; adapters translate HTTP, MCP, Git, GitLab, agents, storage and OS behavior at the boundary; a composition root wires dependencies. UI presentation is a client, not a domain dependency.

Use feature-oriented vertical slices inside an application module where a user capability crosses policy, execution and view concerns. This complements (does not replace) module ownership. Conventional layering is useful as an internal dependency rule, not as the top-level organization. Clean Architecture and Hexagonal Architecture name related dependency principles; avoid enforcing identical concentric folder hierarchies or creating domain services/repositories without a business consistency need. M03 aggregates are conceptual consistency boundaries, not a direct package/database mapping.

Direction: `Interface adapters → Application → Domain`; infrastructure adapters implement ports owned by Application/Domain and are wired from the composition root. Domain and application modules must not import Fastify, React, GitLab DTOs, SQLite packages, Cursor/Codex types, MCP SDK, or Zod/Pino types. Translate/validate untrusted inputs at edges; do not share provider payloads as domain values.

## Trade-off summary

| Conflict | Initial balance | Why / next owner |
|---|---|---|
| Process isolation vs implementation simplicity | One app process with explicitly supervised external agent/Git processes; no separate generic worker yet. | Provides strong OS-boundary work for provider tools without prematurely operating multiple app services; M04.2/4 must prove safe lifecycle/ownership. |
| Local-only vs remote accessibility | Bind dashboard/API to local access by default; no public endpoint. | Fits single-developer product and avoids cloud dependency; secure local discovery/auth details belong to M04.2/5. |
| Telemetry vs privacy/storage | Allowlisted structured events, references and raw usage facts; no hidden reasoning, broad code/log capture or remote cache. | Observability must support recovery without collecting unnecessary content; retention/redaction in M04.6. |
| Concurrency vs workspace integrity | Allow multiple deliveries, serialize managed writes by Git common directory, use read-only observations where safe. | Context permits multiple deliveries but the lab ownership lock is advisory; M04.2/4 and M07 must validate. |
| Provider flexibility vs complexity | Small provider ports for actual Cursor/Codex/GitLab differences; manual fallback; no runtime plugin marketplace. | Existing evidence shows CLI event/capability variance; additional vendors remain future extension. |
| Strong consistency vs asynchronous effects | Commit local authorization/state transitions before explicit external operation; reconcile unknown effect before retry; no implied atomic transaction with GitLab. | External systems cannot join a local transaction. Event persistence/idempotency detail in M04.3/4. |
| Automation vs human governance | Automate observation, policy evaluation and safe repetition; require explicit decisions for required human actions. | Preserves accepted M03 decisions; agent confidence/text cannot substitute for required evidence. |
| Extensibility vs first-release scope | Adapter seams for demonstrated provider variance; add providers only with capability and integration evidence. | Avoids hypothetical abstractions and unsafe dynamic plugins. |
| Framework convenience vs control | Thin HTTP adapter around framework-independent use cases; proposed Fastify rather than framework-shaped domain. | Framework convenience does not define business modules; see technology evaluation and ADR-006. |
| Remote task caching vs privacy | No remote build/task cache initially. | Tooling cache can move code-derived artifacts off-device; no measured need offsets privacy/operational cost. |

This was a lightweight driver and trade-off review, not a formal ATAM evaluation.

## Traceability and linked proposals

Driver/quality mappings are in [quality scenarios](QUALITY_ATTRIBUTE_SCENARIOS.md). Proposed dependency and data ownership are in [module architecture](MODULE_ARCHITECTURE.md) and [data ownership](DATA_OWNERSHIP.md). [Technology candidates](TECHNOLOGY_EVALUATION.md), [process topology](PROCESS_TOPOLOGY.md), [risks](ARCHITECTURE_RISKS.md), [fitness functions](ARCHITECTURE_FITNESS_FUNCTIONS.md), and [open questions](M04_1_OPEN_QUESTIONS.md) specify where this recommendation remains conditional.

The product owner accepted M04.1 and the ADRs on 2026-12-11. See the [ADRs](adr/README.md) and the [M04.1 acceptance record](M04_1_ACCEPTANCE.md) for the decision boundary and unresolved gates.
