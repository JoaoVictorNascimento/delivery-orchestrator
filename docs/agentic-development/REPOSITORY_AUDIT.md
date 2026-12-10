# Repository Audit — H00

**Snapshot date:** 2026-11-29
**Scope:** Repository contents and recorded evidence; no product implementation, credential inspection, remote operation, or test execution in this audit.

**Subsequent owner decision:** H00 Foundation implementation was approved after this snapshot. The owner confirmed the eight M03 bounded contexts and superseded the earlier seven-module wording. Historical audit observations below describe the pre-implementation state.

## Executive summary

This checkout is a documentation, design, prototype, and feasibility-research repository. It does not contain a production application package, dependency manifest, conventional application test tree, or project-level Cursor/Codex configuration. It does contain substantial synthetic/local Python feasibility experiments and documentary validation from M02/M03. Consequently, there are no present product build, lint, typecheck, or application-test commands to give an autonomous implementation agent.

The strongest starting assets for a Harness are the root `AGENTS.md`, accepted product/roadmap/M03 decisions, extensive M04.1 architecture proposals, M02.1 POC reports, a local Python experiment runner, and a preliminary experimental review-result JSON Schema. These provide context and examples but are not a working agent lifecycle, enforcement layer, or production test harness.

The repository has existing user changes at this snapshot. In particular, `docs/ROADMAP.md`, `docs/domain/M04_READINESS.md`, and `docs/domain/README.md` are modified, while `docs/architecture/` is untracked. They were preserved. The H00 proposal is additive and does not edit the roadmap or architecture proposal set.

## 1. Stack and tools

| Area | Observed repository state | Qualification |
|---|---|---|
| Product implementation | None found; no `src/`, app package, root `package.json`, lockfile, or project build config | Technology candidates in M04.1 are not adopted dependencies. |
| Design prototype | Static HTML, CSS, and JavaScript under `examples/design/unified-prototype/` | Design evidence, not production app architecture. |
| Feasibility experiments | Python scripts under `experiments/technical-feasibility/`, including isolated Git, workflow, recovery, provider, and local-service probes | POC evidence only; not reusable product modules by default. |
| Local tools previously inventoried | macOS arm64, Node 22.17.1, Python 3.13.5, Git 2.51.0, pnpm 11.12.0, Cursor Agent CLI and Codex CLI, recorded 2026-11-26 | Historical observed environment; versions and installed tools are not guaranteed in every worktree or contributor environment. See `docs/research/ENVIRONMENT_INVENTORY.md`. |
| Product stack direction | TypeScript/Node, pnpm, React/Vite/shadcn, Fastify, SQLite, Git/GitLab adapters, Cursor/Codex, MCP, Vitest/Playwright appear as candidates | M04.1 records most as proposed or deferred. The Harness must not turn them into dependencies. |

## 2. Architecture and module boundaries

The product direction is a local-first modular monolith. M03 is marked accepted and its boundaries are logical business contexts, not separate services, packages, databases, or deployment units. M04.1 proposes explicit application boundaries, inward dependencies, no cycles, adapter isolation, and Delivery Orchestration as coordinator rather than owner of other contexts' data. Those M04.1 architecture choices and all eight ADRs are marked **PROPOSED**, not accepted.

The context map and `docs/domain/BOUNDED_CONTEXTS.md` enumerate eight M03 contexts: Project & Capability Management, Delivery Orchestration, Repository Management, Agent Execution, Human Governance, Review & Quality, Project Knowledge, and Observability & Efficiency. The proposed M04.1 module catalog also explicitly says eight. The H00 request's “seven modules” constraint therefore conflicts with current documentary counts. This audit preserves the eight listed ownership boundaries and leaves the intended count for owner clarification; no module merge/split is proposed.

Existing automated rules: none found for import boundaries, cycles, ownership, or module API use. `docs/architecture/ARCHITECTURE_FITNESS_FUNCTIONS.md` proposes future checks FF-01 onward and explicitly says none is implemented or passed.

## 3. Documentation, decisions, and milestone state

| Source | Repository status and use in H00 |
|---|---|
| `docs/product/PRODUCT_VISION.md` and `docs/product/PRD.md` | Approved product/design baseline; preserve behavior, principles, and scope. |
| `docs/ROADMAP.md` | M00–M03 accepted/completed within stated documentary gates; M04.1 authorized/in progress in the recorded snapshot; M04.2–M04.7 not started; M05–M09 planned. This workstream must not silently rewrite these statuses. |
| `docs/domain/M03_ACCEPTANCE.md`, decisions, invariants, state machines, contexts and traceability | M03 accepted as domain modeling. Acceptance does not mean production behavior is implemented or tested. H00 cannot alter these decisions. |
| `docs/architecture/` | Present as untracked user changes at audit time. M04.1 proposal and ADRs remain proposals per their content; preserve files and review their status with the owner. |
| `docs/research/` and POC reports | Feasibility evidence with explicit synthetic, personal-lab, provider, and coverage boundaries. Not production guarantees. |
| `docs/design/` and prototype | Accepted design direction and 13-screen prototype; production implementation, accessibility conformance, and responsive validation remain future. |
| `AGENTS.md` and `docs/README.md` | Root agent constraints and documentation index. No lower-level AGENTS files were found at audit depth. |

