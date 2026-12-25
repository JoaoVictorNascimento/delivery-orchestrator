# Roadmap

**Updated:** 2026-12-11. Status reflects product-owner milestone decisions and documentation evidence, not production implementation or release verification.

| Milestone | Deliverable | Status |
|---|---|---|
| M00 | Product vision, requirements, success metrics | Accepted baseline |
| M01 | Public repository foundation | Accepted baseline; local repo not inspected |
| M02 | UX, brand, 13 screens, integrated prototype and design documentation | Complete for product design and UX; implementation validation remains future work |
| M02.1 | Technical feasibility and data availability | Accepted with deferred risks; see [acceptance record](research/M02_1_ACCEPTANCE.md) |
| M03 | Domain model, glossary, invariants, state machine and events | Accepted; domain modeling closed |
| M04 | System design, C4, security, ADRs and verified integration choices | M04.1 and decisions D-01–D-09 accepted on 2026-12-11; M04.2–M04.7 not started and require separate scope authorization |
| M05 | Shared contracts, ownership, agent orchestration and worktrees | Planned |
| M06 | Parallel implementation of core, persistence, integrations, MCP, worker, dashboard and learning | Planned |
| M07 | Integration, independent QA, recovery, security and accessibility tests | Planned |
| M08 | Authorized real-world dogfooding and baseline measurement | Planned |
| M09 | Public demo, installation, documentation and release | Planned |

## M02 completion gate

See [acceptance record](design/M02_ACCEPTANCE.md). The product owner approved all 13 individual screens, Unified Prototype v0.1, the visual identity and vector Brand Kit. Product requirements and UX specifications are consolidated. This closes M02 for product design and UX; it does not claim production implementation, accessibility conformance, responsive validation or frontend test coverage. React/TypeScript implementation, actual shadcn/ui components using preset `b1Ha08Wri`, complete EN-US/PT-BR implementation, SVG-flag Language Select, accessibility and responsive validation, and production-level frontend testing are future implementation work under M06/M07. Preserve the accepted design decisions.

## Technical gate

[M02.1](research/M02_1_ACCEPTANCE.md) is accepted within the scope stated in its record. This does not validate production integration. Deferred risks remain assigned to M03–M07. No new GitLab operations are authorized by this roadmap update. M03 is accepted as recorded in [M03 acceptance](domain/M03_ACCEPTANCE.md). The product owner accepted the documentary M04.1 milestone on 2026-12-11. D-01–D-09 (ADR-001–008) are accepted, with a Claude adapter added to the provider set. This does not authorize implementation or start M04.2–M04.7; each later scope requires separate authorization.

## Delivery slices

Approved on 2026-12-11; see the [acceleration plan](ACCELERATION_PLAN.md). Slices replace the sequential M04.2–M07 path: each design question is answered in the slice that first needs it, and the safety gate before S4 is mandatory.

| Slice | Result | Status |
|---|---|---|
| S1 | Synthetic delivery from the CLI, with CI | Merged on 2026-12-11 |
| S2 | Kill and resume without duplicated effects | Merged on 2026-12-11 |
| S3 | Control center (three screens) | Merged on 2026-12-11 |
| S4 | Real local Git, after the safety gate | Merged on 2026-12-14 |
| S5 | GitLab laboratory | Merged on 2026-12-16; not yet run against a real GitLab |
| S6 | One real agent | Merged on 2026-12-16 |
| S6.5 | Integration: one configured command runs a real delivery over a real local repository, GitLab project and agent | Merged on 2026-12-23; not yet run against a real GitLab or the real Claude binary |
| S7 | Remaining P0, split into the rows below | Authorized; in progress |
| S7.0 | Shared contracts: sandbox login paths, execution record, finding fields, `agent.provider`, schema v2, screen DTOs and locale files | Implemented on its branch; awaiting owner review |
| S7a | History, usage and report | Not started |
| S7b | Findings and CI diagnosis | Not started |
| S7c | Client commands and projects | Not started |
| S7d | PT-BR | Not started |
| S7e | Screens | Not started |
| S7f | Learning | Not started |
| S7g | Codex provider | Not started |
| S7h | Cursor provider | Not started |
| S7i | Granular commits | Not started |

## Release progression and priorities

Foundation → Delivery Core → Feedback Loop → Control Center → Resilience → Intelligence → Integrations → Demo → Release Candidate → v1.0. P0: safety, durable delivery, bilingual control center and conditional usage capture; P1: analytics and advanced filters/notifications; P2: automated experiments, optional optimization integrations, budgets and anomaly recommendations. Safety gates apply before any real writes regardless of release label. No promise of release dates or concurrent agent capacity.
