# M03 Domain Model

**Status:** Accepted domain model; M03 closed on 2026-11-27.
**Authority:** Approved requirements in `docs/product/PRD.md` and `PRODUCT_VISION.md`; feasibility observations constrain assumptions but do not change requirements.

This folder is the authoritative M03 domain model. It defines business language, context ownership, candidate aggregate boundaries, state transitions, policies, use cases, scenarios, traceability, and open questions. It does not define source-code types, database schemas, APIs, MCP contracts, deployment units, or infrastructure.

## Reading map

- [Discovery and modeling decisions](DOMAIN_DISCOVERY.md)
- [Ubiquitous Language](UBIQUITOUS_LANGUAGE.md)
- [Event Storming](EVENT_STORMING.md)
- [Bounded contexts](BOUNDED_CONTEXTS.md) and [context map](CONTEXT_MAP.md)
- [Aggregate boundaries](AGGREGATES.md) and [entities and value objects](DOMAIN_MODEL.md)
- [Commands](DOMAIN_COMMANDS.md), [events](DOMAIN_EVENTS.md), and [invariants](INVARIANTS.md)
- [State machines](STATE_MACHINES.md) and [business policies](BUSINESS_POLICIES.md)
- [Use cases](USE_CASES.md), [domain scenarios](DOMAIN_SCENARIOS.md), and [requirements traceability](REQUIREMENTS_TRACEABILITY.md)
- [Product-owner decisions](PRODUCT_OWNER_DECISIONS.md), [open questions](OPEN_QUESTIONS.md), [domain review](DOMAIN_REVIEW.md), [M03 acceptance](M03_ACCEPTANCE.md), and [M04 readiness](M04_READINESS.md)

## Decision status

The M03 domain baseline and listed product-owner decisions are accepted. Aggregate boundaries remain conceptual consistency guidance, not implementation schemas. Product requirements remain authoritative. Deferred external behavior is modeled as evidence with provenance and uncertainty; new contradictions must be recorded and escalated without silently changing approved behavior.
