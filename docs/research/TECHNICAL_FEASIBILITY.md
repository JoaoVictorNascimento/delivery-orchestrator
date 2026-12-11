# M02.1 — Technical Feasibility

**Status:** M02.1 accepted with deferred risks; M03 authorized. This overview preserves Round 1–2 evidence and Round 3 updates and does not claim production readiness. See [formal acceptance](M02_1_ACCEPTANCE.md).

## Scope and safety boundary

Round 1 remains valid for its date. Round 2 rechecked the CLIs, ran disposable provider tasks, and extended the local Git, approval, knowledge, communication, credential, and recovery experiments. No production module, UI prototype, brand asset, license, or user-authored design change was modified. No corporate project or merge request was selected. No remote write, push, or pipeline retry was performed.

The product-owner report of installed and authenticated tools was used as a lead and then checked again. Differences are called out in the [environment inventory](ENVIRONMENT_INVENTORY.md).

## POC status summary

| POC | Subject | Round 1 | Round 2 | Evidence |
|---|---|---|---|---|
| POC-01 / 01B | Cursor execution | BLOCKED | PASS | [01B](poc-results/POC-01B-cursor-execution.md) |
| POC-02 / 02B | Codex execution | PARTIAL | PASS; App Server/SDK runtime NOT_TESTED | [02B](poc-results/POC-02B-codex-execution.md) |
| POC-03 / 03B | Agent telemetry | PARTIAL | PASS | [03B](poc-results/POC-03B-agent-telemetry.md) |
| POC-04 / 04B | Token usage | PARTIAL | PARTIAL | [04B](poc-results/POC-04B-token-usage.md) |
| POC-05 / 05B | GitLab reads | BLOCKED | PARTIAL; project data BLOCKED | [05B](poc-results/POC-05B-gitlab.md) |
| POC-06 / 06B | Pipelines | BLOCKED | PARTIAL synthetic; real BLOCKED | [06B](poc-results/POC-06B-pipeline-monitoring.md) |
| POC-07 / 07B | Reviewer completion | BLOCKED | PARTIAL fallback; real BLOCKED | [07B](poc-results/POC-07B-reviewer-completion.md) |
| POC-08 / 08B | Session continuation | PARTIAL | PASS | [08B](poc-results/POC-08B-session-continuation.md) |
| POC-09 / 09B | Review skill | PARTIAL schema | PARTIAL generic only | [09B](poc-results/POC-09B-review-skill.md) |
| POC-09C | Delivery skills | Not in round 1 | PARTIAL | [09C](poc-results/POC-09C-delivery-skills.md) |
| POC-10 / 10B | Git granularity and ownership | PARTIAL | PASS for ownership guards | [10B](poc-results/POC-10B-workspace-ownership.md) |
| POC-11 / 11B | Snapshot and commit integrity | PARTIAL | PASS local | [11B](poc-results/POC-11B-approved-content.md) |
| POC-12 / 12B | Knowledge isolation | PARTIAL | PASS synthetic | [12B](poc-results/POC-12B-knowledge-isolation.md) |
| POC-13 | Local REST/SSE/MCP | NOT_TESTED | PASS local | [13](poc-results/POC-13-local-communication.md) |
| POC-14 | Credential handling | NOT_TESTED | PASS dummy checks | [14](poc-results/POC-14-credentials.md) |
| POC-15 | Checkpoint recovery | NOT_TESTED | PASS synthetic | [15](poc-results/POC-15-checkpoint-recovery.md) |
| POC-16–29 | Personal GitLab.com lab and integrated lifecycle | — | — | PARTIAL overall; bounded individual results in [Round 3 summary](ROUND_3_SUMMARY.md) and POC reports |

Round 1 reports stay in `poc-results/` under their original names. Round 2 reports use the B or new identifiers above.

## Execution plan

See [POC execution plan](POC_EXECUTION_PLAN.md). Provider calls were serialized. Local checks ran in one suite after the scripts existed. No parallel agent execution is claimed. No recursive agent invocation was used.

## Evidence-based findings

- **Cursor:** The installed CLI runs non-interactively with `--print`, `--workspace`, and `--trust`, emits stream JSON, resumes, and can be cancelled. Subscription tier `Pro+` and login-based authentication were observed. Sandbox-enabled mode still allowed the requested workspace edit.
- **Codex:** Standalone CLI `0.172.0` is logged in with ChatGPT. `exec --json` returns session, turn, item, and usage events. Read-only and workspace-write sandboxes were used. App Server and SDK were not executed.
- **Usage:** Cached counters were always lower than input counters in this sample and were not added to input. Cursor field names differ from Codex. Session input was not summed because resumed context can overlap. Cost and quota were not reported.
- **GitLab:** CLI reads of version and current user work. Observed scopes are `read_api`, `read_user`, and `read_repository`. Git operations are configured for SSH. MCP user read returned 403. No project was read.
- **Reviewer and pipelines:** Real corporate signals were not observed. Synthetic classifiers and a human confirmation fallback were tested. Silence is not completion.
- **Workflow:** Commit guards, Git-common-directory ownership, tree verification, local bare publication, checkpoints, and fake-remote reconciliation passed in disposable repositories.
- **Skills and knowledge:** A generic review skill and project isolation checks passed locally. The corporate Finding skill was not copied or executed. Delivery skills were found outside the repository and were not modified.

## Reproducible experiments

Round 1 commands remain in [the experiment README](../../experiments/technical-feasibility/README.md). Round 2 local checks:

```sh
python3 experiments/technical-feasibility/round2/run_local_suite.py
```

Provider probes call the existing Cursor and Codex logins and consume subscription quota. They are separate from the local suite.

## Blockers that remain

1. An authorized corporate project id or path and an existing merge request are required before real MR, discussion, approval, pipeline, and reviewer fields can be observed.
2. Cache-inclusion semantics are still not defined by the Codex documentation used in this round.
3. The original Finding skill was not executed.
4. GitLab write recovery was only simulated.
5. Cursor sandbox behavior outside the selected workspace was not proven.

## Exit criteria status

Round 1 and Round 2 classifications remain historical and scoped to their experiments. M02.1 has since been accepted with deferred risks and M03 authorized by the product owner. See [M02.1 acceptance](M02_1_ACCEPTANCE.md); M03 acceptance remains pending.
