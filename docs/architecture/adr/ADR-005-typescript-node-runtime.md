# ADR-005: TypeScript and Supported Node LTS Runtime Family

- Status: **ACCEPTED** by the product owner on 2026-12-11
- Date: 2026-11-27
- Decision owners: Product owner; architecture owner

## Context

Product/design documents propose TypeScript for Node core and React UI. Feasibility experiments use synthetic TypeScript workflows and observed Node v22.17.1 on macOS. The application needs HTTP, local file/Git/agent child process integration, and future cross-platform distribution.

## Decision drivers and constraints

AD-07/10/11/13; open-source contributor accessibility, one-language UI/core, mature CLI ecosystem, no paid runtime; do not confuse static types with runtime validation or process security.

## Alternatives considered

- TypeScript + Node.js for core and dashboard.
- JavaScript + Node.js for simpler build.
- Rust/Go core with TypeScript/React dashboard.
- Python core with TypeScript/React dashboard.

## Decision

Recommend **TypeScript for application code and Node.js from a supported LTS line** as the runtime family. Do not pin an exact Node major/version in M04.1. Select supported platform/Node lines and packaging requirements before first implementation/release. Keep React/Vite as approved design candidates, separate from the core runtime decision.

TypeScript static checking does not validate external runtime data; parse provider, HTTP, config and MCP inputs at adapter boundaries. Node child-process APIs are execution mechanisms, not a security sandbox.

## Consequences and trade-offs

### Positive consequences

- Shares language and tooling across planned dashboard/core.
- Existing feasibility scripts/provider adapters use TypeScript/Node; fits CLI/process integration.
- Contributor setup can use free/open tooling.

### Negative consequences

- Node/npm ecosystem dependency/supply-chain footprint must be reviewed.
- Native modules, process signaling, path semantics and packaging vary across OS.
- The current environment inventory is macOS-only; compatibility cannot be claimed.

### Risks

An implementation may accidentally rely on environment-specific Node, shell or CLI behavior. Runtime support windows change over time. Native CLI/provider prerequisites may not exist on every OS.

## Validation evidence

Environment Inventory reported Node v22.17.1, TypeScript experiments and selected provider CLIs on one macOS host. This is a historical observation, not an approved version. Official Node release schedule recommends supported LTS for production; future major schedule is subject to upstream change and must be rechecked at implementation.

## Follow-up and supersession

M05/M06 choose exact supported Node LTS, TypeScript compiler settings, package manager version, optional native packages and distribution matrix. M07 clean-install tests must cover each declared platform. Revisit if OS-level containment/packaging or provider support fails on a platform that product commits to.

## Related decisions

[ADR-004](ADR-004-local-process-topology.md), [ADR-006](ADR-006-fastify-http-adapter.md), [ADR-003](ADR-003-module-and-package-organization.md).
