# ADR-002: Domain-First Ports-and-Adapters Dependency Direction

- Status: **ACCEPTED** by the product owner on 2026-12-11
- Date: 2026-11-27
- Decision owners: Product owner; architecture owner

## Context

M03 invariants depend on repository, agent, GitLab, storage and human evidence semantics, but should not become tied to Fastify, React, SDK, database or OS types. The product must support local offline policy tests and preserve per-context ownership.

## Decision drivers and constraints

AD-01/03/07/08/11/12; provider and framework changes must not alter domain policy; no ceremony without consistency need; adapter input is untrusted; testability and incremental changes.

## Alternatives considered

- Conventional technical layers with direct framework/data dependencies in inner code.
- Clean Architecture concentric folders enforced uniformly.
- Hexagonal/Ports-and-Adapters dependency direction, implemented pragmatically.
- Pure vertical-slice/feature-oriented organization without explicit context ownership.

## Decision

Recommend **pragmatic Ports-and-Adapters dependency direction** inside M03 logical modules. Domain rules depend only on stable business concepts. Application use cases coordinate owners and expose outcomes. Interface/infrastructure adapters map provider/UI/storage/OS representations to inward-facing ports and application capabilities. Composition root wires implementations. Feature-oriented slices are welcome inside a module when they align with a real capability, but do not replace module ownership.

Do not impose identical folders, domain service per operation, repository per entity, generic Result framework or global service locator. Use runtime validation for external inputs at the boundary; do not import validation-library schema types into core domain.

## Consequences and trade-offs

### Positive consequences

- Domain tests can run without GitLab/CLI/UI/database.
- Framework and provider changes are localized at adapters.
- External payloads do not leak into accepted business state.

### Negative consequences

- Explicit mapping and application ports add some code.
- Dependency direction must be enforced through review or static checks; folders alone do not guarantee it.

### Risks

Overabstracting simple functions into ports can make the code harder to follow. Conversely, bypassing boundaries to call foreign storage creates coupling and unsafe cross-context mutations.

## Validation evidence

M03 context map states ownership and Anti-Corruption Layer boundaries; the repository currently has no production source tree, so no import graph was validated. Fitness functions FF-01–04 are future checks.

## Follow-up and supersession

Define application boundary/contract patterns in M05; add static checks once source structure exists. Revisit if cross-context transaction requirements or provider semantics cannot be expressed through this direction without excessive mapping. M04.7 consolidates with process/persistence decisions.

## Related decisions

[ADR-001](ADR-001-modular-monolith.md), [ADR-003](ADR-003-module-and-package-organization.md), [ADR-006](ADR-006-fastify-http-adapter.md).
