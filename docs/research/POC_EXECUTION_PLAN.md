# M02.1 POC Execution Plan

**Prepared:** 2026-11-25. Round 2 delta added 2026-11-26. Run locally, with synthetic inputs. No remote writes, no corporate project reads without explicit project and merge-request authorization, and no mutations of this repository checkout except research and experiment files.

## Round 2 delta (2026-11-26)

Round 1 evidence stays in place. Round 2 extends it; it does not rerun passing local checks solely to replace them.

| Stream | POCs | Depends on | Isolation |
|---|---|---|---|
| A Agent integration | POC-01B, POC-02B, POC-03B, POC-08B | Installed CLIs and existing authenticated sessions | Disposable repositories; provider calls serialized |
| B GitLab read-only | POC-05B, POC-06B, POC-07B | POC-05B environment check before any project read | No project or MR is selected automatically. Real field reads stay blocked until the product owner names a project and MR. Pipeline and reviewer behavior use labeled synthetic fixtures in the meantime. |
| C Telemetry and skills | POC-04B, POC-09B, POC-09C | POC-02B/POC-01B for live counters; local schema tests have no provider dependency | Token runs are serialized. Original Finding skill is not copied. |
| D Workflow and recovery | POC-10B, POC-11B, POC-15 | Round 1 POC-10 and POC-11 scripts remain | Temporary repositories and a local bare remote only |
| E Local infrastructure | POC-12B, POC-13, POC-14 | Round 1 POC-12 script remains | Loopback only; dummy credentials; disposable keychain file |

```text
Inventory (repeat)
  ├─ POC-01B Cursor CLI ─┐
  ├─ POC-02B Codex CLI ──┼─ POC-03B telemetry
  │                      ├─ POC-04B usage normalization
  │                      └─ POC-08B continuation and interruption
  ├─ POC-05B GitLab environment (no project)
  │    ├─ POC-06B pipeline fixtures + authorized metadata if granted
  │    └─ POC-07B reviewer signal or human-confirmation fallback
  ├─ POC-09B generic review skill
  ├─ POC-09C delivery skill candidates
  ├─ POC-10B ownership ─ POC-11B commit integrity ─ POC-15 checkpoints
  ├─ POC-12B knowledge isolation
  └─ POC-13 local REST/SSE/MCP ─ POC-14 credentials
        └─ synthetic end-to-end scenario
```

Provider invocations are not parallel. Independent local suites may run concurrently only after their files exist, and they do not share a workspace. No recursive agent calls. No global Codex, Cursor, or Git configuration changes.

On 2026-11-26 the local suite finished with zero failures and the provider probes ran one after another. The results are in [Round 2 summary](ROUND_2_SUMMARY.md). Parallel agent execution did not occur.

## Round 1 plan

## Sequence and dependencies

```text
Inventory
  ├─ POC-01 Cursor CLI ─┐
  ├─ POC-02 Codex CLI ──┼─ POC-03 event telemetry
  │                     ├─ POC-04 token usage
  │                     └─ POC-08 session continuation
  ├─ POC-05 GitLab ─ POC-06 pipelines ─ POC-07 reviewer completion
  ├─ POC-09 Finding skill
  ├─ POC-10 granular Git ─ POC-11 snapshot-bound approval
  └─ POC-12 knowledge isolation
```

| POC | Investigation | Planned evidence / boundary | Initial execution status |
|---|---|---|---|
| 01 | Cursor programmatic execution | Installed CLI help/version and isolated synthetic invocation; no install/auth change | BLOCKED if CLI absent |
| 02 | Codex programmatic execution | Installed CLI JSONL run in a fresh temporary Git repository; sanitize output | Safe local test; run after inventory |
| 03 | Agent execution telemetry | Compare local Codex JSONL event kinds and official Cursor hook/CLI scope; exclude reasoning/transcripts | Depends on POC-02 and Cursor availability |
| 04 | Token usage telemetry | Inspect real Codex usage event, raw fields, per-turn association, no invented cost; compare Cursor docs | Depends on real Codex execution |
| 05 | GitLab integration | Tool/CLI availability only; no corporate auth or remote requests | BLOCKED pending authorized isolated GitLab test project and credentials |
| 06 | Pipeline monitoring | Same SHA/job/log checks via isolated GitLab | BLOCKED on POC-05 prerequisites |
| 07 | Reviewer completion | Require explicit latest-SHA-linked signal; docs/absence-of-comments is not success | BLOCKED pending identification and authorization for actual reviewer |
| 08 | Agent session continuation | Inspect installed Codex resume CLI; test only if POC-02 returns a usable session and bounded retry is safe | Partial local capability investigation |
| 09 | Finding skill integration | Discover repository skill only; if absent, schema fixture tests schema mechanics only | Actual skill validation BLOCKED if absent |
| 10 | Granular Git operations | Disposable local repo, mixed edits, partial stage, commit and unrelated-change preservation | Safe local experiment |
| 11 | Snapshot-bound approval | Disposable repo; hash HEAD/index/worktree/untracked/deletions and invalidate stale approval | Safe local experiment |
| 12 | Project knowledge isolation | Two synthetic project stores, scope/evidence/version/approval/dedup checks | Safe local experiment |

## Execution policy

Experiments with a shared provider session or token accounting run sequentially. Local Git and knowledge fixtures are isolated in temporary directories. Tests and documentation checks will only be added/run when requested by the task; here, the disposable experiments are part of the requested validation work. No production feature or dependency installation is in scope.

The inherited feasibility draft used different topic-to-ID assignments for POC-04 through POC-12. The detailed M02.1 brief supplies a complete canonical matrix; this plan follows that topic mapping and reports legacy cross references explicitly in the consolidated report. No result from a synthetic fixture will be called real-provider or real-GitLab validation.

## Dependencies and unresolved prerequisites

- Cursor CLI absent from PATH: POC-01, Cursor-side POC-03/04/08 remain blocked pending an already-installed CLI and an authenticated synthetic invocation. No installation is performed.
- GitLab CLI/MCP absent and no isolated GitLab project is authorized: POC-05/06/07 are not attempted against the repository remote.
- Existing Finding skill not found in repository: POC-09 can validate only a clearly labeled synthetic schema fixture unless the actual skill becomes available.
- Codex authentication/provider source is unknown before invocation. The bounded POC-02 run uses the existing installed CLI configuration only; it must not request or print credentials, and a non-authenticated failure will be recorded as blocked.
