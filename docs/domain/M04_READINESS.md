# M04 System Design Readiness

**Assessment:** M04.1 accepted; later architecture investigations await separate authorization.
**Status:** M03 is accepted. The product owner accepted M04.1 architecture drivers and architecture style discovery on 2026-12-11. M04.2–M04.7 remain not started and require their own scope authorization. ADR-001 to ADR-008 were accepted on 2026-12-11.

## Ready for design exploration

The domain proposal supplies stable language and candidate ownership boundaries for Project/Capability, Delivery, Repository, Agent Execution, Human Governance, Review/Quality, Knowledge and Observability. It identifies major consistency rules and failure states that M04 should carry into architecture, security, and integration evaluations.

## Decisions deliberately deferred

- Modular monolith versus other deployment shape. M04.1 recommends a modular monolith, accepted on 2026-12-11 as ADR-001; it is not an M03 decision.
- Persistence technology, tables/schemas, SQLite layout, event-sourcing, event bus, projections and retention implementation.
- REST, MCP, CLI, IPC, shared contracts or external API payloads.
- Git/GitLab adapter implementation, reviewer protocol, credential storage, auth/session model and capability polling.
- Process containment and prevention of unmanaged shell writes; the wrong-working-directory incident makes this a high-priority M04 security/threat-model topic.
- Lock implementation and process-tree ownership; advisory locks may not control external writers.
- Provider-specific token normalization, usage aggregation and cost.
- Full pipeline applicability policy for merged-results, merge trains, retries and cancellation.

## Required M04 entry work

1. Review domain proposal and product-owner decisions, especially open questions affecting safety/readiness.
2. Threat-model RepositoryExecutionContext and agent command execution; define controls stronger than prompt instructions and validate they cannot be bypassed by unmanaged shells.
3. Define security boundaries for credentials, local dashboard, project isolation, external text, artifacts/logs and retention.
4. Compare architecture options against local-first operation, concurrency, recovery, testability and no mandatory paid service; record consequential choices as ADRs.
5. Specify provider capability boundaries without assuming Cursor/Codex or GitLab parity; retain manual fallbacks.
6. Define persistence and transaction needs from aggregate invariants without turning aggregates into tables by default.
7. Create verification strategy for M05/M07: wrong-root mutation, child process lifetime, unknown remote outcomes, approval staleness, revision applicability, cross-project knowledge and telemetry honesty.
8. Resolve M04-assigned open questions, including eligible AcceptedException finding/risk categories, CI requiredness/configuration evidence, learning evidence sufficiency and activation review details, without weakening M03 mandatory gates.

M03 acceptance itself did not authorize system design. The product owner has now accepted the documentary M04.1 milestone. That acceptance does not authorize production implementation, dependency installation, real integration operations, or M04.2–M04.7. New decisions that shape system structure are recorded as proposed ADRs until approved by the product owner.

## Readiness limits

M02.1 supports domain modeling, not production integration. The personal GitLab.com laboratory does not establish corporate-host behavior, human approval rules, reviewer reliability or production access controls. Two controlled corrected unit-test revisions passed all five MR jobs, but the broader failure/recovery matrix remains partial. One lost comment acknowledgement was deliberately simulated, not caused by a network fault. Delivery Skills were found and read in Downloads; native installation and invocation were not demonstrated. Keep these limits visible in design decisions.

M04.1 is accepted as a completed documentary investigation. Later M04 investigations remain separately scoped and are not automatically started.
