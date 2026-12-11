# M04.1 Architecture Discovery

**Status:** M04.1 documentary milestone accepted; D-01 to D-09 and ADR-001 to ADR-008 accepted on 2026-12-11.
**Scope:** M04.1 — Architecture Drivers & Architecture Style.  
**Authorized:** Documentary architecture exploration only, 2026-11-27.  
**Out of scope:** Production implementation and M04.2–M04.7 execution.

M03 is accepted. Its domain model and product-owner decisions are input constraints, not suggestions to be reopened. This folder records architecture hypotheses and ADRs; no ADR is accepted merely by appearing here.

## Reading map

- [Architecture overview](ARCHITECTURE_OVERVIEW.md): drivers, constraints, styles, trade-offs, and technology-selection strategy.
- [Quality-attribute scenarios](QUALITY_ATTRIBUTE_SCENARIOS.md): prioritized measurable outcomes, with targets labeled as proposals.
- [Module architecture](MODULE_ARCHITECTURE.md): M03 context mapping, proposed responsibilities, boundaries, and allowed dependencies.
- [Process topology](PROCESS_TOPOLOGY.md): local runtime alternatives, operating model, and later investigation dependencies.
- [Technology evaluation](TECHNOLOGY_EVALUATION.md): runtime, backend, frontend, packages, testing and integration candidates with official references.
- [Data ownership](DATA_OWNERSHIP.md): logical source of truth, sensitivity, lifetime, and consistency assumptions.
- [C4 diagrams](diagrams/README.md): preliminary system context, container, and component views.
- [Architecture risks](ARCHITECTURE_RISKS.md): evidence, impact, proposed response, owner, and validation requirement.
- [Architecture fitness functions](ARCHITECTURE_FITNESS_FUNCTIONS.md): future checks and enforcement types; none implemented in M04.1.
- [Open questions](M04_1_OPEN_QUESTIONS.md) and [product-owner decision catalog](M04_1_DECISION_CATALOG.md): M04.1 approval and future-investigation handoffs.
- [Independent architecture review](ARCHITECTURE_REVIEW.md): findings, dispositions and review limits.
- [M04.1 acceptance record](M04_1_ACCEPTANCE.md) and [M04.2 readiness](M04_2_READINESS.md).
- [ADRs](adr/README.md): consequential recommendations with dependencies and revisit conditions.

## Evidence boundary

M02.1 experiments provide bounded evidence from local synthetic tests, specific installed Cursor/Codex CLI versions, and one private personal GitLab.com lab. They do not establish production security, corporate GitLab behavior, general provider portability, service-level reliability, or cross-platform packaging. Official documentation references are current reading material, not proof of integration in this product. No dependencies were installed and no production code or remote integration was exercised for M04.1.
