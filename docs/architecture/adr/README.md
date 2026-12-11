# M04.1 Architecture Decision Records

ADR-001 to ADR-008 were **ACCEPTED** by the product owner on 2026-12-11, with the conditions listed. Dispositions and open conditions are tracked in [M04.1 Decision Catalog](../M04_1_DECISION_CATALOG.md) and [open questions](../M04_1_OPEN_QUESTIONS.md).

## Records

| ADR | Title | Status | Requires |
|---|---|---|---|
| [ADR-001](ADR-001-modular-monolith.md) | Modular Monolith as the Initial Architecture Style | ACCEPTED | M04.2/3/4 may revise safety/runtime constraints |
| [ADR-002](ADR-002-dependency-direction.md) | Domain-First Ports-and-Adapters Dependency Direction | ACCEPTED | M05 defines contracts |
| [ADR-003](ADR-003-module-and-package-organization.md) | Logical Context Modules with Conditional pnpm Workspaces | ACCEPTED | workspace starts when multiple apps exist |
| [ADR-004](ADR-004-local-process-topology.md) | One Local Coordinator with Supervised Tool Children | ACCEPTED | Conditional: M04.2 and M04.4 feasibility/security review before writes or provider execution |
| [ADR-005](ADR-005-typescript-node-runtime.md) | TypeScript and Supported Node LTS Runtime Family | ACCEPTED | exact runtime/platform matrix remains future |
| [ADR-006](ADR-006-fastify-http-adapter.md) | Fastify as a Thin HTTP Adapter Candidate | ACCEPTED | API/IPC not selected |
| [ADR-007](ADR-007-provider-adapter-strategy.md) | Explicit Capability-Aware Provider Adapters, Not a Plugin Marketplace | ACCEPTED | M04.5/M05 contracts |
| [ADR-008](ADR-008-communication-principles.md) | Synchronous Use Cases by Default, Selective Fact Notifications | ACCEPTED | durable transaction/event semantics M04.3/4 |
| [ADR-009](ADR-009-sqlite-delivery-store.md) | Delivery Records in SQLite with Reconciling Steps | ACCEPTED | accepted by merging S2 |
| [ADR-010](ADR-010-local-http-exposure.md) | Loopback HTTP with a Bearer Token and Snapshot Events | PROPOSED | accepted by merging S3; revisit before agent processes run (S6) |
| [ADR-011](ADR-011-git-cli-adapter.md) | Git CLI with Tree Identity and Plumbing Commits | PROPOSED | accepted by merging S4 |

## ADR dependency map

```mermaid
flowchart TD
  A1[ADR-001 modular monolith] --> A2[ADR-002 dependency direction]
  A1 --> A3[ADR-003 modules / workspace]
  A1 --> A4[ADR-004 process topology]
  A5[ADR-005 TypeScript / Node] --> A6[ADR-006 Fastify adapter]
  A1 --> A7[ADR-007 provider adapters]
  A2 --> A8[ADR-008 communication]
  A3 --> A8
  A4 --> A8
  A4 --> H2[M04.2 security / process isolation]
  A4 --> H4[M04.4 workflow recovery]
  A8 --> H3[M04.3 persistence / transactions]
  A7 --> H5[M04.5 integrations / communication]
  A6 --> H5
  A3 --> H5
  H2 --> H7[M04.7 consolidation / ADR review]
  H3 --> H7
  H4 --> H7
  H5 --> H7
```

ADR-001/002 are foundational; accepted decisions can still be superseded by evidence. ADR-004 and ADR-008 are conditional: security, process, durable workflow and transaction findings may supersede them. Database, IPC, MCP schema, secret store, worker and workflow engine decisions are intentionally not ADRs in M04.1 because they belong to later investigations.
