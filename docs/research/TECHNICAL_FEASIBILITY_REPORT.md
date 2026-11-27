# M02.1 Technical Feasibility Report

**As of:** 2026-11-26. **Status:** Historical Rounds 1–2 analysis with a Round 3 addendum below. M02.1 is now accepted with deferred risks; M03 is authorized and underway. This report does not claim production readiness.

## Executive summary

Round 1 left Cursor, GitLab, the reviewer, and the Finding skill blocked, with partial Codex, Git, and knowledge evidence. Round 2 reproduced the newly installed Cursor Agent CLI, standalone Codex CLI, and GitLab CLI. Disposable runs showed structured execution, cancellation, resume, and usage counters for both agent CLIs. Local experiments covered workspace ownership, commit-tree verification, checkpoints, knowledge isolation, loopback communication, and dummy credential handling.

Real corporate project, merge request, pipeline, and reviewer data were not read. No remote write was performed. Token cache inclusion is still not a documented contract. The original Finding skill was not copied or executed.

## Round 1 status

Eight POCs were partial and four were blocked. No Round 1 result was discarded. The earlier Codex run was extension build `0.169.0-alpha.11.1`. The current CLI is standalone `0.172.0`.

## Round 2 status

| Classification | POCs |
|---|---|
| PASS | 01B, 02B CLI, 03B, 08B, 10B, 11B, 12B, 13, 14, 15 |
| PARTIAL | 04B, 05B, 06B, 07B, 09B, 09C |
| BLOCKED | Project, pipeline, and reviewer reads inside 05B, 06B, and 07B |
| FAIL | None |
| NOT_TESTED | Codex App Server runtime, Codex SDK runtime, GitLab writes, original Finding skill |

## Newly resolved blockers

- Cursor Agent CLI is installed, authenticated, and usable non-interactively on the existing Pro+ subscription.
- Codex CLI is a standalone `0.172.0` build and reports ChatGPT login explicitly.
- `glab` is installed and can perform authenticated read requests. This does not open a specific project.
- Session resume and process interruption were executed for both CLIs.
- Local approval now has a commit-tree check in addition to the Round 1 fingerprint.
- Checkpoint and fake-remote reconciliation have a tested synthetic model.
- Local REST, SSE replay, and a minimal MCP host were exercised.

## Remaining blockers

- No authorized project and merge request, so real GitLab field coverage, pipelines, and reviewer completion are still blocked.
- Observed token scopes include `read_repository` in addition to the reported `read_api` and `read_user`.
- Git SSH is configured separately from the API token. Push was not tested.
- GitLab MCP in this session cannot read the current user.
- Cache tokens are not defined as either included in or additional to input tokens.
- The corporate Finding skill remains unexecuted by design.

## New experimental evidence

Provider counters, event types, and exit codes are summarized in [sanitized observations](../../experiments/technical-feasibility/round2/sanitized_provider_observations.json). Local suite output on 2026-11-26 reported `LOCAL_SUITE failures=0` for 14 modules, and the Round 1 Git, snapshot, knowledge, and fixture scripts still passed.

The synthetic end-to-end scenario connected review, correction, validation, approval invalidation, two local commits, local bare publication, a rejected unsafe review instruction, a synthetic pipeline failure, a second approval, checkpoint reload, duplicate-effect reconciliation, and project-scoped learning. It also interrupted the correction state and resumed from the checkpoint. That scenario is local and synthetic. It does not validate GitLab publication or a real reviewer.

## Capabilities unavailable from providers

- Codex events in these runs did not include a model name.
- No subagent events were emitted.
- Codex file changes were verified by the supervisor, not by a provider file-change event.
- Cursor thinking events exist; their text was not stored and is not a telemetry source.
- Neither provider reported cost or account quota.
- App Server and SDK runtimes were not available as installed libraries and were not started.

## Recommended fallbacks

- If provider resume fails, start a new session from the orchestrator checkpoint and the workspace, after reconciling side effects.
- If no reviewer completion signal is tied to the current revision, use the tested human confirmation. It does not replace approvals, required CI, or discussions.
- If a usage field is missing, store null. Do not display zero.
- If GitLab MCP and the CLI credential disagree, use the credential that was explicitly authorized and mark the other unavailable.
- If sandbox behavior is uncertain, still restrict the workspace path and do not treat the flag as an isolation proof.

## Security and permission limitations

- API token scope and SSH Git access are different capabilities.
- `--trust` was required for Cursor in disposable directories and was not used on this repository.
- Child processes for probes did not inherit token environment variables, but they could still read CLI login files in the home directory.
- Corporate identifiers were not written into the public reports.
- No write operation against GitLab was attempted, including the ones that a read-only token should reject.

## Outstanding future remote-write validation

Create, update, comment, approve, push, and pipeline retry remain future work for an authorized sandbox. The synthetic remote in POC-15 does not validate them. A lost acknowledgement still needs lookup-before-retry when real writes are eventually allowed.

## Round 2 self-review

The original Round 2 consolidation was reviewed by the same implementation session, not by a separate agent. That review checked that corporate host, user, and token values were absent from the research files, that the local suite had passed, and that provider success claims matched sanitized observations. It did not use a second model.

## Round 3 update — Personal GitLab.com laboratory

Round 2 statements above are historical. Round 3 used an explicitly authorized private personal GitLab.com project and verified actual project APIs, guarded normal Git pushes, one real MR, comments/discussions, pipelines/jobs/logs, a deterministic local reviewer note/status, and reconciliation after a deliberately discarded comment acknowledgement. This was not a network fault. It did not contact the corporate GitLab host or use GitLab MCP. See [Round 3 summary](ROUND_3_SUMMARY.md) and individual POC-16–29 reports.

The baseline pipeline passed all four jobs. A reviewer pipeline failed because the minimal Alpine image lacked `git`; the cause was diagnosed and the reviewer was rewritten without that runtime dependency. Its next MR pipeline passed all five jobs. A controlled subtotal defect caused four unit tests to fail; its correction pipeline passed all five jobs on a new SHA. A second controlled missing-quantity-guard defect caused two unit failures; the local deterministic reviewer published a structured finding and failed status for that SHA. Restoring the guard passed all five jobs on the final current MR SHA. Approval configuration has zero required approvals and no approval rules/approvers; an API `approved=true` response is therefore not human approval. A deterministic reviewer completion is bound to SHA but is not the corporate reviewer or general correctness proof. The reviewer did not detect the arithmetic defect; the unit-test gate caught it.

Round 3 supports a bounded feasibility conclusion, not production readiness. Both controlled correction pipelines passed all five jobs on their new revisions; remaining failure/recovery scenarios and corporate integration behavior remain untested. The product owner has since explicitly accepted M02.1 as `ACCEPTED_WITH_DEFERRED_RISKS` and authorized M03. See [M02.1 acceptance](M02_1_ACCEPTANCE.md). No product repository push occurred. The reported temporary product-repository commit/reset incident and its evidence limits are recorded in the acceptance and Round 3 summary.
