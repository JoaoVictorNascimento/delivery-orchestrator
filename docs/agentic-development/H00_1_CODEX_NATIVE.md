# H00.1 — Codex Native Multi-Agent Validation

**Date:** 2026-11-29 (America/Sao_Paulo)
**Status:** Repository configuration and native collaboration smoke test implemented; project custom-agent invocation by CLI remains unverified. This workstream does not change product scope or the proposed status of M04.1 ADRs.

## Foundation and quality gates

`scripts/harness/scope.py` now accepts `--base <ancestor-commit>` and checks every commit since that base, staged changes, unstaged changes and untracked files. Both sides of a rename or copy, and deletion paths, are checked against `--allow` ownership. Per-commit inspection retains an out-of-scope change even if a later commit reverts it. Without `--base`, local-only behavior remains available.

`scripts/harness/check.py --base <ancestor-commit>` checks whitespace in every committed diff since the base, plus staged and unstaged diffs. Its existing H00 Markdown/skill/link checks remain. This is repository hygiene, not an application build/test gate. The test command `python3 scripts/harness/test_gates.py -v` uses disposable synthetic Git repositories. Eight cases passed after independent review found and corrected the committed-then-reverted gap. No user branch was reset, stashed or committed.

## Native capability and configuration record

| Capability | Observed or documented boundary |
|---|---|
| Codex CLI | Installed `codex-cli 0.172.0`; `codex exec --help` exposes `--sandbox`, `--worktree`, `--ephemeral`, `--json`, and project directory selection. |
| App-native subagents | This session spawned separate Planner, Builder and Verifier threads; two Builders were launched before either completed. Agent identity and messages are recorded below. |
| Project custom agents | Four TOML files under `.codex/agents/` define `name`, `description`, `developer_instructions`; local `tomllib` parsing passed. They refer to the canonical H00 role skills and inherit the parent model/reasoning. Their actual native selection/loading was not proven by the CLI attempts below. |
| Skill discovery | Codex's active skill catalog included the existing four `h00-*` role skills; spawned agents explicitly read their `SKILL.md` files. The new `h00-orchestrator` frontmatter passed a basic local check. Automatic discovery of that new skill in a fresh App thread remains to be observed. |
| Model and reasoning | No role file sets either field; documented inheritance applies. No additional model was configured. |
| Concurrency | The orchestration skill caps parallel Builders at two. This session's collaboration interface allowed two concurrent Builder threads. Codex's documented `[agents].max_concurrent_threads_per_session` exists, but no project override was added; the platform default was not measured. |
| Delegation depth | The skill limits H00 to one coordinator-to-role level. This is procedural; no hard platform depth limit was established. |
| Sandbox and approvals | Custom agents inherit parent permissions, sandbox and MCP; a role file does not create a separate read-only sandbox. CLI probes used `read-only`; no sandbox bypass or global approval change was made. |
| Worktrees | The coordinator created separate synthetic Git worktrees before Builder delegation. Native subagent spawn alone was not treated as worktree isolation. No task branches were integrated into the real checkout. |
| Communication | Parent tasks assigned paths/bases through native spawn messages; Builders returned results; Verifier findings were sent back through native follow-up messages. |

The configuration format and behavior above follow [official Codex subagent guidance](https://learn.chatgpt.com/docs/agent-configuration/subagents), [configuration basics](https://learn.chatgpt.com/docs/config-file/config-basic), [skills](https://learn.chatgpt.com/docs/customization/skills), and [worktrees](https://learn.chatgpt.com/docs/environments/git-worktrees). The installed CLI and this session supply the local observations; official documentation alone does not prove this checkout's custom agents were loaded.

## Synthetic smoke test evidence

Synthetic root: `/var/folders/0l/51jlznv53yx5pkpddytp_ly40000gn/T/h00-1-smoke-kzmmscxj/`. Task worktrees: `task-a` and `task-b` under that root. Both started at task base `a4584fcaadf62e6c41119d27594737bb87f0e4b6`. The synthetic repository contains copied H00 configuration, skills and public documentation; it has no remote or real credentials. The main checkout's pre-existing changes were left in place.

| Agent thread | Responsibility | Workspace and output |
|---|---|---|
| `/root/smoke_planner` | Planner | Synthetic `repo/`; produced two independent Task Briefs in `SMOKE_TASK_BRIEFS.md`. |
| `/root/builder_alpha` | Builder A | `task-a/`; wrote `ALPHA.md` about synthetic ownership, then `ALPHA_HANDOFF.md`. |
| `/root/builder_beta` | Builder B | `task-b/`; wrote `BETA.md` about synthetic evidence, then `BETA_HANDOFF.md`. |
| `/root/smoke_verifier` | Independent Verifier | Read both worktrees, ran checks, raised two concrete findings and performed re-review. |
| `/root/gate_verifier` | Independent gate reviewer | Found a committed-then-reverted gap; re-reviewed the fix and confirmed eight gate tests passing. |

The first Verifier pass found no content defect in the initial notes but could not verify missing Task Brief/handoff artifacts. Correction attempt 1 added those artifacts. Re-review raised `H00-SMOKE-01` (BETA lacked examples required by the later brief) and `H00-SMOKE-02` (the brief's scope commands used incomplete paths and failed). Builder B corrected the content on attempt 2; Planner corrected the brief on attempt 1. A later review found `H00-SMOKE-03`, inconsistent ownership wording between the brief and both notes. Builder A corrected it on attempt 2 and Builder B on attempt 3. The independent Verifier closed all three findings, with none unresolved.

Integrator `/root/smoke_integrator` copied the four reviewed Builder files into the synthetic integration checkout and wrote the [durable handoff snapshot](H00_1_SMOKE_HANDOFF.md). Its global doctor, hygiene, scope and diff commands all exited 0; hygiene covered 30 Markdown files, and scope covered six untracked integration files with none outside ownership. It did not commit, push or merge task changes.

## CLI custom-agent probe limit

A read-only `codex exec` probe in the disposable repository reported that untrusted project-local configuration was disabled. It then encountered an internal thread-store spawn error and was stopped. A second read-only probe in the current checkout did not establish custom-agent selection; its JSONL showed a wait call without a spawned receiver and it was stopped. The installed user config also emitted warnings about unrelated unrecognized keys; no config content was read or edited. **These probes do not prove that `.codex/agents/h00-planner.toml` was loaded or invoked.** A fresh trusted App thread can verify the project custom-agent selector without weakening sandbox or changing global settings here.

The bundled skill validator could not start because its Python environment lacks `yaml` (`ModuleNotFoundError`). Local frontmatter and TOML checks passed; no package was installed solely for validation.

## Integration and remaining boundary

The synthetic worktrees contain only documentation changes. No remote write, push, release or real-repository merge occurred. The synthetic setup used local fast-forward updates to refresh its copied gate scripts before Builder work; no Builder task changes were merged. Cursor calls and external orchestrator evaluation remain deferred.

For the first App workflow, invoke `$h00-orchestrator` with an approved objective and request the four project role agents by name. Before write delegation, create or select distinct worktrees, record each task base and owned paths, and cap Builders at two. Inspect the App's subagent threads and confirm that custom agent names and skill paths actually appear. If selection is unavailable, report that limitation rather than presenting a role-prompted generic subagent as a loaded custom profile.

M04.1 can resume as documentary architecture review: inspect `docs/architecture/M04_1_ACCEPTANCE.md`, the decision catalog and the eight PROPOSED ADRs. H00.1 neither accepts those ADRs nor authorizes M04.2 or product implementation.
