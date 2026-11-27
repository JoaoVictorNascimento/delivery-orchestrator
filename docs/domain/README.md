# M03 Domain Model Proposal

**Status:** Proposed for product-owner review; M03 is in progress and not accepted.  
**Authority:** Approved requirements in `docs/product/PRD.md` and `PRODUCT_VISION.md`; feasibility observations constrain assumptions but do not change requirements.

This folder is the authoritative M03 domain proposal. It defines business language, context ownership, candidate aggregate boundaries, state transitions, policies, use cases, scenarios, traceability, and open questions. It does not define source-code types, database schemas, APIs, MCP contracts, deployment units, or infrastructure.

## Reading map

- [Discovery and modeling decisions](DOMAIN_DISCOVERY.md)
- [Ubiquitous Language](UBIQUITOUS_LANGUAGE.md)
- [Event Storming](EVENT_STORMING.md)
- [Bounded contexts](BOUNDED_CONTEXTS.md) and [context map](CONTEXT_MAP.md)
- [Aggregate boundaries](AGGREGATES.md) and [entities and value objects](DOMAIN_MODEL.md)
- [Commands](DOMAIN_COMMANDS.md), [events](DOMAIN_EVENTS.md), and [invariants](INVARIANTS.md)
- [State machines](STATE_MACHINES.md) and [business policies](BUSINESS_POLICIES.md)
- [Use cases](USE_CASES.md), [domain scenarios](DOMAIN_SCENARIOS.md), and [requirements traceability](REQUIREMENTS_TRACEABILITY.md)
- [Open questions](OPEN_QUESTIONS.md), [independent review](DOMAIN_REVIEW.md), [M03 acceptance proposal](M03_ACCEPTANCE.md), and [M04 readiness](M04_READINESS.md)

## Decision status

`Proposed` means a domain interpretation for M03 review. Product requirements remain authoritative. Deferred external behavior is modeled as evidence with provenance and uncertainty. The model must be revised if a proposed rule conflicts with an approved product requirement; the discrepancy belongs in `OPEN_QUESTIONS.md` for the product owner.
