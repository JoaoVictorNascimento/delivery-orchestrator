# Harness Architecture — H00

**Status:** Approved for incremental H00 Foundation implementation. This describes repository engineering workflow only; it is not product runtime architecture.

## Design constraints

- Preserve the approved PRD, M00–M09 roadmap, accepted M03 decisions, proposed M04 architecture records, product design, and user changes.
- Keep the modular-monolith and eight accepted M03 context boundaries. Do not impose package/service boundaries through Harness tooling.
- Do not implement product features or expand M03/M03 acceptance.
- Keep Vibe Kanban optional and external. Repository files, Git state, and executable checks remain the portable source of truth.
- No automatic merge, push, remote write, credential inspection, or quality-gate bypass. Default checks use synthetic local inputs and no provider quota.
- Use the smallest mechanism that can be checked in this documentation-only repository; add no orchestrator SDK, task framework, database, package manager, or CI service dependency for H00.

## Proposed repository layout

```text
AGENTS.md                              # concise context/policy index; shared entry point
.agents/skills/                        # canonical portable role skills
.cursor/skills                         # pointer to canonical skills
docs/agentic-development/              # audit, plan, DoD, recovery, operational notes
  templates/                           # task brief, findings, evidence manifest, handoff
scripts/harness/                       # read-only doctor, hygiene, scope checks
.gitignore                             # local task evidence, generated data, worktree-only state
```

The Foundation uses `.agents/skills/` as its single source and a `.cursor/skills` pointer. Filesystem resolution is checked locally. H00.1 exercised Codex role skills through real subagent threads, while automatic selection of the new orchestration skill and project custom-agent profiles remains unverified; Cursor validation is deferred. See [H00.1 evidence](H00_1_CODEX_NATIVE.md). Do not place Vibe Kanban integration or product runtime logic in this tree.

## Context loading and task contract

`AGENTS.md` should stay short and link to authoritative sources. It should say how to choose context, require English public artifacts and synthetic fixtures, preserve user changes, prohibit unauthorized external effects, and link Definition of Done, test tiers, architecture rules, and escalation procedure. It must distinguish approved baseline, accepted domain decisions, proposed M04 architecture, planned roadmap, and implemented evidence.

Every task brief should carry: ID, goal, explicit non-goals, source documents/decision IDs, owned paths, dependencies, acceptance checks, safe commands, data/port namespace, parallelism constraints, expected evidence, and escalation triggers. The brief must preserve the no-product-work boundary when the task is H00 planning/implementation.

## Shared skills and tool adapters

Keep portable workflows for Planner, Builder, Verifier, and Integrator as canonical, versioned skill content with explicit inputs, outputs, constraints, and completion criteria. Do not encode product module policy into generic tool prompts. Cursor/Codex-specific files should only teach discovery/invocation or documented capability differences. They must not weaken root policy or independently redefine acceptance. Validate supported format/location against actual tool behavior during H00 implementation before selecting a canonical path.

## Definition of Done

A task is done only when:

1. Its acceptance criteria are met and its diff is limited to the assigned scope.
2. Existing user work and product decisions are preserved; no product behavior is changed without an authorized task.
3. Applicable checks are named and run, with command, exit status, and relevant result. Unavailable/not applicable checks are explicit; no pass is inferred from missing commands.
4. Tests and examples use synthetic data; no secrets or corporate material appear in files, logs, or evidence.
5. Architecture restrictions applicable to the changed files are checked; unimplemented checks are identified as limitations.
6. Verifier findings have a disposition with evidence or remain open and are handed off.
7. Evidence manifest and integration handoff identify changed paths, branch/commit, checks, risks, and follow-up. No merge is performed automatically.

For documentation-only tasks, criteria include links/terminology accuracy and preserving the stated status of proposals; do not imply that documentation is runtime validation.

## Test and architecture verification tiers

| Tier | When | H00 policy |
|---|---|---|
| T0 — repository hygiene | Every task | Check only changed files for whitespace, broken local references where practical, prohibited generated/secrets files, and task scope. Keep implementation simple and dependency-free. |
| T1 — deterministic local checks | Every applicable code/config/doc task | Use synthetic temporary inputs, fixed seeds/time where relevant, no network, no real credentials or remote writes. Current POC scripts are opt-in historical checks, not a universal product suite. |
| T2 — module/adapter integration | Once application modules exist | Exercise public module boundary and owning adapter with disposable repositories/stores; future contracts must be named by the product implementation plan. |
| T3 — cross-module end-to-end | Once an application composition exists | Synthetic demo workflow with isolated state. Run after relevant T1/T2 gates; never substitute provider prose for assertions. |
| T4 — provider/live-host compatibility | Explicitly authorized, isolated investigation only | Separate command and label; clearly disclose account/quota/network/write scope; never a default gate. No real remote action is implied by a local pass. |

