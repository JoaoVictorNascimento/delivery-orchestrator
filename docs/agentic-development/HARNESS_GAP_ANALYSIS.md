# Harness Gap Analysis — H00

**Update:** The owner confirmed eight M03 bounded contexts and approved an incremental H00 Foundation. The table records gaps found at the audit baseline; implemented foundation items are tracked in the H00 plan. Advanced fitness checks, complex schemas, product integration tests, product database/port isolation, automated recovery, task management, and product-code gates are deferred.

**Priority key:** P0 = blocks safe, repeatable agent contribution; P1 = materially improves autonomy or parallelism; P2 = useful after implementation shape and usage are proven. Effort is relative to the present documentation-only checkout.

## Capability gaps

| ID | Gap / observed basis | Priority | Effort | Autonomy impact |
|---|---|---:|---:|---|
| G-01 | Task intake has no repository task contract that captures objective, scope, constraints, dependencies, owner paths, acceptance, and evidence. Root `AGENTS.md` is a global policy, not a task template. | P0 | Low | Agent can start from incomplete or ambiguous context and discover scope conflicts late. |
| G-02 | Context discovery is ad hoc. `AGENTS.md` does not index product, M03, M04, design, research, engineering checks, or authoritative-versus-proposed status. | P0 | Low | Agent may miss a governing decision or treat a proposal as accepted. |
| G-03 | No shared role/skill package for Cursor and Codex; no project config exists for either. Existing skill evidence is POC-only and not a checked-in cross-tool contract. | P0 | Medium | Roles and review methods diverge by tool; human must repeatedly supply operating instructions. |
| G-04 | No project Definition of Done or standard implementation evidence report. Existing AGENTS policy says to report real results, but no task completion form operationalizes it. | P0 | Low | Completion claims are inconsistent and difficult to verify. |
| G-05 | No product build/lint/typecheck/test commands exist, and current repository has no app source. Existing Python POC suite is not a product regression gate. | P0 before code work; P1 for current docs-only work | Medium | Builder and verifier cannot distinguish source defect from setup failure without an explicit gate inventory. |
| G-06 | Proposed architecture fitness functions are not implemented/passed. No current static guard catches forbidden imports, cycles, leaked provider payloads, or module ownership violations. | P0 before module implementation; P1 for H00 baseline | Medium | Architectural constraints depend on every agent remembering prose. |
| G-07 | No reproducible bootstrap/doctor command; environment observations are historical and prerequisites are scattered. | P1 | Low | Setup drift and hidden local assumptions consume human intervention. |
| G-08 | No consistent evidence bundle path/manifest linking task, commit, commands, exit codes, logs, reviewer and finding disposition. POC evidence is spread across research files. | P1 | Low | Findings and completion cannot be efficiently replayed or audited. |
| G-09 | No structured verifier finding contract tied to changed files, rule/requirement, severity, evidence, confidence, and status. An experimental POC schema exists, but it lacks several workflow fields and is explicitly non-domain/non-production. | P1 | Low | Builder cannot reliably triage or close independent review findings. |
| G-10 | No re-review/repair lifecycle defining finding IDs, response, evidence, and stop/escalation conditions. | P1 | Low | Findings can be lost, repeated, or marked resolved without proof. |
| G-11 | No worktree conventions for path ownership, branch naming, port/data isolation, concurrent setup, shared-file serialization, cleanup, or integration lock. | P0 before parallel code work | Medium | Parallel agents can collide through shared configs, databases, ports, or Git refs. |
| G-12 | No explicit separation of synthetic default checks from provider/live integration probes. The existing docs do separate some POC probes, but this is not a universal harness policy. | P0 | Low | An agent may consume quota, use account auth, or mutate an external service in a routine check. |
| G-13 | No recovery playbook for interrupted agent/process, dirty worktree, failed bootstrap, partial integration, or unavailable quality gate. | P1 | Low | Human must diagnose and reconstruct state manually. |
| G-14 | No human escalation contract for ambiguous product requirements, conflicting docs, security issues, missing credentials/capability, destructive actions, or failed mandatory gates. | P0 | Low | Agent may guess at a protected decision or stop without a useful handoff. |
| G-15 | Milestone readiness is represented in prose, but not summarized as a machine-readable index separating accepted, proposed, planned, and implemented evidence. | P2 | Medium | Agent may overstate project maturity; this can be improved when implementation evidence becomes available. |
| G-16 | Seven-module wording conflicted with the eight M03 contexts listed in accepted documentation. The owner confirmed eight and superseded the earlier wording. | Resolved | Low | No module-count ambiguity remains for H00 task ownership. |
| G-17 | Vibe Kanban is named as a coordinator, but there is no accepted integration contract and the product must remain independent from it. | P2 | Low | Avoid an unnecessary integration now; use repository-native task and evidence artifacts with any external coordinator. |

## Required autonomy loop

| Step | Current capability | Minimum H00 outcome |
|---|---|---|
| Understand a task | Global constraints exist, task context is implicit | Task brief with objective, non-goals, paths, dependencies, gates and acceptance; index links to authoritative docs. |
| Locate context | Many strong documents; no context map for agents | Short root index with when-to-read links and status semantics; role skills read the relevant sources. |
| Implement | No product source yet; coding workflow is unspecified | Builder contract uses owned paths, preserves user changes, avoids scope creep and records deviations. |
| Run checks | Only documented local POC commands; none run in this audit | One reproducible check entry point that runs safe repository checks; future app commands are registered explicitly, not invented. |
| Find regressions | No product regression suite or standard independent review | Verifier reviews diff and runs applicable gates; report evidence and confidence, not only an approve/reject label. |
| Validate architecture | Fitness functions are proposed only | Start with rules currently checkable; defer source import checks until code exists and ownership map is clarified. |
| Produce evidence | Existing reports vary by experiment | Per-task manifest with commands, exit codes, synthetic/live boundary, commit/ref, and artifacts. |
| Receive/correct findings | No common finding lifecycle | Stable finding IDs, builder response, patch reference, rerun evidence and verifier disposition. |
| Deliver for integration | No worktree/merge handoff contract | Clean handoff with isolated branch/worktree, scope summary, gates, evidence, unresolved findings and integration instructions; no auto-merge. |

## Recommended sequencing

Treat G-01–G-06, G-11, G-12, G-14 and G-16 as entry blockers for safe autonomous parallel product work. Implement repository index, contracts and synthetic-only reproducible checks first. Add shared role skills and evidence/finding loop before broad task parallelism. Defer app-specific commands, database isolation, port allocation details tied to runtime, and static module import enforcement until the corresponding product code and accepted module mapping exist. Avoid any Vibe Kanban API or data model dependency.
