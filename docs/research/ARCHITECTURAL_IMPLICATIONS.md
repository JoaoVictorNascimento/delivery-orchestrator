# M02.1 Architectural Implications

**Status:** Updated hypotheses from Round 2. Not accepted architecture decisions and not an authorization to build production modules. Record accepted choices later as ADRs.

| Component | Hypothesis after Round 2 | Evidence still open |
|---|---|---|
| Provider-neutral Agent Executor | Launch, cancel, wait for process exit, and normalize events. Provider session id is not delivery id or checkpoint id. | App Server and SDK runtimes were not tested. |
| Cursor Adapter | Use `agent --print` with an explicit workspace and structured output. Require a trust decision for non-interactive runs. Record stream events and the result usage object. | Sandbox enforcement outside the workspace is unverified. `--trust` persistence needs a product decision. |
| Codex Adapter | Use `codex exec --json` with `-C`, an explicit sandbox, and optional strict `--output-schema`. Resume by session id when present. | App Server and SDK are documented only. Schema strictness is version-sensitive. |
| GitLab Adapter | Separate CLI/REST reads from MCP and from SSH Git. Start with authorized read-only REST. Keep per-field unavailable status. | No project or MR has been authorized, so field coverage is unknown. |
| Git Engine | Partial staging from Round 1 still holds. Round 2 seals an explicit path set into a Git tree and commits that tree. | Concurrent editors that ignore the lock are outside the experiment. |
| Workflow Engine | Own transitions for waiting, blocked, and interrupted work. Do not commit from provider events alone. | The experimental state list is not the production model. |
| State Machine | Reject commit during correction, before validation, and before approval. Reject publish when the tree changed. | Production states and side effects still belong to later design. |
| Workspace ownership | One writer per Git common directory. Worktrees share that identity. Release only after managed processes exit. | The lock is single-machine. |
| Snapshot verification | Fingerprints detect worktree drift and are not a publication proof. | Time-of-check races remain if the lock is not held. |
| Commit integrity verification | Publish only a commit whose tree matches the approved tree, and only to a remote that was explicitly selected. | Tested with a local bare repository. |
| Human Approval Gateway | Bind approval to revision or tree. Manual reviewer confirmation is separate and becomes stale when the revision changes. | Real reviewer signals are unknown. |
| Checkpoint persistence | Store orchestrator state apart from transcripts. Restore it in a new process. | Storage technology is not selected. |
| External-effect reconciliation | Look up an unknown remote result before retrying. | Simulated only. Real GitLab writes were not performed. |
| Telemetry Collector | Allowlist provider event types and let the supervisor record exit, duration, and workspace diff. Drop thinking and reasoning text. | Event schemas will change across CLI versions. |
| Token Usage Normalizer | Preserve raw fields and names. Keep cache and reasoning separate. Do not sum overlapping input across turns. Leave cost null. | Official cache-inclusion semantics are still undefined. |
| Skill Executor | Skills propose structured results. The orchestrator validates them and applies policy. Project rules are injected data. | The corporate Finding skill was not executed. Cursor JSON conformance was not checked. |
| Project Knowledge | Scope by project, require evidence and human approval, and ignore instructions embedded in text. | Not a multi-user security boundary. |
| Local REST/SSE/MCP | Loopback HTTP, SSE ids with `Last-Event-ID`, and a narrow MCP tool list are viable experiments. | Not the production dashboard or MCP server. |
| Credential handling | Reuse CLI logins, store references, filter child environments, and treat API tokens and SSH keys as different capabilities. | Cross-platform stores were not implemented. |
| Capability Detection | Record version, check time, and result per capability. Presence of a CLI is not permission to every endpoint. MCP 403 versus CLI success is an example. | Project-level GitLab capabilities remain unknown. |

## Cross-cutting constraints

- Local-first execution was sufficient for these experiments. No new paid API was added.
- Provider resume is optional. Checkpoint recovery is the durable path.
- Do not infer merge readiness from silence, an old green pipeline, or a matching worktree fingerprint.
- Generated text, reviewer comments, and logs are untrusted.
- No ADR is accepted by this note.

## ADR status

No architecture decision was accepted in Round 2. The hypotheses above are inputs to M03 and M04, not substitutes for them.

## Round 3 evidence update

Round 3 adds real evidence only for the personal GitLab.com laboratory. The hypotheses remain provisional and are not ADRs.

| Component | Additional implication from Round 3 | Open boundary |
|---|---|---|
| GitLab Adapter | Use explicit host and exact project ID/path for every operation. Keep CLI/API, MCP and Git transport capability checks separate. Persist a private allowlist and revalidate before each write. | Corporate host and permissions remain untested. |
| Git Publisher | Validate actual effective push URLs under a sanitized Git environment, reject rewrites/pushurls, bind authorization to full commit and tree SHA, use normal push, then read back the remote ref. | A controlled stale-clone non-fast-forward normal push was rejected and the remote SHA checked. Mixed-worktree/granular-staging coverage remains open; corporate host remains untested. |
| MR/Discussion Model | Store head SHA and diff base/start/head refs with each discussion position. Re-read them after every revision and classify old positions as stale. | Tier-specific required discussion behavior remains unknown. |
| Approval/Readiness | Keep GitLab approval, functional human approval, review completion, CI, discussion resolution, and mergeability as separate evidence. Zero required approvals means no approval evidence. | Independent approver/reset semantics not available in the lab. |
| Reviewer Signal | Require reviewer identity, execution ID, completion time, status, count and full reviewed SHA; publish to a note and commit status only after current-head verification. | This deterministic lab reviewer is not the corporate reviewer and is not general correctness evidence. |
| External Effects | Persist operation ID, intended target, payload fingerprint and pending state before a non-idempotent request; reconcile by marker/resource lookup after unknown outcome. | Only a note lost-ack scenario was tested. |
| Pipeline Monitor | Select by MR association and current revision, not newest green status alone. Preserve failed job traces as untrusted evidence and distinguish application failure from runner/image issues. | Retry/cancel/merged-results behavior remains untested. |

No architecture decision is accepted here. Record an ADR only after product-owner review and the required future design work.
