---
name: h00-orchestrator
description: Coordinate an approved repository task through native Codex Planner, Builder, Verifier and Integrator agents.
---

# H00 Orchestrator

Use this skill for an approved repository objective that benefits from native Codex delegation. Read root `AGENTS.md`, the objective and authoritative context. Use the custom agents in `.codex/agents/` where available; report an unavailable agent instead of simulating it. Keep the H00 contracts tool-independent.

1. Delegate decomposition to `h00-planner`. Obtain a dependency-aware graph and Task Briefs with owned paths and one owner for shared files.
2. Identify independent tasks. Provision or verify separate Git worktrees before delegating write work. Native subagent creation alone does not isolate files. Preserve the starting checkout and existing user changes. Run at most two Builders concurrently, each bound to its assigned worktree and paths; serialize shared-file edits.
3. For each Builder handoff, delegate independent review of its exact diff to `h00-verifier`. Return findings to that Builder and repeat review after corrections. Stop after three correction attempts per task; escalate unresolved findings and failed required gates.
4. Delegate reviewed changes to `h00-integrator`, then run applicable global checks on the integrated state. Produce an Integration Handoff with exact commands, exit codes, open findings, worktree paths and a concrete human approval point.

Record agent identities and results. Do not claim delegation or skill loading without actual evidence. Do not push, mutate remotes, merge or release automatically. Escalate only protected decisions or unresolved failures; make reversible choices within the approved task scope.

Keep delegation one level deep for H00: the coordinator spawns role agents, and role agents return work to the coordinator instead of spawning their own agents. This is an instruction boundary, not a claimed Codex platform limit.
