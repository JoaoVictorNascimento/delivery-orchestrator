# ADR-006: Fastify as a Thin HTTP Adapter Candidate

- Status: **ACCEPTED** by the product owner on 2026-12-11
- Date: 2026-11-27
- Decision owners: Product owner; architecture owner

## Context

The dashboard needs a local API and real-time visibility; product/design considers REST + SSE. The core must remain independent of an HTTP framework. The initial repository contains no backend framework or package.

## Decision drivers and constraints

AD-09/11/13/15; local API lifecycle; thin boundary mapping; testing and startup simplicity; framework-independent domain/application; no remote public endpoint by default.

## Alternatives considered

- Fastify with plugin scopes and lifecycle hooks.
- NestJS with framework modules/DI and built-in application conventions.
- Hono using Web-standard request/response types and multiple runtimes.
- Minimal Node `http` implementation.

## Decision

Recommend **Fastify as the HTTP interface-adapter candidate**, provided the product owner accepts ADR-006. Route/plugin definitions remain thin and call application use cases. Fastify's plugin encapsulation may organize HTTP adapter code but does not define or enforce M03 domain module boundaries. Keep framework-specific request/reply/logger/validation types out of application and domain modules.

Do not finalize API paths, REST contracts, SSE replay, authentication, local binding or origin protections here; these belong M04.2/M04.5/M05.

## Consequences and trade-offs

### Positive consequences

- TypeScript-friendly Node framework with lifecycle and plugin behavior documented by upstream maintainers.
- Less HTTP lifecycle/custom routing code than minimal Node HTTP.
- Less dependency-injection/decorator convention than Nest for the current single-user local scope.

### Negative consequences

- Adds dependencies and framework upgrade surface; plugin registration order/scope can surprise.
- Hono offers Web Standards portability; Nest provides richer integrated module/DI; both remain viable alternatives.
- A framework does not provide security, durable events, background jobs or authorization semantics.

### Risks

Fastify plugin boundaries may be incorrectly conflated with business ownership. Local API may be exposed to other local processes/browser origins if bind/auth policy is not designed.

## Validation evidence

Official Fastify documentation describes `register` encapsulation, scopes and lifecycle readiness/close hooks ([Plugins](https://fastify.dev/docs/latest/Reference/Plugins/)). Nest official docs describe module encapsulation/exports; Hono official docs describe Web Standard request/response and Node adapter. No framework was installed or prototyped in M04.1, and no benchmark claim is made.

## Follow-up and supersession

M04.5 defines endpoint/stream/client contracts; M04.2 defines local endpoint threat model; M06 verifies startup, shutdown, SSE reconnection and test ergonomics before dependency acceptance. Revisit if framework lifecycle, plugin isolation, bundle/platform needs or dependency audit contradict recommendation.

## Related decisions

[ADR-001](ADR-001-modular-monolith.md), [ADR-002](ADR-002-dependency-direction.md), [ADR-005](ADR-005-typescript-node-runtime.md), [ADR-008](ADR-008-communication-principles.md).
