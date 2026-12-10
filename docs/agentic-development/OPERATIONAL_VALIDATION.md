# H00 Operational Validation

**2026-11-29 local, read-only inventory:** `agent --version` returned `2026.11.22-e9042b2`; `codex --version` returned `codex-cli 0.172.0`. Both executables are on PATH. `agent mcp --help` exposes `list`, `list-tools`, `enable`, `disable` and `login`; `codex mcp --help` exposes `list`, `get`, `add`, `remove`, `login` and `logout`. These help outputs establish CLI mechanisms, not an active Vibe Kanban connection. No Vibe Kanban executable, named app bundle, standard config directory, or matching process was found in the bounded local checks. Other installation locations remain possible.

The user-level Cursor MCP configuration file and Codex configuration file exist; no contents, server names or credentials were read. No repository `.cursor/mcp.json` exists. The enabled tool inventory in this session exposes no Vibe Kanban connector. These observations do not establish whether Vibe Kanban is configured elsewhere or whether either CLI currently has an MCP server for it.

## Skill discovery boundary

The Foundation stores four canonical skills in `.agents/skills/` and points `.cursor/skills` there. Local filesystem validation checks the pointer and `SKILL.md` files. Cursor/Codex help does not expose a no-model skill-loading command in the checked CLI surfaces. Native discovery and instruction loading are **unverified** until an authorized synthetic invocation; do not describe the pointer check as agent integration success. No provider call, auth read, quota use, or remote request was made for this validation.

## Setup sequence for a real workflow

1. Choose a synthetic documentation task and write a Task Brief with owned paths. Use a separate clean worktree for each Builder. Preserve the current dirty worktree and its user changes.
2. Run `sh scripts/harness/doctor.sh`, `python3 scripts/harness/check.py`, and `python3 scripts/harness/scope.py --allow <owned-path>` in each applicable worktree. Record exit codes in its Evidence Manifest.
3. Start Planner and Builder with the relevant `h00-*` skill by explicit name. Ask each agent to report the loaded skill path before editing; verify the report and actual diff. Give Verifier the exact commit/diff and a separate review session. Integrator receives reviewed handoffs. Vibe Kanban can track task IDs and dependencies manually without any repository integration.
4. If using Vibe Kanban MCP, locate its installed local setup instructions first. Configure an MCP server separately for each CLI using their supported `mcp` command or local configuration, inspect server name/tool availability without printing secrets, and test only with synthetic data. No MCP server URL, package or command is assumed here because none was observed locally.

## Real Cursor–Codex smoke test (pending authorization)

In a disposable synthetic documentation worktree: invoke Cursor as Planner to produce a Task Brief, Codex as Builder to change one synthetic Markdown file, Cursor as independent Verifier to issue one structured finding, Codex to address it, and Integrator to run local checks and hand off. Record exact CLI versions, prompts, skill-loading evidence, files, command exits, quota/network use and findings. Do not run this test until provider invocations and any associated quota/network use are specifically authorized. A single-session role rehearsal does not prove cross-tool integration.

## H00.1 native Codex validation

The owner subsequently authorized normal Codex and native subagent invocations for H00.1. See [the H00.1 record](H00_1_CODEX_NATIVE.md) for the corrected gates, project custom-agent files, native delegation evidence and limitations. Cursor calls remain unauthorized in this phase. Vibe Kanban evaluation remains deferred. The previous single-session rehearsal above is separate from H00.1.
