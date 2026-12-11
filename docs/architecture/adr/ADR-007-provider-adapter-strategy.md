# ADR-007: Explicit Capability-Aware Provider Adapters, Not a Plugin Marketplace

- Status: **ACCEPTED** by the product owner on 2026-12-11
- Date: 2026-11-27
- Decision owners: Product owner; architecture owner

## Context

The first release targets Cursor, Codex, Claude Code and GitLab, with external reviewer/CI behavior varying by host, version and permission. M02.1 demonstrated selected CLI/API cases but also capability gaps, independent credentials, missing fields and version-sensitive behavior. No general plugin ecosystem is an approved product requirement.

## Decision drivers and constraints

AD-03/07/08/12/14/17; preserve provider-neutral business semantics where current variability exists; capability scope by host/project/operation/version; fail closed on unknown mandatory evidence; no external payload as authority.

## Alternatives considered

- Hard-wire each supported CLI/host into workflow logic.
- Small explicit anti-corruption adapters with capability snapshots and versioned mappings.
- Dynamic runtime plugin marketplace with third-party modules.
- Choose one provider only, with manual workflows for others.

## Decision

Recommend **small explicit provider adapters only at demonstrated variability boundaries** (Cursor/Codex/Claude Code execution, Git/GitLab transport/evidence, CI/reviewer result mapping). Each adapter reports support/verification/permission/version/freshness distinctly; core consumes provider-independent safe outcomes and evidence references. CLI, REST, MCP and SSH/Git remain separate capabilities even when they authenticate as the same person.

Do not design runtime-loaded plugins, arbitrary provider code, marketplace, generalized adapter SDK or a universal webhook bus in M04.1. Add a new provider when a real feature, safe capability proof, maintenance owner and test evidence exist. GitHub remains future optional hosting.

**Owner amendment (2026-12-11):** a Claude adapter (Claude Code) is part of the adapter set. M02.1 did not exercise Claude Code. [POC-30](../../research/poc-results/POC-30-claude-code-execution.md) later verified non-interactive execution, structured output, resume and skill invocation on one version; isolation and credential containment remain unverified. The adapter must bind each session to its repository root.

## Consequences and trade-offs

### Positive consequences

- Isolates provider versions and external schema changes from domain rules.
- Manual fallback is possible when a capability is unavailable or unverified.
- Avoids speculative plugin trust, discovery, version-compatibility and code-execution surface.

### Negative consequences

- Per-provider adapter maintenance and capability tests are required.
- “Provider-neutral” vocabulary can become an overly generic lowest-common denominator if designed without observed variation.

### Risks

Host/tier-specific approvals/discussion behavior and CLI changes may invalidate assumptions. Full support across providers may lag; missing fields must stay unknown, not be guessed.

## Validation evidence

M02.1 local probes exercised selected Cursor/Codex CLI versions and provider event/usage differences. Round 3 exercised selected personal GitLab.com project/MR APIs, pipelines, discussions and one discarded-ack note reconciliation. It did not exercise corporate host, general reviewer, App Server/SDK, every permission tier or other host. Official GitLab MR API documents asynchronous mergeability and deprecated fields; official Cursor/Codex/MCP docs are linked in [Technology Evaluation](../TECHNOLOGY_EVALUATION.md).

## Follow-up and supersession

M04.5 defines provider ports, transport and field-level capability behavior; M05 specifies contracts/adapters; M07 tests host/version matrices and fail-closed outcomes. Revisit if a provider ecosystem/third-party extension requirement becomes approved and trusted-code lifecycle/security can be designed.

## Related decisions

[ADR-002](ADR-002-dependency-direction.md), [ADR-004](ADR-004-local-process-topology.md), [ADR-008](ADR-008-communication-principles.md).
