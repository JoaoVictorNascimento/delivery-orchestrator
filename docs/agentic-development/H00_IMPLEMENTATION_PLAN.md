# H00 Implementation Plan — Agentic Development Harness

**Status:** H00 Foundation approved by the owner and implemented incrementally; operational smoke test remains pending specific authorization for provider/network/quota use.
**Boundary:** Cross-cutting engineering workflow only. No product functionality, PRD/roadmap change, M03 scope change, auto-merge, product dependency on Vibe Kanban, or change to accepted decisions.

## Work items

### H00-01 — Resolve scope and module ownership baseline (complete)

- **Objective:** Confirm what the “seven modules” constraint refers to against the eight contexts enumerated in M03/M04.1; confirm this is an engineering-only workstream outside M00–M09.
- **Context:** Repository Audit; accepted M03 context map/acceptance; this request; current roadmap.
- **Dependencies:** None. Owner confirmed the eight M03 bounded contexts and superseded the earlier seven-module wording.
- **Potential files:** `docs/agentic-development/README.md`, `AGENTS.md` only if explicitly accepted, future module ownership map. Do not edit M03 or product roadmap to force a count.
- **Acceptance:** Written owner decision identifies the seven-module reference or confirms eight M03 contexts remain the ownership source; H00 boundary is explicit; no product document status changed.
- **Quality gates:** Check cross-references and status wording; diff must not include PRD, M03 decisions, or product milestone changes.
- **Evidence:** Decision/link in task record, changed-file list, reviewed scope statement.
- **Parallel:** Independent of task template/fixture design; blocks module-count-specific automated rules and path-based ownership assignment.
- **Risks:** Incorrect interpretation would encode a false architecture constraint into role skills or tests.

### H00-02 — Create repository context index and task brief (implemented)

- **Objective:** Make `AGENTS.md` a concise index into governing product, domain, architecture, design and research context; add a task template with scope, ownership, gates and evidence fields.
- **Context:** Root AGENTS, Product Vision, PRD, Roadmap, M03 acceptance, ADR index, design and research status.
- **Dependencies:** H00-01 only for module-specific links/count; can avoid count assertion meanwhile.
- **Potential files:** `AGENTS.md`, `docs/agentic-development/README.md`, `docs/agentic-development/templates/TASK_BRIEF.md`.
- **Acceptance:** An unfamiliar agent can find authoritative material and distinguish accepted/proposed/planned/implemented; task brief makes dependencies, allowed paths, acceptance and escalation explicit; no duplicated full policies.
- **Quality gates:** Markdown/link check; compare policy text with current AGENTS and PRD; inspect diff to ensure no requirement or scope was changed.
- **Evidence:** Render/read-through checklist, link-check output if a checker is approved, diff and commit reference.
- **Parallel:** Can proceed with H00-03 skill discovery in separate paths; edits to AGENTS/index are single-owner.
- **Risks:** Overlong root instructions or duplicated policies can drift and reduce context quality.

### H00-03 — Validate shared skill format and define portable role skills (files implemented; native loading pending)

- **Objective:** Establish one canonical source for Planner, Builder, Verifier and Integrator workflows, with minimal tool-specific discovery adapters only when needed.
- **Context:** Audit of absent `.cursor`/`.codex`; role contract; recorded POC skill experiments; installed tool documentation/capability checks performed at implementation time.
- **Dependencies:** H00-01 for module-specific rules; H00-02 for the context index is recommended.
- **Potential files:** `.agents/skills/` as canonical source, `.cursor/skills` pointer, shared templates. Native discovery by either CLI requires the separately authorized smoke test.
- **Acceptance:** Same portable task constraints and outputs are available in Cursor and Codex; tool-specific deltas are documented and minimal; conformance smoke check proves the configured tools actually discover the skills; no skill provides external-write or merge authority.
- **Quality gates:** Inspect actual loaded instructions with synthetic harmless prompt; verify no duplicate policy divergence; no provider call required unless tool behavior cannot otherwise be checked and its use is separately authorized.
- **Evidence:** Skill inventory, per-tool discovery result/version, sample synthetic invocation or explicit blocked capability, diff.
- **Parallel:** Role drafts can be authored independently by path, then integrated by one owner; tool config files and canonical skill source need coordinated review.
- **Risks:** Tool format/path behavior may change; avoid relying on an unverified shared directory or silently using global user skills.

### H00-04 — Define DoD, gates, findings, and evidence formats (implemented as Markdown)