The product roadmap describes M00–M09. H00 should be an explicitly separate, cross-cutting engineering workstream with a review gate, not a new product capability, an M03 scope change, or a disguised change to M05/M06 deliverables.

## 4. Existing tests, evidence, and commands

No product test strategy is implemented because there is no production application. Documentary validation includes the M03 acceptance record's 45 scenario walkthroughs; it explicitly reports that no code tests were run for that acceptance. M02.1 contains isolated POCs and prior recorded results.

Commands documented for existing local/synthetic feasibility checks:

```sh
python3 experiments/technical-feasibility/git/poc10_granular_git.py
python3 experiments/technical-feasibility/git/poc11_snapshot_approval.py
python3 experiments/technical-feasibility/knowledge/poc12_knowledge_isolation.py
python3 experiments/technical-feasibility/finding/validate_fixture.py
python3 experiments/technical-feasibility/round2/run_local_suite.py
```

The last command imports 14 local experiment modules. Provider probes are separately documented and may call authenticated Cursor/Codex accounts or consume quota; they are not safe default bootstrap gates. Round 3 also has local experiments. No root commands for `build`, `lint`, `typecheck`, or application `test` exist. No commands above were executed during this audit; the current environment's outcomes are therefore not claimed.

The next harness should distinguish static documentation/contract checks, deterministic synthetic tests, local integration tests, and explicitly opt-in provider/live-host probes. Required default gates must be offline, use synthetic data, and not read or write a real remote.

## 5. Automatically verifiable architecture rules

**Existing enforcement:** none identified. Future candidates grounded in `MODULE_ARCHITECTURE.md`, `CONTEXT_MAP.md`, and fitness functions:

1. No imports from infrastructure, provider SDKs, UI or persistence into domain code.
2. No direct cross-module storage access; use documented public application boundaries.
3. No forbidden dependency cycles.
4. No external provider DTOs in domain-owned types.
5. No sensitive fixtures, credentials, corporate source or real runtime data in committed demo/test artifacts.
6. H00 files/scripts do not edit product requirements, M03 decisions, product milestone status, or the M04.1 proposal status as a side effect.

Initially these should be minimal, transparent checks that do not require a production package graph to exist. Defer import-graph checks until real source modules and an authoritative module mapping exist. The seven/eight count discrepancy must be resolved before encoding a count-specific rule.

## 6. Module dependencies

M03's context map records Delivery Orchestration coordinating Repository Management, Agent Execution, Human Governance, Review & Quality, and Project Knowledge; Project & Capability Management supplies identity/capability observations; Observability & Efficiency consumes safe facts without workflow authority. This is a logical ownership map, not an implemented import graph. M04.1 proposals refine adapter direction but remain proposed. Harness tasks should be scoped by paths and contracts, not infer real runtime dependencies from diagrams alone.

## 7. Parallel worktree readiness

Git worktrees can be created for independent documentation work, but there is no repository-level worktree bootstrap or isolation contract. Known concerns for future implementation work:

- All worktrees share the Git common directory and object store; Git lock/index operations and shared refs can contend.
- Current tasks can edit shared documents (PRD, roadmap, context map, ADR index) and overlapping configuration/lock files once software is introduced.
- No package manifest/lockfile exists; future setup may contend on a shared package store or assume root-relative paths.
- No policy assigns worktree ownership, stable task branch naming, port ranges, cleanup, or integration order.
- Existing feasibility scripts use temporary synthetic state by documentation, but no uniform per-worktree DB/data/port namespace exists for an eventual app.
- Provider sessions and credentials are machine/user scoped and must not be assumed isolated just because checkout paths differ.

Use independent file ownership, task-specific branches/directories, temporary data roots, and reserved ports. Serialize edits to shared contracts/configuration and any final integration validation. Vibe Kanban may track assignments; Git and checked-in scripts remain the source of execution state and reproducibility.

## 8. Cursor and Codex configuration

No repository `.cursor/`, `.codex/`, `.cursorrules`, or tool-specific project configuration was found. Root `AGENTS.md` is the only repository agent instruction index. Research records CLI experiments and skill probes, but no checked-in shared role skills or tool-specific adapters are present. Avoid adding duplicate full policy files: one shared source plus small tool-specific discovery/entry files only where the tools require them.

## 9. Environment, persistence, and data isolation

There is no product runtime, database, app bootstrap, or runtime environment contract in the code tree. Architecture documents deliberately defer database choice, schema, migrations, artifact retention, credential store, process isolation, IPC and supported OS matrix. SQLite, Node, and related technologies remain candidates, not requirements of the Harness.

The POC guidance uses Python 3 and Git, creates temporary synthetic repositories/state, and separates provider probes. Historical machine inventory lists installed CLIs and auth observations but states identifiers/credentials are withheld and no remote operations were performed. Harness operations should not inspect secrets or export user-level auth into artifacts. Worktree checks need distinct synthetic data directories and ports if/when a persistent app exists; no database-per-worktree policy can be implemented before a product store exists.

## 10. Audit limits and blockers

- Audit is based on checked-in files and current Git status; it is not a runtime or security assessment.
- No credentials were opened, no corporate material was accessed, no remote was queried, and no test or provider command was run.
- Seven modules versus eight documented M03 contexts needs owner clarification before enforcing module count or assigning context-specific tasks.
- Product build/test commands and runtime/worktree isolation cannot be asserted until M05/M06 creates an application and the relevant architecture decisions are reviewed.