Future static architecture rules should cover forbidden dependency direction, cycles, cross-module persistence access, and adapter DTO leakage, but only after actual source paths and an owner-approved module map exist. Do not claim the proposed fitness functions currently pass.

## Reproducible bootstrap and checks

The Foundation provides `scripts/harness/doctor.sh`, `check.py` and `scope.py`. Doctor reports availability without reading credentials; check validates H00 Markdown links/whitespace, skill files, the Cursor pointer and `git diff --check`; scope compares current Git changes against explicit allowed paths. They do not install tools, change provider/Git configuration, or fetch/push. Run scope in a clean task worktree where possible, since pre-existing changes require separate accounting. No `build/lint/typecheck/test` aliases are fabricated. A mutating bootstrap is deferred until practical use justifies it.

## Evidence and findings contracts

Store task evidence under a task-scoped ignored local path, for example `.harness/tasks/<task-id>/`, with a sanitized manifest suitable for export. Keep committed examples/templates synthetic. The manifest should record schema version, task ID, repository-relative changed paths, branch/commit/base, tool/skill version when known, commands and exit codes, check tier, start/end timestamps, evidence references, unresolved findings, and explicit `network_used`/`credentials_used` booleans. Never store tokens, raw environment dumps, hidden reasoning, or whole private source/log transcripts by default.

Verifier finding records should extend the experimental POC shape without claiming it as a product domain contract. Required fields: stable finding ID; task/commit; severity; category (`correctness`, `architecture`, `security`, `scope`, `test`, `documentation`); rule/requirement/source reference; summary; repository-relative location; reproducible evidence; confidence; status (`open`, `addressed`, `accepted-with-owner`, `not-reproducible`); builder response/patch; verifier disposition. A verifier cannot silently waive mandatory requirements. `accepted-with-owner` is only valid with a named human decision and rationale. A finding closes after a relevant check/re-review confirms the fix or its non-applicability.

## Worktree, state, data, and port isolation

- Give each task its own worktree path and task branch; record owner and allowed files in the task brief.
- Git worktrees share refs/object storage and common Git metadata. Avoid simultaneous work on shared branch refs; serialize integration operations and resolve locks rather than deleting them.
- Keep generated task files, temporary databases, logs, and caches outside tracked source, under task-specific ignored/temp roots. Never share a writable DB file between parallel builders.
- Reserve loopback ports through per-task deterministic ranges or ephemeral allocation with an actual bind check. Record allocated ports; fail clearly if occupied. No app server exists today, so exact ranges wait for M06 runtime design.
- Lock or assign single-owner paths for shared files such as manifests, root instructions, lockfiles, schemas, module maps, and global scripts.
- Bootstrap and cleanup report what they will create/remove. Cleanup must not delete unowned user files or another task's state; default cleanup only deletes a verified task-owned temp directory.
- External credentials remain in the user's existing provider/OS store; worktree isolation is not credential isolation. Agent process permissions and provider sandboxing must not be described as a product security boundary.

## Recovery and human escalation

On interruption, preserve the worktree, task ID, last known commit, evidence manifest and open findings. On resume, inspect status/diff first; do not reset, clean, overwrite, replay a remote effect, or discard user work. For a failed gate, report the exact command and result, classify setup/implementation/environment failure, and do not bypass the gate. If evidence is incomplete, label it incomplete.

Escalate with a concise decision request when authoritative requirements conflict, a scope change is needed, credentials or live remote access are necessary, a destructive action is proposed, a mandatory gate cannot run or fails without a safe fix, or approval/sign-off is required. Continue independent safe work while waiting, but do not perform dependent action. No automatic merge at any role or stage.

## Portability and evolution

The workflow should run from a Git checkout with basic shell/Python only where existing checks require Python; it must not depend on Cursor, Codex, or Vibe Kanban being installed for documentation/hygiene tasks. Add a runtime adapter only after an actual capability gap is proven. Any consequential architecture change to the product remains subject to existing review and ADR practice; H00 planning itself does not accept product ADRs.