- **Objective:** Add versioned templates/schema for Definition of Done, structured findings, evidence manifest, and handoff/re-review loop.
- **Context:** Gap Analysis, experimental `generic_review/result.schema.json`, existing AGENTS rules, current synthetic-only POC suite boundaries.
- **Dependencies:** H00-02; H00-03 is parallel.
- **Potential files:** `docs/agentic-development/templates/`, `docs/agentic-development/schemas/`, evidence documentation.
- **Acceptance:** Required fields include task/commit, changed files, severity/category/rule, precise evidence, command/exit status, confidence, finding ID/status, builder response and verifier disposition; mandatory gates cannot be waived by agent; examples contain only synthetic paths/data.
- **Quality gates:** Validate schema/examples with an already available safe checker if selected; otherwise perform documented field-by-field review and do not claim machine validation. Reject sensitive data and unknown status values.
- **Evidence:** Schema validation output or explicit manual review record; synthetic finding lifecycle example; template links.
- **Parallel:** Schema/template design can proceed independently after field contract agreed; one owner changes shared schema versions.
- **Risks:** Overengineering a generic review protocol or confusing agent findings with M03 product `Finding` domain objects.

### H00-05 — Define minimal architecture and repository hygiene checks (minimal check implemented)

- **Objective:** Implement checks for current, actually checkable repository rules and document deferred fitness functions until source modules exist.
- **Context:** Architecture fitness functions; AGENTS; existing source tree shape; H00-01 decision.
- **Dependencies:** H00-01 for any module count/path rule; H00-04 for evidence outputs.
- **Potential files:** `scripts/harness/check.*`, `.gitignore`, `docs/agentic-development/architecture-rules.md`.
- **Acceptance:** Default check is local, deterministic, non-mutating and exits nonzero on violation; checks only rules that can be verified now (e.g. prohibited secret fixture patterns/scope/link integrity) and clearly reports deferred import/cycle checks. It does not alter quality gates or scan external/corporate trees.
- **Quality gates:** Run on synthetic fixtures and current repo; negative fixtures prove violations are detected; clean run record contains exact command and exit code.
- **Evidence:** Positive/negative fixture results, script help/output, files changed.
- **Parallel:** Independent from role skill authoring; coordinate shared evidence schema and global script directory.
- **Risks:** Secret scanners can generate false confidence; no check should claim full secret or architecture enforcement without bounded evidence.

### H00-06 — Add doctor and task-scoped worktree isolation guidance (minimal version implemented)

- **Objective:** Provide reproducible prerequisite checks and safe local isolation conventions for worktree, temporary data, evidence and ports without introducing an app/database assumption.
- **Context:** Environment inventory; Git worktree behavior; Repository Audit; existing local POC temp-directory patterns.
- **Dependencies:** H00-02, H00-04; H00-05 recommended for common diagnostics.
- **Potential files:** `scripts/harness/doctor.sh`, `docs/agentic-development/WORKTREES.md`, `.gitignore`. A bootstrap that mutates directories is deferred until usage proves it necessary.
- **Acceptance:** Doctor is idempotent, root-relative, reports missing required and optional tools without reading credentials or modifying state. Worktree guide addresses shared Git metadata, shared-file ownership, per-task artifacts and cleanup. Product data/port allocation is deferred.
- **Quality gates:** Run doctor locally and inspect exit status; no remote/network use.
- **Evidence:** Exact doctor output and worktree guidance review.
- **Parallel:** Script and docs can be developed independently with a contract; merge by one integration owner.
- **Risks:** Shell/platform differences; keep scripts portable or declare macOS-only limits explicitly, and do not overpromise credential/process isolation.

### H00-07 — Add recovery and escalation playbooks (implemented)

- **Objective:** Make interruption, failed gate, invalid context, unavailable capability and human-decision handling consistent across roles.
- **Context:** Agent Responsibilities, product no-auto-merge/safety constraints, current recovery POC evidence (not a product guarantee).
- **Dependencies:** H00-02 and H00-04.
- **Potential files:** `docs/agentic-development/recovery.md`, role skills and task template.
- **Acceptance:** Resume begins with status/diff inspection; no destructive reset/remote replay; failed/unavailable checks stay visible; conflict, scope, security, credentials, external action and mandatory gate triggers identify required human input.
- **Quality gates:** Tabletop scenarios for interrupted dirty worktree, failed test, missing provider tool, shared contract conflict, and unknown remote effect; each expected response documented without executing live effects.
- **Evidence:** Scenario matrix, cross-reference review, change list.
- **Parallel:** Can draft alongside H00-05/06; avoid edits to the same role files.
- **Risks:** Role prose may be mistaken for enforceable permissions; explicitly label process instructions and document technical limits.

