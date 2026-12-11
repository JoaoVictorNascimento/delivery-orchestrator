# M04.1 Open Questions and Investigation Handoffs

These questions preserve uncertainty; their presence does not authorize later work. The product owner accepted M04.1 as documentary discovery on 2026-12-11; M041-Q01 to Q07 below were resolved on 2026-12-11 by the acceptance of D-01 to D-09 (Q07 amended to include Claude Code).

## M04.1 product-owner decisions

| ID | Question | Proposed option | Alternatives / consequence | Reversible? |
|---|---|---|---|---|
| M041-Q01 | Accept a modular monolith as the primary deployment/code foundation? | See proposed ADR-001; logical modules, single local deployable. | Layered monolith is simpler initially but obscures M03 ownership; multi-process/microservices add local operations. | High before implementation; moderate after runtime contracts. |
| M041-Q02 | Accept ports-and-adapters dependency direction and logical module boundaries? | See ADR-002/003; domain/application inward, adapters outside, no per-context package assumption. | Conventional layering/feature-only organization may blur ownership or cause framework coupling. | High while codebase is absent. |
| M041-Q03 | Accept the first-runtime candidate of TypeScript on supported Node LTS and a thin Fastify API adapter? | See ADR-005/006; no exact runtime pin now. | Other runtimes/frameworks are viable but require alternative package/provider support; do not change domain module semantics. | Moderate after application and CLI integration exist. |
| M041-Q04 | Accept pnpm workspaces only when dashboard and core become separately buildable; keep context modules inside core? | See ADR-003. | One package is simpler; packages per context fragment contracts and releases. | High before packages are published. |
| M041-Q05 | Accept one core process with supervised tool children as the initial topology hypothesis, with no daemon/worker commitment? | See ADR-004; security and process safety remain M04.2/4 gates. | Separate worker/daemon improves lifecycle options but adds IPC, transaction and OS support complexity. | Moderate; process APIs and storage contracts can make change costly. |
| M041-Q06 | Accept synchronous use-case calls by default, owner-published fact notifications selectively, and no broker/Event Sourcing in initial scope? | See ADR-008. | Fully async messaging can improve decoupling but expands ordering/delivery/replay design. | High while no runtime contracts exist. |
| M041-Q07 | Accept provider adapters for demonstrated Cursor/Codex/GitLab variance and no general plugin marketplace? | See ADR-007. | Dynamic plugins create trust/version contracts before a justified ecosystem exists. | Moderate if plugin authors/users are introduced later. |

## Questions assigned to M04.2 — Security & Process Isolation

- What OS-level controls reliably constrain agent/Git child processes, filesystem scope, process descendants and effective remote destination on each supported platform?
- What credential source/secret reference model works on macOS, Windows and Linux while separating GitLab API, Git SSH, MCP and provider-auth capabilities?
- How is a local HTTP endpoint discovered and protected against browser-origin, DNS-rebinding, CSRF, local-process impersonation and accidental network exposure?
- What happens to child writers and ownership leases after parent crash, OS restart, user shutdown or forceful termination?
- What threat model, permissions matrix and adversarial acceptance criteria prove repository mutation cannot bypass authorization?

## Questions assigned to M04.3 — Persistence & Transaction Management

- Choose storage engine and local data/artifact locations; evaluate SQLite vs other local options against single-writer concurrency, reliability, migration and distribution.
- Define local atomic boundaries for decisions, delivery transitions, external operation intent, readiness evidence, learning activation and outbox/read-model updates.
- Decide journal/event retention vs derived projections; backup/restore, integrity checks, schema migration, deletion/retention and crash consistency.
- Determine artifact storage/content-addressing, size quotas, encryption and referential integrity; avoid raw source retention unless needed and approved.

## Questions assigned to M04.4 — Workflow Engine & Recovery

- Define durable activity scheduling, waits, deadlines, polling/backoff, bounded retry and restart reconciliation without a long-lived agent requirement.
- Decide whether any dedicated local worker/daemon is justified; handle single-instance ownership, process trees, task leases, graceful shutdown and orphan recovery.
- Specify compensation vs no-compensation policy (M03 cancellation preserves effects), operation identity/idempotency, checkpoints and recovery report semantics.
- Define concurrency behavior for multiple deliveries sharing repository, worktree, Git common dir, provider quota or target branch.

## Questions assigned to M04.5 — Integration & Communication Architecture

- Finalize local application API, dashboard REST/SSE update/replay, CLI/MCP hosting and local process/IPC boundaries; these are M05 contracts after owner review.
- Choose MCP transport with current official spec/client support; distinguish MCP transport from browser dashboard SSE.
- Define GitLab REST vs optional CLI/MCP operation ownership, host/tier capability model, reviewer signal protocol and page/rate-limit behavior without assuming personal-lab parity.
- Define provider adapter contract/version strategy for Cursor/Codex; validate unsupported/unknown events, safe output, cancellation and session behavior.
- Define install/discovery and host-permission capability check; no remote API contract is frozen here.

## Questions assigned to M04.6 — Observability, Knowledge & AI Efficiency

- Select logging/tracing libraries only after redaction/retention requirements; evaluate Pino candidate, artifact policy, correlated event IDs and export.
- Define retention/deletion/consent for source references, comments, logs, prompts, artifacts, telemetry and project knowledge.
- Resolve provider usage semantics (cache inclusion, cumulative vs incremental counters, retries, cost) and confidence/coverage rules.
- Define learning evidence sufficiency, dedup/version/rollback lifecycle and operational safeguards without weakening M03 Q20.

## Questions assigned to M04.7 — Architecture Consolidation & ADR Review

- Resolve conflicts among M04.2–M04.6 evidence and update diagrams/ADRs as proposed/accepted according to owner decisions.
- Revisit runtime/package/process decisions if security, persistence or integration evidence contradicts M04.1 recommendations.
- No ADR may become accepted solely because its assigned investigation is complete; owner approval and review trace are required.

## Preserved M03 questions

Open business/policy questions remain in [domain OPEN_QUESTIONS](../domain/OPEN_QUESTIONS.md), including Q04, Q07 eligible categories, Q09–Q18 and Q21–Q24. M04.1 does not settle them or alter M03 decisions. Any genuine contradiction must be documented and escalated; this review found no reason to reopen the eight approved decisions.
