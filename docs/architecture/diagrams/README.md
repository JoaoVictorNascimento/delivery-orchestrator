# Preliminary C4 Views

These diagrams are conceptual architecture views for M04.1, not implemented topology. They use C4 concepts: people, software systems, containers (independently executable applications/data stores), and components inside the core. A C4 container is not a Docker container. Dashed lines identify a future/provisional client or transport. None of the views selects IPC, ports, database, process-isolation mechanism, or API contract.

- [Level 1 — System Context](SYSTEM_CONTEXT.md)
- [Level 2 — Container Diagram](CONTAINER_DIAGRAM.md)
- [Level 3 — Preliminary Component Diagram](COMPONENT_DIAGRAM.md)

All views must be updated together when process topology, contracts, persistence or M04.7 ADR consolidation changes.
