# Agent Instructions

## Context index

Read the [Product Vision](docs/product/PRODUCT_VISION.md), [PRD](docs/product/PRD.md), and [Roadmap](docs/ROADMAP.md) before changing the project. M03 domain modeling is accepted: use its [acceptance](docs/domain/M03_ACCEPTANCE.md), [eight bounded contexts](docs/domain/BOUNDED_CONTEXTS.md), and [decisions](docs/domain/PRODUCT_OWNER_DECISIONS.md) for domain work. M04.1 is accepted, including its [ADRs](docs/architecture/adr/README.md); see its [overview](docs/architecture/ARCHITECTURE_OVERVIEW.md). M04.2–M04.7 are not authorized. M05–M09 are planned, and no production application is implemented.

For engineering workflow, see the [H00 index](docs/agentic-development/README.md), [Definition of Done](docs/agentic-development/DEFINITION_OF_DONE.md), [worktree rules](docs/agentic-development/WORKTREES.md), and [recovery rules](docs/agentic-development/RECOVERY.md). Use a [Task Brief](docs/agentic-development/templates/TASK_BRIEF.md) to assign owned paths and shared contracts before parallel edits. The integration owner coordinates shared interface changes; other agents do not edit outside assigned ownership. Use `scripts/harness/doctor.sh`, `scripts/harness/check.py`, and `scripts/harness/scope.py` for available local checks. H00 is independent of Vibe Kanban and does not authorize product feature work.

For an approved Codex multi-agent task, invoke `$h00-orchestrator`. Project role profiles live in `.codex/agents/` and use the canonical skills in `.agents/skills/`. The coordinator must verify a separate worktree for each write task and limit parallel Builders to two; subagent creation alone does not isolate files.

Treat requirements as proposed baseline; do not silently change product behavior. Record significant architectural choices using ADRs.

Use English in public artifacts. Never access or copy corporate project material into this repository. Use synthetic data in tests and demos. Preserve existing user changes. Do not create real MRs, push, merge, or modify external repositories during tests. Do not expose credentials or disable quality gates. Report actual test results and blockers. Do not mark work complete solely because files exist.

During parallel development respect assigned ownership and shared contracts. Coordinate interface changes through the integration owner. Prefer simple, testable modules and document trade-offs.
