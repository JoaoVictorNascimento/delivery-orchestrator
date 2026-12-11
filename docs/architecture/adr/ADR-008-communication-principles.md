# ADR-008: Synchronous Use Cases by Default, Selective Fact Notifications

- Status: **ACCEPTED** by the product owner on 2026-12-11 — persistence semantics deferred
- Date: 2026-11-27
- Decision owners: Product owner; architecture owner

## Context

M03 distinguishes commands, immutable domain events, external observations and read models. The application must coordinate module policies, long-running workflows, external side effects and a reconnectable dashboard. There is no broker, persistent event store or worker implementation in the repository.

## Decision drivers and constraints

AD-02/03/06/09/11; immediate guard outcomes need explicit call/return; durable waits survive process restart; external operations can have unknown outcomes; no mandatory cloud/broker; dashboard events are not workflow authority.

## Alternatives considered

- Synchronous calls for all interaction.
- Asynchronous event dispatch for all cross-module interaction.
- Synchronous application calls plus selective in-process owner fact notifications/read-model updates.
- Durable queue/broker and eventual consistency for module interactions.
- Event Sourcing as primary persistence model.

## Decision

Recommend **synchronous owner application calls by default** where a caller needs an immediate authorization/evidence result. After an owner records a business fact, it may publish a selective internal notification for projections/observability. Durable delayed/retried workflow actions are modeled as owned activities under the workflow/recovery design, not ephemeral in-memory callbacks. External effects remain explicit operations with reconciliation. UI event streams refresh/read state and do not authorize actions.

Do not add a broker, assume exactly-once delivery, use internal domain events as an external contract, or equate event coordination with Event Sourcing. Persistence/outbox/replay semantics are deferred to M04.3 and M04.4; wire protocols to M04.5/M05.

## Consequences and trade-offs

### Positive consequences

- Calls make required gate outcomes explicit and keep context ownership visible.
- Selective notifications decouple read projections without making every action asynchronous.
- External side effects are not mistaken for atomic local events; unknown remains a first-class state.

### Negative consequences

- Synchronous paths couple request latency/availability to called local module; timeouts/recovery still need design.
- Notifications may be lost unless later persistence/outbox strategy addresses them; projection needs rebuild/refresh path.
- Eventual UI state means dashboard freshness must be visible and revalidated before decisions.

### Risks

One large synchronous call chain could recreate a distributed monolith in code; too much async dispatch could hide ordering and duplicate effects. Durable outbox/event log may be required but is not chosen here.

## Validation evidence

M02.1 local experiment exercised REST/SSE replay and a minimal MCP host, not production contracts. M03 events are conceptual facts and explicitly do not imply Event Sourcing. The provider lost-comment acknowledgement was reconciled from an external resource lookup, not by exactly-once messaging.

## Follow-up and supersession

M04.3 defines transaction/write boundaries, notification persistence and projection rebuild. M04.4 defines durable scheduling/activity semantics and operation reconciliation. M04.5 selects dashboard/API/MCP transport. M07 validates restart, duplicate/out-of-order observation and event-gap recovery. Revisit if measured scale/availability needs justify a broker or more asynchronous module coordination.

## Related decisions

[ADR-001](ADR-001-modular-monolith.md), [ADR-002](ADR-002-dependency-direction.md), [ADR-003](ADR-003-module-and-package-organization.md), [ADR-004](ADR-004-local-process-topology.md).
