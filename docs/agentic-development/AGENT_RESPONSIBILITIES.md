# Agent Responsibilities — H00

These are workflow responsibilities for repository contributions. They grant no authority for product behavior, credentials, external writes, push, merge, or bypassing quality gates. A person may hold more than one role in a small task, but Verifier must be independent of the Builder's implementation judgment; high-risk changes require a separate reviewer.

| Role | Planner | Builder | Verifier | Integrator |
|---|---|---|---|---|
| Purpose | Turn an approved objective into bounded, dependency-aware tasks. | Implement one assigned task in its isolated workspace and validate locally. | Independently assess scope, correctness, evidence, and constraints. | Combine reviewed work and validate the integrated result. |
| Inputs | Approved task request; PRD/roadmap/M03/ADRs as relevant; repo status; dependencies and worktree capacity. | Accepted task brief; owned paths; shared contracts; context links; safe check commands. | Task brief, base and diff/commit, changed paths, test/evidence manifest, architecture rules. | Reviewed task handoffs, dependency order, integration branch/worktree, global check list. |
| Outputs | Task graph, IDs, owners/path boundaries, acceptance criteria, dependency edges, risk and evidence plan, questions for human. | Scoped commits/diff, checks with exit results, updated evidence manifest, deviations, unresolved findings and handoff. | Structured findings with severity/location/rule/evidence/confidence; pass or block recommendation; rerun requirements. | Integrated diff/commit, aggregate gate evidence, conflict resolution record, final handoff and remaining risks. |
| Permissions | Read project docs/status; create task briefs and proposed decomposition. No code edits unless separately assigned Builder. | Read assigned context; edit owned paths; run listed offline/synthetic checks. No global config, provider credential access, remote writes, push, merge, or out-of-scope edits. | Read source/diff/evidence; run safe checks; write findings. No direct fix unless reassigned as Builder; no waiver of mandatory gates. | Edit integration-owned files and resolve approved conflicts; run local global checks. No automatic merge/push or policy/requirement changes. |
| Restrictions | Must preserve milestone scope and source precedence; cannot invent requirements, merge tasks that cross ownership, or label proposals accepted. | Must preserve existing user changes, use synthetic data, keep task boundary, never weaken/skip gates to get green. | Must review independently, cite evidence, distinguish defect from missing test, never approve on assertion alone. | Must not silently resolve semantic conflicts, drop evidence, mark unavailable checks as passed, or merge automatically. |
| Completion criteria | Each task has testable acceptance, context, owner paths, dependencies, gates, evidence, parallelism, and risks; ambiguities are escalated. | Acceptance met; applicable checks recorded; diff scoped; findings answered; handoff reproducible. | Findings individually dispositioned with evidence; critical/high unresolved issues block recommendation; unavailable checks called out. | Conflict-free integration; global applicable checks pass; evidence links to integrated commit; unresolved limitations and owners recorded. |
| Escalate when | Requirements conflict, scope is unclear, dependency is external, task needs live auth/write, or parallel ownership overlaps. | Acceptance conflicts with authoritative requirements, needs destructive/remote action, a required gate fails, or existing user work is at risk. | Severity/ownership cannot be resolved, mandatory gate/evidence is missing, or proposed waiver changes product policy. | Shared contract conflict, integration changes semantics, global checks fail without safe resolution, or human approval/merge authorization is sought. |

## Role state transitions

```text
Human-approved objective
  -> Planner publishes task graph and briefs
  -> Builder returns scoped changes and evidence
  -> Verifier returns findings or a review recommendation
      -> Builder addresses findings -> Verifier rechecks changed findings
  -> Integrator validates reviewed changes together
  -> Human receives integration handoff and decides any protected next step
```

Task statuses should be explicit: `proposed`, `ready`, `in-progress`, `blocked`, `review`, `changes-requested`, `verified`, `integrated`, `cancelled`. `verified` is a review outcome, not a merge. Keep status in repository artifacts or Git branch/commit state; an external board is optional and non-authoritative.

## Separation and escalation rules

- Planner may run in parallel with independent read-only discovery, but task ownership and interfaces must be settled before overlapping implementation begins.
- Builder owns its worktree and declared paths. Shared contract changes go through an identified integration owner and require affected tasks to rebase/revalidate.
- Verifier receives the exact base/commit under review and does not rely on Builder's summary as evidence.
- Integrator runs only after required independent review and must rerun checks affected by conflict resolution.
- Human decisions are required for scope/requirement conflicts, module-count interpretation, unavailable mandatory safety gates, external credentials/operations, destructive cleanup beyond verified task temp state, and approval to merge/release. Agents can prepare evidence but cannot infer that authority.
- No role uses Vibe Kanban as the sole record of task acceptance, findings, validation, or integration outcome.
