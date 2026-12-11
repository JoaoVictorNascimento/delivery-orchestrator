# ADR-003: Logical Context Modules with Conditional pnpm Workspaces

- Status: **ACCEPTED** by the product owner on 2026-12-11
- Date: 2026-11-27
- Decision owners: Product owner; architecture owner

## Context

The accepted domain has eight bounded contexts. They are logical boundaries and do not automatically correspond to package, service or database boundaries. Future development may build a dashboard and local core in parallel; the repository currently has no package manifests or application code.

## Decision drivers and constraints

AD-04/09/10/11/13; minimum build/install burden; future worktree collaboration; explicit dependency edges; avoid versioned internal packages before stable consumers/contracts exist.

## Alternatives considered

- One technical package with no package manager workspace.
- pnpm workspace with one package per bounded context.
- pnpm workspace for independently buildable apps plus a few justified stable shared packages.
- pnpm + Turborepo task graph/cache.
- Nx project/task graph and boundary tooling.

## Decision

Recommend keeping M03 contexts as **logical modules inside the application core package**. When both dashboard and core become independently buildable, introduce **pnpm workspaces with `apps/dashboard` and `apps/orchestrator`**. Keep contracts in M05; create a separate package only when a stable, genuinely shared contract or independently buildable capability has a real consumer. Do not create one package per context or entity.

Start with ordinary package scripts; do not introduce Turborepo, Nx, remote task cache or package versioning tool at current scale. pnpm is a proposed repository manager if/when workspace adoption occurs; pin its exact version in implementation metadata.

## Consequences and trade-offs

### Positive consequences

- Code ownership can align to M03 without proliferating packages or deployment units.
- Workspace packages can later give the dashboard/core distinct build manifests while keeping local dependency links explicit.
- `workspace:` references can fail instead of silently resolving an unintended registry package.

### Negative consequences

- Logical module boundaries are weaker than package-level compile-time boundaries until static enforcement is added.
- Introducing workspace adds configuration/lockfile discipline; not useful until two apps exist.
- No task cache/affected-task graph is available initially.

### Risks

Shared package extraction may create an accidental Shared Kernel or circular dependencies. Remote build caching can expose code-derived artifacts; this proposal does not enable it.

## Validation evidence

Current repository is documentation-only and has no pnpm workspace. Official pnpm docs confirm workspace support; official Turborepo/Nx docs show more advanced task/project graphs. No clean-build benchmark or parallel package workflow was run. Evidence is documented in [Technology Evaluation](../TECHNOLOGY_EVALUATION.md).

## Follow-up and supersession

M05 defines ownership and shared contracts. Revisit workspace adoption when dashboard and core have separate build/test commands or independent contribution ownership. Revisit Turbo/Nx only after measured task/build cost or package count makes plain scripts limiting. Revisit package extraction if a stable contract has multiple independently built consumers.

## Related decisions

[ADR-001](ADR-001-modular-monolith.md), [ADR-002](ADR-002-dependency-direction.md), [ADR-008](ADR-008-communication-principles.md).
