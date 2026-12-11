# POC-30 — Claude Code Standalone Execution

- **Date:** 2026-12-11. **Version:** Claude Code `2.1.345`, macOS. Existing `claude.ai` login. Model alias `haiku`.
- **Reproduction:** `python3 experiments/technical-feasibility/claude/poc30_claude_code.py` (consumes account quota). The cross-directory write check was a one-off extension of the same helpers.
- **Setup:** new temporary repositories; child environment limited to `HOME`, `PATH`, `USER`, `TERM`; `--setting-sources project --strict-mcp-config --permission-prompts none`. The product repository was not used as a working directory and no credential file was read.

| Check | Observed | Result |
|---|---|---|
| Structured output (`--json-schema`) | Schema-conforming object, session ID, exit 0 | PASS |
| Event stream (`stream-json`) | `system:init`, `assistant`, `rate_limit_event`, `result:success` | PASS |
| Usage telemetry | Input, output, cache-creation and cache-read counters; per-model usage; `total_cost_usd` | PASS (presence only) |
| Write scope with `acceptEdits` | Wrote inside the working directory; write outside it denied | PASS |
| Tool restriction (`--tools Read`) | No file created | PASS |
| Shell command | Denied with no allow rule; ran with an exact `--allowedTools` rule | PASS |
| Resume by session ID | Context recalled, same session ID; unknown ID exits 1 | PASS |
| Resume from a different directory | **Succeeds and writes into the new directory** with the old context | RISK |
| Project skill (`/delivery-status`) in print mode | Skill ran | PASS |
| `SIGTERM` to the parent during a shell tool | Exit 143, tool child gone, session resumable | PASS (one case) |

## Adapter requirements that follow

1. Store the canonical repository root with each session and refuse to resume when it differs. The CLI does not enforce this.
2. Pass prompts after `--`; variadic flags such as `--allowedTools` consume a following positional argument.
3. Set tools, permission mode, setting sources and MCP configuration explicitly on every call; never use `--dangerously-skip-permissions`.
4. Start the CLI with a minimal environment. A parent agent session exports many `CLAUDE_*` and `ANTHROPIC_*` variables that must not leak into the child.

## Not tested

Corporate or API-key authentication, other operating systems, project settings or hooks that widen permissions, shell commands that write outside the directory once allowed, credential readability from an allowed shell, forced kill or crash of the parent, long or detached grandchildren, rate-limit behavior and cache/cost semantics. Permission denials are a CLI behavior, not an operating-system sandbox.

**Classification:** **PASS** for non-interactive execution, structured output, resume and skill invocation on this version. Process isolation and credential containment are **NOT_TESTED**.