### H00-08 — Rehearse the harness and issue integration handoff (single-session rehearsal completed)

- **Objective:** Use the approved Harness on a synthetic documentation-only task, then assess evidence completeness and whether autonomous correction/review is usable.
- **Context:** All previous H00 outputs and current user changes; clean disposable worktree.
- **Dependencies:** H00-01 through H00-07.
- **Potential files:** Synthetic task fixture/template examples; fixes in H00 files/scripts only; no product source.
- **Acceptance:** Planner brief is executable; Builder changes only assigned synthetic docs; checks are reproducible; Verifier reports structured findings independently; corrections are rechecked; Integrator validates combined diff; no auto-merge or remote mutation; all limitations handed off.
- **Quality gates:** Full approved H00 default check suite plus one negative fixture and one interrupted-run tabletop; review current branch/worktree status and ensure user changes untouched.
- **Evidence:** Task, initial/final findings, command/exit manifest, integration diff/commit, unresolved gaps.
- **Parallel:** Rehearsal itself is sequential by role; only independent documentation fixes can be parallelized afterward.
- **Risks:** A synthetic rehearsal can validate process mechanics only, not Cursor/Codex behavior unless separately exercised, and not product implementation quality.

## Dependency graph and critical path

```text
H00-01 (module/scope clarification)
   ├── H00-02 (context/task contract) ──┬── H00-03 (shared skills) ──┐
   │                                     ├── H00-04 (DoD/evidence) ──┤
   └── H00-05 (architecture checks) <── H00-04                      ├── H00-08 rehearsal
                                         H00-06 bootstrap/isolation ─┤
                                         H00-07 recovery/escalation ┘
```

**Critical path:** H00-01 → H00-02 → H00-04 → H00-05/H00-06/H00-07 → H00-08. H00-03 can begin format discovery in parallel after H00-02 and joins rehearsal. H00-01 blocks only count-specific module checks, but the owner decision should precede any path ownership map. Independent documentation drafts can run in parallel; shared indexes, schemas, tool configuration, global scripts, and integration must have single owners/serialized edits.

### H00-09 — Operational Cursor, Codex and Vibe Kanban validation (inventory complete; smoke test pending)

- **Objective:** Establish local CLI availability and MCP configuration path, then perform a separately authorized cross-tool synthetic smoke test.
- **Context:** `OPERATIONAL_VALIDATION.md`, installed CLI help/version, task and role templates.
- **Dependencies:** H00-03 and H00-08; provider invocations require specific authorization under the owner's stated constraint.
- **Potential files:** `docs/agentic-development/OPERATIONAL_VALIDATION.md`, synthetic task evidence; no product files or global configuration in the inventory step.
- **Acceptance:** Record installed versions and actual skill loading, Vibe Kanban presence/configuration or absence, MCP server/tool status when locally available, and a Cursor–Codex handoff on synthetic data.
- **Quality gates:** No credentials in output, no external write or real repository; local checks and exact provider command/exit record.
- **Evidence:** CLI/version/MCP inventory now; later separate smoke test transcript summary and files with quota/network disclosure.
- **Parallel:** Local inventory independent of Foundation scripts; cross-tool sequence is serial.
- **Risks:** No Vibe Kanban installation was observed locally; native skill loading cannot be proved without an agent invocation.

## Deferred evolution

Advanced fitness functions, complex evidence schemas, product module integration tests, product database/port isolation, automated retry/recovery, programmatic task management and product-code quality gates follow actual application implementation needs. They do not block first H00 usage.

## H00.1 Codex native workflow

The owner authorized a temporary Codex-only workflow while Cursor usage is constrained. H00.1 corrected committed-change scope and hygiene gates, added project-level Codex role profiles and the canonical `h00-orchestrator` skill, and exercised native subagents in disposable synthetic worktrees. See [H00.1 validation](H00_1_CODEX_NATIVE.md) for actual results and remaining custom-agent loading limits. Cursor and Vibe Kanban remain future operational evaluations; the H00 repository contracts stay tool-independent.

## Scope and authorization boundary

The owner approved H00 Foundation and confirmed eight M03 contexts. This approval does not include product features, changes to M03/M04 product scope/status, provider calls or quota use, external Vibe Kanban integration, remote Git operations, push, merge or new paid tooling. Any decision materially affecting product architecture continues through the existing ADR/review process.
