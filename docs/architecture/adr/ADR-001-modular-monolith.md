# ADR-001: Modular Monolith as the Initial Architecture Style

- Status: **ACCEPTED** by the product owner on 2026-12-11
- Date: 2026-11-27
- Decision owners: Product owner; architecture owner

## Context

The accepted M03 model defines eight bounded contexts with distinct invariants. The product runs local-first for an initial individual developer, coordinates long-running and external work, and has no measured distributed scale or team deployment requirement. The repository remains design/research only.

## Decision drivers and constraints

AD-01 through AD-11; local offline control, cross-context workflow coordination, recovery, human governance, local install/resource simplicity, testable module boundaries, no cloud/paid backend, worktree development.

## Alternatives considered

- Layered monolith organized only by technical layer.
- Modular monolith with direct synchronous coordination.
- Modular monolith where selected notifications/durable activities use internal event coordination.
- Multi-process local core/worker; microservices; plugin/microkernel (see [style matrix](../ARCHITECTURE_OVERVIEW.md)).

## Decision

Recommend a **modular monolith** as the primary code/deployment style: one local application core with modules aligned to M03 ownership. Default to synchronous application capability calls for immediate guarded decisions. Use internal fact notifications selectively for read projections/notifications and later durable activities only where workflow semantics justify them. No broker, service mesh, Event Sourcing or independent deployable service is proposed in initial scope.

This is a code/deployment recommendation, not a claim that one OS process is safe or that all work must run in one process. Process topology is separately proposed by ADR-004.

## Consequences and trade-offs

### Positive consequences

- Local installation, startup, distribution and failure recovery have fewer moving parts than services.
- M03 context ownership can become explicit import/application boundaries without premature service APIs.
- Local transaction coordination is plausible without distributed consistency.
- Isolated module/use-case tests and later parallel work can proceed within a shared repository.

### Negative consequences

- Runtime failures share an application failure domain and module boundaries require enforcement.
- Independent module release/scale is unavailable; large core can become a monolith without fitness rules.
- A separate worker/process may later require IPC and durable lease design.

### Risks

Wrong-repository operations, process isolation, credential access, write ownership, persistence and external unknown outcomes remain open. This style does not mitigate them by itself.

## Validation evidence

M03 defines distinct module ownership. M02.1 supports local execution, checkpoint concepts, safe external-effect reconciliation (one simulated lost acknowledgement), and single-host Git ownership in synthetic/personal-lab scopes. No production code, load profile or process security boundary has been tested. The weighted comparison is a reasoned proposal, not benchmark or formal ATAM result.

## Follow-up and supersession

Validate module boundary tests in M05; threat/process feasibility in M04.2; persistence/consistency in M04.3; worker/recovery needs in M04.4; final reconciliation in M04.7. Revisit if measured team scale, independent release, app resource isolation or reliability requirements cannot be met in one modular core. Supersede this ADR rather than editing an accepted record.

## Related decisions

[ADR-002](ADR-002-dependency-direction.md), [ADR-003](ADR-003-module-and-package-organization.md), [ADR-004](ADR-004-local-process-topology.md), [ADR-008](ADR-008-communication-principles.md).
