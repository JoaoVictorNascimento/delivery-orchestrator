# Agent Instructions

## Context index

Read the [Product Vision](docs/product/PRODUCT_VISION.md), [PRD](docs/product/PRD.md), and [Roadmap](docs/ROADMAP.md) before changing the project. M03 domain modeling is accepted: use its [acceptance](docs/domain/M03_ACCEPTANCE.md), [eight bounded contexts](docs/domain/BOUNDED_CONTEXTS.md), and [decisions](docs/domain/PRODUCT_OWNER_DECISIONS.md) for domain work. M04.1 is accepted, including its [ADRs](docs/architecture/adr/README.md). Work now follows the delivery slices in the [acceleration plan](docs/ACCELERATION_PLAN.md); the [Roadmap](docs/ROADMAP.md) is the only place for status.

## Process by risk

One authorization per slice covers code, declared dependencies, tests and commits on a branch. Push, merge, real remote operations and credentials need separate approval. Merging the PR is the acceptance; do not write new acceptance or readiness documents. Low risk (docs, UI, pure domain): CI green and owner review. Medium (persistence, API, adapters against fakes): tests and one review pass. High (real writes, credentials, process execution, approval binding): threat-model note, adversarial tests, independent review and owner approval.

For engineering workflow, see the [H00 index](docs/agentic-development/README.md), [Definition of Done](docs/agentic-development/DEFINITION_OF_DONE.md), [worktree rules](docs/agentic-development/WORKTREES.md), and [recovery rules](docs/agentic-development/RECOVERY.md). Use a [Task Brief](docs/agentic-development/templates/TASK_BRIEF.md) to assign owned paths and shared contracts before parallel edits. The integration owner coordinates shared interface changes; other agents do not edit outside assigned ownership. Use `scripts/harness/doctor.sh`, `scripts/harness/check.py`, and `scripts/harness/scope.py` for available local checks. H00 is independent of Vibe Kanban; use its multi-agent flow only for high-risk or independent parallel work. Product work is authorized per slice.

For an approved Codex multi-agent task, invoke `$h00-orchestrator`. Project role profiles live in `.codex/agents/` and use the canonical skills in `.agents/skills/`. The coordinator must verify a separate worktree for each write task and limit parallel Builders to two; subagent creation alone does not isolate files.

Treat requirements as proposed baseline; do not silently change product behavior. Record significant architectural choices using ADRs.

Use English in public artifacts. Never access or copy corporate project material into this repository. Use synthetic data in tests and demos. Preserve existing user changes. Do not create real MRs, push, merge, or modify external repositories during tests. Do not expose credentials or disable quality gates. Report actual test results and blockers. Do not mark work complete solely because files exist.

During parallel development respect assigned ownership and shared contracts. Coordinate interface changes through the integration owner. Prefer simple, testable modules and document trade-offs.
